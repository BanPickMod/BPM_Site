import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Kit, Project, Pose } from "@/lib/workshop/project";
import { MechanismPlayback, hasProceduralMotion, mechanismForKit } from "@/lib/workshop/motion";
import { batchStaticParts } from "@/lib/workshop/batching";
import { applyKitPose } from "@/lib/workshop/poses";
import { applySurface } from "@/lib/workshop/surface";
import {pickPart} from '@/lib/workshop/selection';
import {createDecalLayer} from '@/lib/workshop/decals';
import {prepareWeatheringGeometry} from '@/lib/workshop/weathering';
import {CLEAN_WEATHERING,WEATHERING_KEYS} from '@/lib/workshop/weathering-state';
import {applyAssemblyVisibility,createAssemblyPreview} from '@/lib/workshop/assembly-view';
import type {Placement} from '@/lib/workshop/assembly';
import {clampOffset,SNAP_PIXELS} from '@/lib/workshop/placement';

export type SceneView = { project: Project; selected: string; selectedDetail?:string; assemblyStep?:string; placement?:Placement; hint?:number; rotating?: boolean; show?: { backdrop: 'studio'|'hangar'|'desert'; spin: boolean }; exploded: boolean; reduced: boolean; quality: boolean; speed: number; cutaway?: boolean; hatchesOpen?: boolean; reviewProgress?: number; trackDistance?: number; compression?: number };
export type SceneApi = {
  update(v: SceneView): void;
  animate(pose: Pose, done: () => void): void;
  pause(v: boolean): void;
  seek(progress: number): void;
  cancel(done: () => void): void;
  view(top: boolean): void;
  focusAssembly():void;
  capturePaint(): Record<string,string>;
  photo(): string;
  dispose(): void;
};
const BACKDROPS = {
  studio: { sky: 0xdfe3e8, floor: 0xc3c9d0, stand: 0x2b3138 },
  hangar: { sky: 0x0e131a, floor: 0x1b222b, stand: 0x3a4756 },
  desert: { sky: 0xd3b288, floor: 0xb08a5e, stand: 0x4b3a29 },
};
export async function mountScene(host: HTMLDivElement, kit: Kit, onMount: (id: string) => void, onSelect: (id: string, detail?:string) => void, onFail: () => void, onProgress: (progress: number) => void = () => {}, onPlace: (placement: Placement, snapped: boolean) => void = () => {}): Promise<SceneApi> {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setClearColor(0x20262b);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, .1, 100);
  camera.position.set(6.4, 5.6, 8);
  camera.near = .05; camera.updateProjectionMatrix();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1, 0); controls.enableDamping = true;
  controls.minDistance = 1.5; controls.maxDistance = 22; controls.zoomToCursor = true;
  controls.maxPolarAngle = Math.PI / 2 - .025;
  scene.add(new T.HemisphereLight(0xe4e9ef, 0x34383d, .9));
  const key = new T.DirectionalLight(0xfff2df, 3);
  key.position.set(4, 9, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
  scene.add(key);
  const rim = new T.DirectionalLight(0xc5d6ea, 1.2); rim.position.set(-5, 4, -5); scene.add(rim);
  const floor = new T.Mesh(new T.PlaneGeometry(80, 80), new T.MeshStandardMaterial({ color: 0x30383e, roughness: .95 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.015; floor.receiveShadow = true; scene.add(floor);
  const grid = new T.GridHelper(40, 80, 0x56616b, 0x3d474f); scene.add(grid);
  let model: T.Group;
  const materials = new Set<T.Material>();
  try {
    const gltf = await new GLTFLoader().loadAsync(kit.asset);
    model = gltf.scene;
    for (const part of kit.parts) if (!model.getObjectByName(part.node)) throw Error(`Missing node ${part.node}`);
    for (const clip of kit.clips) if (!gltf.animations.some(c => c.name === clip)) throw Error(`Missing clip ${clip}`);
    model.animations = gltf.animations;
  } catch (error) { renderer.dispose(); controls.dispose(); throw error; }
  scene.add(model);
  const room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, .04);
  scene.environment = environment.texture; scene.environmentIntensity = .5;
  room.dispose(); pmrem.dispose();
  const span = new T.Box3().setFromObject(model).getSize(new T.Vector3());
  const stand = new T.Mesh(new T.CylinderGeometry(1, 1.03, .34, 96), new T.MeshStandardMaterial({ roughness: .55, metalness: .25 }));
  stand.scale.set(Math.max(span.x, span.z) * .72, 1, Math.max(span.x, span.z) * .72);
  stand.position.y = -.19; stand.receiveShadow = true; stand.visible = false; scene.add(stand);
  let exhibiting = false;
  function exhibit(show: SceneView["show"], reduced: boolean) {
    if (!!show !== exhibiting) {
      // Pull back and aim low so the whole stand clears the exhibition controls.
      exhibiting = !!show;
      camera.position.set(...(exhibiting ? [8.4, 6, 10.5] : [6.4, 5.6, 8]) as [number, number, number]);
      controls.target.set(0, exhibiting ? .15 : 1, 0); controls.minDistance = 1.5;
    }
    const tone = show && BACKDROPS[show.backdrop];
    renderer.setClearColor(tone ? tone.sky : 0x20262b);
    scene.fog = tone ? new T.Fog(tone.sky, 20, 46) : null;
    floor.material.color.set(tone ? tone.floor : 0x30383e);
    floor.position.y = tone ? -.37 : -.015;
    grid.visible = !tone; stand.visible = !!tone;
    if (tone) stand.material.color.set(tone.stand);
    controls.autoRotate = !!show?.spin && !reduced; controls.autoRotateSpeed = 1.1;
  }
  const mixer = new T.AnimationMixer(model);
  const clip = model.animations.find(c => c.name === "deploy");
  const action = clip ? mixer.clipAction(clip) : undefined;
  const procedural = hasProceduralMotion(kit), playable = !!clip || procedural;
  const duration = mechanismForKit(kit)?.duration ?? clip?.duration ?? 12;
  if (action) { action.setLoop(T.LoopOnce, 1); action.clampWhenFinished = true; action.play(); }
  const nodes = kit.parts.map(p => model.getObjectByName(p.node)!);
  model.traverse(o=>{if(o instanceof T.Mesh)prepareWeatheringGeometry(o.geometry);});
  const bases = nodes.map(n => n.position.clone());
  const detailNodes = (kit.details ?? []).map(p => model.getObjectByName(p.node)!);
  const detailBases = detailNodes.map(n => n.position.clone());
  const batching = !clip ? batchStaticParts(nodes) : undefined;
  const meshes = nodes.map(node => {
    const result: T.Mesh[] = [];
    node.traverse(o => { if (o instanceof T.Mesh) result.push(o); });
    return result;
  });
  const originals = new Map<T.Mesh, { material: T.Material; slot: string; source: T.Material; detail?:string }>();
  const excluded=new Set<T.Mesh>(), hidden=new Set<T.Mesh>();
  const decals=createDecalLayer(model,kit);
  const assemblyPreview=createAssemblyPreview(scene,model,kit);
  const selectionBox=new T.Box3Helper(new T.Box3(),0xffc879);selectionBox.visible=false;scene.add(selectionBox);
  const ghost = new T.MeshBasicMaterial({ color: 0x8be6ef, transparent: true, opacity: .3, depthWrite: false });
  materials.add(ghost);
  meshes.forEach(group => group.forEach(o => {
    o.castShadow = true; o.receiveShadow = true;
    const source = Array.isArray(o.material) ? o.material[0] : o.material;
    materials.add(source);
    const material = source.clone();
    o.material = material; materials.add(material);
    originals.set(o, { material, slot: material.name, source,detail:pickPart({object:o},kit)?.detail });
  }));
  let state: SceneView | undefined;
  const playback = new MechanismPlayback();
  let disposed = false, dirty = true, poseDirty = true;
  let onDone: (() => void) | undefined;
  let reportTime = 0;
  let last = performance.now(), raf = 0;
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  let down: { x: number; y: number } | null = null;
  const hit = (event: PointerEvent, objects: T.Object3D[]) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(objects, true).find(h=>{
      let node:T.Object3D|null=h.object;
      while(node){if(!node.visible)return false;node=node.parent;}return true;
    });
  };
  function drawState() {
    if (!state) return;
    excluded.clear();hidden.clear();
    const installed=new Set(state.project.assembly.installed);
    const customDetails=new Set<string>();
    for(const key of [...Object.keys(state.project.customization.detailColors),...Object.keys(state.project.finishes)]) {
      const [mode,id]=key.split(':');if(mode===state.project.mode&&kit.details?.some(d=>d.id===id))customDetails.add(id);
    }
    for(const [key,effects] of Object.entries(state.project.customization.weathering)) {
      const [mode,id,slot]=key.split(':'),detail=kit.details?.find(d=>d.id===id);
      if(mode!==state.project.mode||!detail)continue;
      const inherited=state.project.customization.weathering[`${mode}:${detail.group}:${slot}`]??CLEAN_WEATHERING;
      if(WEATHERING_KEYS.some(k=>effects[k]!==inherited[k]))customDetails.add(id);
    }
    const replaceNumber=state.project.customization.decals.some(d=>d.mode===state!.project.mode&&d.target==='hatch'&&d.kind==='number');
    const factoryNumber=kit.details?.find(d=>d.group==='F02'&&d.label==='unit numeral 54 stencil')?.id;
    nodes.forEach((node, i) => {
      const part = kit.parts[i];
      const mounted = state!.project.assembled.includes(part.id);
      const isGhost = state!.project.mode==='normal' && !mounted && part.id === state!.selected && !state!.exploded;
      node.visible = mounted || isGhost || state!.exploded;
      meshes[i].forEach(o => {
        const original = originals.get(o)!;
        const sourceInstalled=!!original.detail&&installed.has(original.detail);
        const ghostMesh=isGhost&&!sourceInstalled;
        if(isGhost&&sourceInstalled)excluded.add(o);
        if(original.detail&&customDetails.has(original.detail))excluded.add(o);
        if(replaceNumber&&factoryNumber&&original.detail===factoryNumber)hidden.add(o);
        o.material = ghostMesh ? ghost : original.material;
        o.visible = true;
        if (!ghostMesh && original.material instanceof T.MeshStandardMaterial && original.source instanceof T.MeshStandardMaterial)
          o.visible = applySurface(original.material, original.source, state!.project, part.id, original.slot,original.detail);
        if(!o.visible)hidden.add(o);
        if(hidden.has(o))o.visible=false;
      });
    });
    decals.sync(state.project);
  }
  function drawPose() {
    nodes.forEach((node, i) => node.position.copy(bases[i]));
    detailNodes.forEach((node, i) => node.position.copy(detailBases[i]));
    if (action && clip) {
      action.paused = false; action.enabled = true;
      mixer.setTime(Math.min(clip.duration - .00001, playback.progress * clip.duration));
    }
    if (state) applyKitPose(model, kit, state.project.pose,
      !!state.hatchesOpen && state.project.assembled.length === kit.parts.length,
      !!state.cutaway && state.project.assembled.length === kit.parts.length,
      state.project.assembled.length === kit.parts.length && !state.exploded && procedural ? playback.progress : undefined,
      state.project.assembled.length === kit.parts.length ? state.trackDistance : 0,
      state.project.assembled.length === kit.parts.length ? state.compression : 0);
    if (state?.exploded) {
      nodes.forEach((node, i) => {
        node.position.x += bases[i].x * .65;
        node.position.z += bases[i].z * .45;
        node.position.y += .15 + i * .12;
      });
      detailNodes.forEach((node, i) => {
        const angle = i * 2.39996;
        node.position.x += Math.cos(angle) * .18;
        node.position.z += Math.sin(angle) * .18;
        node.position.y += .05 + (i % 4) * .09;
      });
    }
    if(state) {
      applyAssemblyVisibility(model,kit,state.project,state.selected,state.exploded,!!state.cutaway&&state.project.assembled.length===kit.parts.length);
      assemblyPreview.update(state.project,state.assemblyStep??'',state.placement,state.hint,state.exploded);
    }
    if (batching) { model.updateMatrixWorld(true); batching.update(excluded,hidden); }
    const selected=state?.selectedDetail ? model.getObjectByName(state.selectedDetail) : undefined;
    selectionBox.visible=!!selected && !!state && (state.project.assembly.installed.includes(state.selectedDetail??'') || state.project.assembled.includes(state.selected));
    if(selected&&selectionBox.visible)selectionBox.box.setFromObject(selected);
  }
  // Loose part: drag it in the camera plane, or turn it with the rotation rings.
  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setMode("rotate"); gizmo.setRotationSnap(Math.PI / 12); gizmo.setSize(.85); gizmo.enabled = false;
  const gizmoHelper = gizmo.getHelper(); gizmoHelper.visible = false; scene.add(gizmoHelper);
  const plane = new T.Plane(), grabbed = new T.Vector3(), point = new T.Vector3();
  let moving: { pointer: number; snapped: boolean } | null = null;
  const partMaterial = () => (assemblyPreview.preview.children[0] as T.Mesh | undefined)?.material as T.MeshStandardMaterial | undefined;
  function screen(v: T.Vector3) {
    const p = v.clone().project(camera), bounds = renderer.domElement.getBoundingClientRect();
    return new T.Vector2((p.x + 1) / 2 * bounds.width + bounds.left, (1 - p.y) / 2 * bounds.height + bounds.top);
  }
  function overPart(e: PointerEvent) {
    if (!assemblyPreview.preview.visible) return false;
    // Tiny expert parts stay grabbable through a minimum pixel radius.
    return !!hit(e, [assemblyPreview.preview]) || screen(assemblyPreview.preview.position).distanceTo(new T.Vector2(e.clientX, e.clientY)) < 24;
  }
  function placement(): Placement {
    const part = assemblyPreview.preview;
    return {
      offset: clampOffset(part.position.clone().sub(assemblyPreview.guide.position).toArray()),
      rotation: [part.rotation.x, part.rotation.y, part.rotation.z].map(v => Math.round(T.MathUtils.radToDeg(v)) || 0),
    };
  }
  function syncGizmo() {
    const on = !!state?.rotating && assemblyPreview.preview.visible && !playback.active;
    if (on && gizmo.object !== assemblyPreview.preview) gizmo.attach(assemblyPreview.preview);
    if (!on && gizmo.object) gizmo.detach();
    gizmo.enabled = on; gizmoHelper.visible = on;
  }
  gizmo.addEventListener("dragging-changed", e => { controls.enabled = !e.value; });
  gizmo.addEventListener("mouseUp", () => onPlace(placement(), false));
  function pointerDown(e: PointerEvent) {
    if (!state || playback.active || e.button !== 0) return;
    if (gizmo.enabled && gizmo.axis) { down = null; return; }
    if (overPart(e)) {
      // Runs in the capture phase, so orbiting never starts underneath the drag.
      controls.enabled = false; gizmo.enabled = false; down = null;
      camera.getWorldDirection(point);
      plane.setFromNormalAndCoplanarPoint(point, assemblyPreview.preview.position);
      hit(e, []);
      grabbed.copy(assemblyPreview.preview.position);
      if (ray.ray.intersectPlane(plane, point)) grabbed.sub(point); else grabbed.set(0, 0, 0);
      moving = { pointer: e.pointerId, snapped: false };
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = "grabbing";
      return;
    }
    down = { x: e.clientX, y: e.clientY };
  }
  function pointerMove(e: PointerEvent) {
    if (!state) return;
    if (!moving) {
      if (!e.buttons) renderer.domElement.style.cursor = overPart(e) ? "grab" : "";
      return;
    }
    if (e.pointerId !== moving.pointer) return;
    hit(e, []);
    if (!ray.ray.intersectPlane(plane, point)) return;
    const target = assemblyPreview.guide.position, part = assemblyPreview.preview;
    part.position.copy(point.add(grabbed).sub(target).clampScalar(-2, 2).add(target));
    moving.snapped = screen(part.position).distanceTo(screen(target)) < SNAP_PIXELS[state.project.mode];
    // Expert gives no "you are close" signal; the part simply fits or not on release.
    const tell = moving.snapped && state.project.mode !== "expert";
    partMaterial()?.color.set(tell ? 0x7fe0a0 : 0xe9b675);
    assemblyPreview.area.visible = tell || (state.hint ?? 0) >= 2;
    part.updateMatrixWorld(true);
  }
  function pointerUp(e: PointerEvent) {
    if (moving) {
      if (e.pointerId !== moving.pointer) return;
      const { snapped } = moving; moving = null;
      if (snapped) assemblyPreview.preview.position.copy(assemblyPreview.guide.position);
      partMaterial()?.color.set(0xe9b675);
      controls.enabled = true; renderer.domElement.style.cursor = "";
      onPlace(placement(), snapped);
      return;
    }
    if (!down || !state) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
      const object = hit(e, nodes.filter(n => n.visible));
      const picked = object && pickPart(object, kit, batching?.batches);
      const ghosted = !state.show && state.project.mode === "normal" && picked?.part === state.selected && !state.project.assembled.includes(state.selected) && !state.exploded && state.project.pose === "tank";
      if (ghosted) onMount(state.selected);
      else if (picked && !state.show) onSelect(picked.part, picked.detail);
    }
    down = null;
  }
  const release = () => {
    if (moving) { moving = null; partMaterial()?.color.set(0xe9b675); poseDirty = true; }
    down = null; controls.enabled = true; renderer.domElement.style.cursor = "";
  };
  function keydown(e: KeyboardEvent) { if (e.key === "Escape") release(); }
  let contextLost = false;
  const lost = (e: Event) => { e.preventDefault(); contextLost = true; playback.halt(); onDone = undefined; onFail(); };
  const visibilityChanged = () => { last = performance.now(); };
  renderer.domElement.addEventListener("pointerdown", pointerDown, true);
  renderer.domElement.addEventListener("pointermove", pointerMove);
  renderer.domElement.addEventListener("pointerup", pointerUp);
  renderer.domElement.addEventListener("pointercancel", release);
  renderer.domElement.addEventListener("webglcontextlost", lost);
  window.addEventListener("keydown", keydown);
  document.addEventListener("visibilitychange", visibilityChanged);
  host.appendChild(renderer.domElement);
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    // Narrow stages widen the lens so the loose part stays in view.
    camera.fov = Math.min(60, 2 * T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(18)) * Math.max(1, 1.3 / camera.aspect))));
    camera.updateProjectionMatrix();
  }); resize.observe(host);
  function frame(now: number) {
    if (disposed || contextLost) return;
    const dt = Math.min((now - last) / 1000, .1); last = now;
    if (playback.active && !playback.paused && !document.hidden) {
      const finished = playback.tick(dt);
      poseDirty = true;
      if (finished || now - reportTime > 120) { onProgress(playback.progress); reportTime = now; }
      if (finished) { const done = onDone; onDone = undefined; done?.(); }
    }
    if (dirty) { drawState(); dirty = false; }
    if (poseDirty && !moving) { drawPose(); syncGizmo(); poseDirty = false; }
    controls.update(); renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    update(v) {
      state = v; dirty = true; poseDirty = true;
      exhibit(v.show, v.reduced);
      playback.setSpeed(v.speed);
      if (!playback.active) playback.progress = v.reviewProgress ?? (v.project.pose === "siege" ? 1 : 0);
      renderer.setPixelRatio(v.quality ? 1 : Math.min(devicePixelRatio, 1.5));
      renderer.shadowMap.enabled = !v.quality;
    },
    animate(pose, done) {
      if (!playable || !state) { done(); return; }
      if (playback.active) return;
      playback.progress = state.reviewProgress ?? (state.project.pose === "siege" ? 1 : 0);
      playback.start(pose === "siege" ? 1 : 0, duration, state.speed, state.reduced, state.project.pose === "siege" ? 1 : 0);
      onDone = done; poseDirty = true; onProgress(playback.progress);
    },
    pause(v) { playback.paused = v; },
    seek(progress) { if (!playable) return; playback.seek(progress); poseDirty = true; onProgress(playback.progress); },
    cancel(done) { if (playable && playback.active) { playback.cancel(duration, state?.speed ?? 1, state?.reduced); onDone = done; } },
    view(top) { controls.minDistance=1.5;camera.near=.05;camera.updateProjectionMatrix();camera.position.set(top ? .01 : 6.4, top ? 11 : 5.6, top ? .01 : 8); controls.target.set(0, 1, 0); controls.update(); },
    focusAssembly() {
      if(!assemblyPreview.preview.visible)return;
      const bounds=new T.Box3().setFromObject(assemblyPreview.preview),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
      const direction=camera.position.clone().sub(controls.target).normalize();
      const distance=Math.max(.25,Math.min(12,Math.max(size.x,size.y,size.z)/(2*Math.tan(camera.fov*Math.PI/360))*1.6));
      controls.minDistance=.15;camera.near=.01;camera.updateProjectionMatrix();controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);controls.update();
    },
    photo() {
      // Rendering right before reading keeps the buffer without preserveDrawingBuffer.
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/png");
    },
    capturePaint() {
      const colors:Record<string,string>={};if(!state)return colors;
      meshes.forEach((group,i)=>group.forEach(mesh=>{
        const original=originals.get(mesh)!,key=`${kit.parts[i].id}:${original.slot}`;
        if(colors[key]||!(original.source instanceof T.MeshStandardMaterial))return;
        const material=original.source.clone();applySurface(material,original.source,state!.project,kit.parts[i].id,original.slot);
        colors[key]='#'+material.color.getHexString();material.dispose();
      }));return colors;
    },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); resize.disconnect(); controls.dispose();
      window.removeEventListener("keydown", keydown);
      document.removeEventListener("visibilitychange", visibilityChanged);
      playback.halt(); onDone = undefined;
      renderer.domElement.removeEventListener("pointerdown", pointerDown, true);
      renderer.domElement.removeEventListener("pointermove", pointerMove);
      gizmo.detach(); gizmo.dispose(); gizmoHelper.removeFromParent();
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointercancel", release);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      mixer.stopAllAction(); mixer.uncacheRoot(model);
      decals.dispose();assemblyPreview.dispose();selectionBox.geometry.dispose();(selectionBox.material as T.Material).dispose();
      scene.traverse(o => { if (o instanceof T.Mesh) { if (o instanceof T.InstancedMesh) o.dispose(); o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => materials.add(m)); } });
      originals.forEach(o => materials.add(o.material));
      const textures = new Set<T.Texture>();
      materials.forEach(m => { Object.values(m).forEach(value => { if (value instanceof T.Texture) textures.add(value); }); m.dispose(); });
      const images = new Set<ImageBitmap>();
      textures.forEach(texture => { if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) images.add(texture.image); texture.dispose(); });
      images.forEach(bitmap => bitmap.close()); environment.dispose();
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
