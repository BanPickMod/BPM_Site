import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Kit, Project, Pose, Snapshot } from "@/lib/workshop/project";
import { MechanismPlayback, hasProceduralMotion, mechanismForKit } from "@/lib/workshop/motion";
import { batchStaticParts } from "@/lib/workshop/batching";
import { applyKitPose } from "@/lib/workshop/poses";
import { applySurface } from "@/lib/workshop/surface";
import {pickPart} from '@/lib/workshop/selection';
import {createDecalLayer} from '@/lib/workshop/decals';
import {createAttachmentLayer} from '@/lib/workshop/attachments';
import type {AttachmentId,AttachmentPlacement} from '@/lib/workshop/attachment-catalog';
import {prepareWeatheringGeometry} from '@/lib/workshop/weathering';
import {CLEAN_WEATHERING,WEATHERING_KEYS} from '@/lib/workshop/weathering-state';
import {applyAssemblyVisibility,createAssemblyPreview} from '@/lib/workshop/assembly-view';
import type {Placement} from '@/lib/workshop/assembly';
import {createSurfaceCursor,createMaskingTape,PAINT_POINTER} from '@/lib/workshop/surface-cursor';
import {createEffects} from '@/lib/workshop/effects';
import {createRunningGear} from '@/lib/workshop/running-gear';
import {createTurret,clampTurret,stepTurret,TURRET_SPEED} from '@/lib/workshop/turret';
import {sound} from '@/lib/workshop/sound';
import {createDrafting} from '@/lib/workshop/drawing';
import {clampOffset,SNAP_PIXELS,DEPTH_LIMIT} from '@/lib/workshop/placement';
import {createSurfacePaint} from '@/lib/workshop/surface-paint';
import {surfaceAnchor} from '@/lib/workshop/surface-geometry';
import {MAX_STROKE_POINTS,type SurfaceAnchor,type SurfaceOptions,type SurfaceAction,type LiveStroke} from '@/lib/workshop/surface-state';
import type {Decal} from '@/lib/workshop/customization';

export type SceneView = { turret?:number; surface?:SurfaceOptions & {color:string;symmetric:boolean}; project: Project; selected: string; selectedDetail?:string; assemblyStep?:string; placement?:Placement; hint?:number; rotating?: boolean; xray?: boolean; drive?: boolean; lang?: string; show?: { backdrop: 'studio'|'hangar'|'desert'; spin: boolean }; exploded: boolean; reduced: boolean; quality: boolean; speed: number; cutaway?: boolean; hatchesOpen?: boolean; reviewProgress?: number; trackDistance?: number; compression?: number };
export type SceneApi = {
  update(v: SceneView): void;
  animate(pose: Pose, done: () => void): void;
  pause(v: boolean): void;
  seek(progress: number): void;
  cancel(done: () => void): void;
  view(top: boolean): void;
  /** Held movement keys: x is right, z is forward, both -1..1. Zero stops. */
  move(x: number, z: number): void;
  focusAssembly():void;
  /** Module colours of the given project, so an unapplied preview is never captured. */
  capturePaint(source?: Snapshot): Record<string,string>;
  photo(): string;
  fire(): boolean;
  stepDrawing(parts: string[], context: string[]): string;
  exampleDrawing(parts: string[]): string;
  runnerDrawing(items: { id: string; label: string; current: boolean }[]): string;
  dispose(): void;
};
const BACKDROPS = {
  studio: { sky: 0xdfe3e8, floor: 0xc3c9d0, stand: 0x2b3138 },
  hangar: { sky: 0x0e131a, floor: 0x1b222b, stand: 0x3a4756 },
  desert: { sky: 0xd3b288, floor: 0xb08a5e, stand: 0x4b3a29 },
};
export async function mountScene(host: HTMLDivElement, kit: Kit, onMount: (id: string) => void, onSelect: (id: string, detail?:string) => void, onFail: () => void, onProgress: (progress: number) => void = () => {}, onPlace: (placement: Placement, snapped: boolean, depthOff?: boolean) => void = () => {}, onSurface:(action:SurfaceAction)=>void=()=>{}): Promise<SceneApi> {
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
  const drafting = createDrafting(renderer, model, kit);
  const effects = createEffects(scene, model, kit, big => sound.impact(big)), gear = createRunningGear(model, kit);
  const turret = createTurret(model, kit);
  let turretAngle = 0;
  // Speed eases in and out; distance is how far the display tank has "driven" on the spot.
  let speed = 0, driven = 0, rollDirty = false;
  // Only these modules move while driving, firing or turning the turret.
  const rolling = new Set<T.Object3D>([...nodes.filter((_, i) => /^(B|E)/.test(kit.parts[i].id)), ...turret.nodes]);
  function drawRoll() {
    effects.settle();
    if (turretFits()) turret.apply(turretAngle); else turret.release();
    if (driven && canRoll()) gear.apply(driven, effects.forward());
    effects.kick();
    rolling.forEach(node => node.updateWorldMatrix(true, true));
    batching?.update(excluded, hidden, rolling);
  }
  const batching = !clip ? batchStaticParts(nodes) : undefined;
  const meshes = nodes.map(node => {
    const result: T.Mesh[] = [];
    node.traverse(o => { if (o instanceof T.Mesh) result.push(o); });
    return result;
  });
  const originals = new Map<T.Mesh, { material: T.Material; slot: string; source: T.Material; detail?:string }>();
  const excluded=new Set<T.Mesh>(), hidden=new Set<T.Mesh>();
  const decals=createDecalLayer(model,kit),phantom=createDecalLayer(model,kit);
  const attachments=createAttachmentLayer(model);
  /** The decal about to be placed, shown under the pointer before clicking. */
  function haunt(anchor?:SurfaceAnchor) {
    const options=state?.surface;if(!state)return;
    const list=anchor&&options?[{id:'ghost',mode:state.project.mode,target:'surface',kind:options.kind,text:options.text,image:options.image,color:options.color,x:0,y:0,size:1,rotation:options.rotation,surfaceSize:options.decalSize,anchor}]:[];
    phantom.sync({...state.project,customization:{...state.project.customization,decals:list}});
  }
  const paintLayer=createSurfacePaint(model);
  const assemblyPreview=createAssemblyPreview(scene,model,kit);
  const cursor=createSurfaceCursor(scene),tape=createMaskingTape(model);
  let hover:{clientX:number;clientY:number}|undefined;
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
  const hit = (event: Pick<PointerEvent,'clientX'|'clientY'>, objects: T.Object3D[], accept:(h:T.Intersection)=>boolean=()=>true) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(objects, true).find(h=>{
      let node:T.Object3D|null=h.object;
      while(node){if(!node.visible)return false;node=node.parent;}return accept(h);
    });
  };
  const whole = () => !!state && state.project.assembled.length === kit.parts.length && !state.exploded && !state.cutaway && !playback.active;
  const canRoll = () => whole() && state!.project.pose === "tank";
  // The turret only turns on a finished, closed model.
  const turretFits = () => !!state && state.project.assembled.length === kit.parts.length && !state.exploded && !state.cutaway;
  function animateTurret(dt: number) {
    // Transforming brings the gun back to the front first.
    const wanted = turretFits() && !playback.active ? clampTurret(state!.turret ?? 0, state!.project.pose) : 0;
    const before = turretAngle;
    turretAngle = !turretFits() || state!.reduced ? wanted : stepTurret(turretAngle, wanted, TURRET_SPEED * dt);
    if (turretAngle !== before) rollDirty = true;
    sound.loop("turret", turretAngle !== before && !state?.reduced ? 1 : 0);
    sound.loop("transform", playback.active && !playback.paused ? 1 : 0);
  }
  function animateEffects(dt: number) {
    animateTurret(dt);
    const wanted = state?.drive && canRoll() ? 1 : 0;
    const was = speed;
    speed += Math.max(-dt * 1.4, Math.min(dt * .9, wanted - speed));
    if (!canRoll()) { speed = 0; if (driven) { driven = 0; poseDirty = true; } }
    if (speed > 0) {
      driven += speed * dt * 1.5; rollDirty = true;
      // The ground slides under the model to read as travel.
      grid.position.z = -effects.forward() * (driven % .5);
      effects.engine(dt, speed);
    } else {
      if (was > 0) rollDirty = true;
      if (state?.drive && canRoll()) effects.engine(dt, 0);
    }
    if (effects.recoiling) rollDirty = true;
    sound.loop("engine", speed > 0 ? .25 + speed * .75 : 0);
    effects.update(dt);
  }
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
    const replaceNumber=state.project.customization.decals.some(d=>d.mode===state!.project.mode&&d.kind==='number'&&(d.target==='hatch'||!!d.anchor&&kit.details?.some(p=>p.id===d.anchor!.detail&&p.group==='F02')));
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
        if(!ghostMesh&&original.material instanceof T.MeshStandardMaterial) {
          const clear=!!state!.xray&&part.id!==state!.selected;
          if(clear){original.material.transparent=true;original.material.opacity=.16;original.material.depthWrite=false;}
          if(original.material.userData.xray!==clear){original.material.needsUpdate=true;}
          original.material.userData.xray=clear;
        }
        if(!o.visible)hidden.add(o);
        if(hidden.has(o))o.visible=false;
      });
    });
    decals.sync(state.project);
    attachments.sync(state.project);
    paintLayer.sync(state.project);
  }
  function drawPose() {
    effects.settle(); turret.release(); gear.release();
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
    if (driven && canRoll()) gear.apply(driven, effects.forward());
    if (turretFits()) turret.apply(turretAngle);
    effects.kick();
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
  let moving: { pointer: number; snapped: boolean; close: boolean; push: number; x: number; y: number } | null = null;
  // Depth aids: a plumb line under the loose part and a read-out while dragging.
  const plumb = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, -1, 0)]), new T.LineBasicMaterial({ color: 0xe9b675, transparent: true, opacity: .8 }));
  plumb.visible = false; scene.add(plumb);
  const joint = new T.Mesh(new T.SphereGeometry(.05, 16, 12), new T.MeshBasicMaterial({ color: 0xffd166, depthTest: false, transparent: true }));
  joint.renderOrder = 9; joint.visible = false; scene.add(joint);
  const gauge = document.createElement("div"); gauge.setAttribute("role", "status"); gauge.hidden = true;
  gauge.style.cssText = "position:absolute;z-index:4;pointer-events:none;padding:6px 10px;background:#101418ee;color:#fff;font:12px monospace;white-space:nowrap";
  let painting:{pointer:number;stroke?:LiveStroke;decal?:Decal;attachment?:{id:AttachmentId;placement:AttachmentPlacement};x:number;y:number}|undefined;
  let paintDirty=false;
  const surfaceTool=()=>state&&(state.project.mode!=='normal'||['decal','attachment'].includes(state.surface?.tool??''))&&!state.show&&!state.exploded&&!playback.active?state.surface?.tool??'orbit':'orbit';
  function anchorAt(e:Pick<PointerEvent,'clientX'|'clientY'>) {
    const h=hit(e,nodes,h=>!h.object.userData.workshopPaint&&!h.object.userData.workshopDecal&&!h.object.userData.workshopAttachment);
    const a=h&&surfaceAnchor(model,kit,h,batching?.batches);
    return a&&state?.project.assembly.installed.includes(a.detail)?a:undefined;
  }
  const taped=(detail:string)=>!!state?.project.customization.masked.includes(`${state.project.mode}:${detail}`);
  /** Colour under the pointer, including any paint already on that mesh. */
  function colorAt(a:SurfaceAnchor) {
    const mesh=model.getObjectByName(a.mesh);
    const material=mesh instanceof T.Mesh?originals.get(mesh)?.material:undefined;
    return material instanceof T.MeshStandardMaterial?'#'+material.color.getHexString():undefined;
  }
  function trackCursor() {
    const tool=surfaceTool(),options=state?.surface;
    if(tool==='orbit'||!options||!hover){cursor.hide();haunt();return;}
    const a=anchorAt(hover);
    // Over an existing decal a click picks that one up, so no new one is shown.
    haunt(tool==='decal'&&!painting&&!hit(hover,nodes,h=>!h.object.userData.workshopPaint&&h.object.userData.decalId!=='ghost')?.object.userData.decalId?a:undefined);
    cursor.update(model,a,tool,tool==='decal'?options.decalSize/2:options.radius,options.color,options.brush==='soft',options.maskShape==='strip'?{width:options.tapeWidth,length:options.tapeLength,rotation:options.tapeAngle}:undefined);
    renderer.domElement.style.cursor=a&&!(taped(a.detail)&&(tool==='brush'||tool==='fill'))?PAINT_POINTER:'not-allowed';
  }
  function surfaceDown(e:PointerEvent) {
    const tool=surfaceTool(),options=state?.surface;if(tool==='orbit'||!options||!state)return false;
    // Capture before OrbitControls and the assembly handlers see the gesture.
    e.preventDefault();controls.enabled=false;gizmo.enabled=false;down=null;
    haunt();
    painting={pointer:e.pointerId,x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId);
    let a=anchorAt(e);
    if(tool==='mask'&&options.maskShape==='strip') {
      const id=hit(e,nodes,h=>!!h.object.userData.tapeId)?.object.userData.tapeId as string|undefined;
      if(id)onSurface({type:'untape',id});
      else if(a)onSurface({type:'tape',tape:{id:crypto.randomUUID(),anchor:a,width:options.tapeWidth,length:options.tapeLength,rotation:options.tapeAngle}});
      return true;
    }
    if(a&&tool==='mask'){onSurface({type:'mask',detail:a.detail});return true;}
    if(a&&tool==='pick'){const color=colorAt(a);if(color)onSurface({type:'pick',color});return true;}
    if(a&&taped(a.detail)&&(tool==='brush'||tool==='fill'))a=undefined;
    if(tool==='attachment'&&a) {
      const id=options.attachmentId,previous=state.project.customization.attachmentPositions[id];
      painting.attachment={id,placement:{anchor:a,rotation:previous?.rotation??0,size:previous?.size??1}};paintDirty=true;
    } else if(tool==='brush'&&a) {
      painting.stroke={id:crypto.randomUUID(),mode:state.project.mode,color:options.color,radius:options.radius,opacity:options.opacity,brush:options.brush,masks:state.project.customization.tapes.filter(t=>t.mode===state!.project.mode),points:[a]};paintDirty=true;
    } else if(tool==='fill'&&a) {
      onSurface({type:'fill',anchor:a,color:options.color,symmetric:options.symmetric});
    } else if(tool==='erase'||tool==='decal') {
      const h=hit(e,nodes,h=>!h.object.userData.workshopPaint||!!h.uv&&Math.hypot(h.uv.x-.5,h.uv.y-.5)<.5);
      const id=h?.object.userData.decalId as string|undefined;
      if(tool==='erase') {
        const stroke=h?.object.userData.paintTriangles?.[h.faceIndex??-1] as string|undefined;
        if(stroke||id)onSurface({type:'erase',stroke,decal:id});
      } else if(a) {
        const previous=state.project.customization.decals.find(d=>d.id===id&&d.anchor);
        painting.decal=previous?structuredClone(previous):{id:crypto.randomUUID(),mode:state.project.mode,target:'surface',kind:options.kind,text:options.text,image:options.image,color:options.color,x:0,y:0,size:1,rotation:options.rotation,surfaceSize:options.decalSize,anchor:a};
        if(previous)onSurface({type:'selectDecal',id:previous.id});
        paintDirty=true;
      }
    }
    return true;
  }
  function surfaceMove(e:PointerEvent) {
    if(!painting||painting.pointer!==e.pointerId)return false;
    const stroke=painting.stroke;
    if(stroke) {
      const count=Math.min(12,Math.max(1,Math.ceil(Math.hypot(e.clientX-painting.x,e.clientY-painting.y)/4)));
      for(let i=1;i<=count&&stroke.points.length<MAX_STROKE_POINTS;i++) {
        const a=anchorAt({clientX:painting.x+(e.clientX-painting.x)*i/count,clientY:painting.y+(e.clientY-painting.y)*i/count});if(!a||taped(a.detail))continue;
        const last=stroke.points.at(-1)!;
        if(last.mesh!==a.mesh||new T.Vector3().fromArray(last.point).distanceTo(new T.Vector3().fromArray(a.point))>stroke.radius*.22)stroke.points.push(a);
      }
      paintDirty=true;
    } else if(painting.attachment) {
      const a=anchorAt(e);if(a){painting.attachment.placement.anchor=a;paintDirty=true;}
    } else if(painting.decal) {
      const a=anchorAt(e);if(a){painting.decal.anchor=a;painting.decal.x=painting.decal.y=0;paintDirty=true;}
    }
    painting.x=e.clientX;painting.y=e.clientY;return true;
  }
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
    const on = !!state?.rotating && assemblyPreview.preview.visible && !playback.active && surfaceTool()==='orbit';
    if (on && gizmo.object !== assemblyPreview.preview) gizmo.attach(assemblyPreview.preview);
    if (!on && gizmo.object) gizmo.detach();
    gizmo.enabled = on; gizmoHelper.visible = on;
  }
  gizmo.addEventListener("dragging-changed", e => { controls.enabled = !e.value; });
  gizmo.addEventListener("mouseUp", () => onPlace(placement(), false));
  function pointerDown(e: PointerEvent) {
    if (!state || playback.active || e.button !== 0) return;
    if(surfaceDown(e))return;
    if (gizmo.enabled && gizmo.axis) { down = null; return; }
    if (overPart(e)) {
      // Runs in the capture phase, so orbiting never starts underneath the drag.
      controls.enabled = false; gizmo.enabled = false; down = null;
      camera.getWorldDirection(point);
      plane.setFromNormalAndCoplanarPoint(point, assemblyPreview.preview.position);
      hit(e, []);
      grabbed.copy(assemblyPreview.preview.position);
      if (ray.ray.intersectPlane(plane, point)) grabbed.sub(point); else grabbed.set(0, 0, 0);
      moving = { pointer: e.pointerId, snapped: false, close: false, push: 0, x: e.clientX, y: e.clientY };
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = "grabbing";
      return;
    }
    down = { x: e.clientX, y: e.clientY };
  }
  function pointerMove(e: PointerEvent) {
    if (!state) return;
    hover={clientX:e.clientX,clientY:e.clientY};
    if(surfaceMove(e)){trackCursor();return;}
    if (!moving) {
      if(surfaceTool()!=='orbit'){trackCursor();return;}
      cursor.hide();haunt();
      if (!e.buttons) renderer.domElement.style.cursor = overPart(e) ? "grab" : "";
      return;
    }
    if (e.pointerId !== moving.pointer) return;
    moving.x = e.clientX; moving.y = e.clientY;
    carry();
  }
  function carry() {
    if (!moving || !state) return;
    hit({ clientX: moving.x, clientY: moving.y }, []);
    if (!ray.ray.intersectPlane(plane, point)) return;
    const target = assemblyPreview.guide.position, part = assemblyPreview.preview;
    const view = camera.getWorldDirection(new T.Vector3());
    part.position.copy(point.add(grabbed).addScaledVector(view, moving.push).sub(target).clampScalar(-2, 2).add(target));
    const mode = state.project.mode, depth = part.position.clone().sub(target).dot(view);
    moving.close = screen(part.position).distanceTo(screen(target)) < SNAP_PIXELS[mode];
    moving.snapped = moving.close && (mode !== "expert" || Math.abs(depth) <= DEPTH_LIMIT);
    // Expert gives no "you are close" signal; the part simply fits or not on release.
    const tell = moving.snapped && mode !== "expert";
    partMaterial()?.color.set(tell ? 0x7fe0a0 : 0xe9b675);
    assemblyPreview.area.visible = tell || (state.hint ?? 0) >= 2;
    part.updateMatrixWorld(true);
    plumb.visible = mode !== "normal";
    plumb.position.copy(part.position); plumb.scale.y = Math.max(.001, part.position.y);
    gauge.hidden = mode !== "expert";
    const bounds = host.getBoundingClientRect(), ko = state.lang !== "en";
    gauge.style.left = `${moving.x - bounds.left + 18}px`; gauge.style.top = `${moving.y - bounds.top + 18}px`;
    gauge.textContent = `${ko ? "깊이" : "Depth"} ${depth > 0 ? ko ? "뒤" : "far" : ko ? "앞" : "near"} ${Math.abs(depth).toFixed(2)} · ${ko ? "휠로 밀고 당기기" : "wheel to push/pull"}`;
  }
  function wheel(e: WheelEvent) {
    if (!moving) return;
    e.preventDefault(); e.stopPropagation();
    moving.push -= Math.sign(e.deltaY) * (e.shiftKey ? .02 : .08);
    carry();
  }
  const endDrag = () => { plumb.visible = false; gauge.hidden = true; };
  function pointerUp(e: PointerEvent) {
    if(painting) {
      if(painting.pointer!==e.pointerId)return;
      surfaceMove(e);
      const gesture=painting;painting=undefined;paintDirty=false;paintLayer.preview();
      if(state){decals.sync(state.project);attachments.sync(state.project);}
      controls.enabled=true;
      if(renderer.domElement.hasPointerCapture(e.pointerId))renderer.domElement.releasePointerCapture(e.pointerId);
      if(gesture.stroke)onSurface({type:'stroke',stroke:gesture.stroke});
      if(gesture.decal)onSurface({type:'decal',decal:gesture.decal});
      if(gesture.attachment)onSurface({type:'attachment',...gesture.attachment});
      return;
    }
    if (moving) {
      if (e.pointerId !== moving.pointer) return;
      const { snapped, close } = moving; moving = null; endDrag();
      if (snapped) assemblyPreview.preview.position.copy(assemblyPreview.guide.position);
      partMaterial()?.color.set(0xe9b675);
      controls.enabled = true; renderer.domElement.style.cursor = "";
      onPlace(placement(), snapped, close && !snapped);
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
  const leave = () => { hover = undefined; cursor.hide(); haunt(); };
  const release = () => {
    if(painting){const id=painting.pointer;painting=undefined;paintDirty=false;paintLayer.preview();if(state){decals.sync(state.project);attachments.sync(state.project);}if(renderer.domElement.hasPointerCapture(id))renderer.domElement.releasePointerCapture(id);}
    if (moving) { moving = null; endDrag(); partMaterial()?.color.set(0xe9b675); poseDirty = true; }
    down = null; controls.enabled = true; renderer.domElement.style.cursor = "";
  };
  function keydown(e: KeyboardEvent) { if (e.key === "Escape") release(); }
  let contextLost = false;
  const lost = (e: Event) => { e.preventDefault(); release();contextLost = true; playback.halt(); onDone = undefined; onFail(); };
  const visibilityChanged = () => { last = performance.now();if(document.hidden)release(); };
  renderer.domElement.addEventListener("pointerdown", pointerDown, true);
  renderer.domElement.addEventListener("pointermove", pointerMove);
  renderer.domElement.addEventListener("pointerleave", leave);
  renderer.domElement.addEventListener("pointerup", pointerUp);
  renderer.domElement.addEventListener("pointercancel", release);
  renderer.domElement.addEventListener("webglcontextlost", lost);
  window.addEventListener("keydown", keydown);
  document.addEventListener("visibilitychange", visibilityChanged);
  host.appendChild(renderer.domElement);
  host.appendChild(gauge);
  renderer.domElement.addEventListener("wheel", wheel, { capture: true, passive: false });
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    // Narrow stages widen the lens so the loose part stays in view.
    camera.fov = Math.min(60, 2 * T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(18)) * Math.max(1, 1.3 / camera.aspect))));
    camera.updateProjectionMatrix();
  }); resize.observe(host);
  const walk = { x: 0, z: 0 }, side = new T.Vector3(), step = new T.Vector3();
  // Slides the camera and its target together over the floor, so orbit and zoom keep working.
  function travelCamera(dt: number) {
    if ((!walk.x && !walk.z) || !controls.enabled || document.hidden) return;
    side.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
    // Forward is derived from the screen's right so it stays defined in the top view.
    step.crossVectors(camera.up, side).multiplyScalar(walk.z).addScaledVector(side, walk.x).normalize()
      .multiplyScalar(dt * T.MathUtils.clamp(camera.position.distanceTo(controls.target) * .3, .3, 3.5));
    // Never travel further than 8 units from the stand.
    const { x, z } = controls.target;
    step.x = T.MathUtils.clamp(x + step.x, Math.min(-8, x), Math.max(8, x)) - x;
    step.z = T.MathUtils.clamp(z + step.z, Math.min(-8, z), Math.max(8, z)) - z;
    camera.position.add(step); controls.target.add(step);
    if (surfaceTool() !== 'orbit') trackCursor();
  }
  function frame(now: number) {
    if (disposed || contextLost) return;
    const dt = Math.min((now - last) / 1000, .1); last = now;
    if (playback.active && !playback.paused && !document.hidden) {
      const finished = playback.tick(dt);
      poseDirty = true;
      if (finished || now - reportTime > 120) { onProgress(playback.progress); reportTime = now; }
      if (finished) { const done = onDone; onDone = undefined; done?.(); }
    }
    if (!document.hidden) animateEffects(dt);
    if (dirty) { drawState(); dirty = false; }
    if (rollDirty && !poseDirty) drawRoll();
    rollDirty = false;
    if (poseDirty && !moving) { drawPose(); syncGizmo(); poseDirty = false; trackCursor(); }
    if(paintDirty&&painting){paintLayer.preview(painting.stroke);if(state){decals.sync(state.project,painting.decal);attachments.sync(state.project,painting.attachment);}paintDirty=false;}
    joint.visible = assemblyPreview.preview.visible && (state?.hint ?? 0) >= 2 && !state?.show && state?.project.mode !== "normal";
    if (joint.visible) { joint.position.copy(assemblyPreview.guide.position); joint.scale.setScalar(state?.reduced ? 1 : 1 + .35 * Math.sin(now / 220)); }
    travelCamera(dt);
    controls.update(); renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    update(v) {
      if(painting&&(state?.project.mode!==v.project.mode||state?.surface?.tool!==v.surface?.tool||v.show||v.exploded))release();
      state = v; dirty = true; poseDirty = true;
      const installedParts = v.project.assembly.installed, prefix = `${v.project.mode}:`;
      const protectedParts = v.project.customization.masked.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)).filter(id => installedParts.includes(id));
      const pieces = v.project.customization.tapes.filter(p => p.mode === v.project.mode && installedParts.includes(p.anchor.detail));
      if (v.show || v.project.mode === 'normal') tape.sync([], []); else tape.sync(protectedParts, pieces);
      if (!whole()) { effects.clear(); }
      if(surfaceTool()==='orbit'){cursor.hide();haunt();if(renderer.domElement.style.cursor.startsWith('url')||renderer.domElement.style.cursor==='not-allowed')renderer.domElement.style.cursor='';}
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
    move(x, z) { walk.x = x; walk.z = z; },
    view(top) { controls.minDistance=1.5;camera.near=.05;camera.updateProjectionMatrix();camera.position.set(top ? .01 : 6.4, top ? 11 : 5.6, top ? .01 : 8); controls.target.set(0, 1, 0); controls.update(); },
    focusAssembly() {
      if(!assemblyPreview.preview.visible)return;
      const bounds=new T.Box3().setFromObject(assemblyPreview.preview),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
      const direction=camera.position.clone().sub(controls.target).normalize();
      const distance=Math.max(.25,Math.min(12,Math.max(size.x,size.y,size.z)/(2*Math.tan(camera.fov*Math.PI/360))*1.6));
      controls.minDistance=.15;camera.near=.01;camera.updateProjectionMatrix();controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);controls.update();
    },
    stepDrawing(parts, context) { const result = drafting.step(parts, context); renderer.render(scene, camera); return result; },
    exampleDrawing(parts) { const result = drafting.example(parts); renderer.render(scene, camera); return result; },
    runnerDrawing(items) { const result = drafting.runner(items); renderer.render(scene, camera); return result; },
    fire() {
      const siege = state?.project.pose === "siege";
      if (!whole() || !effects.fire(siege)) return false;
      sound.fire(siege); return true;
    },
    photo() {
      cursor.hide();haunt();
      // Rendering right before reading keeps the buffer without preserveDrawingBuffer.
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/png");
    },
    capturePaint(source) {
      const colors:Record<string,string>={};if(!state)return colors;
      const project=source??state.project;
      meshes.forEach((group,i)=>group.forEach(mesh=>{
        const original=originals.get(mesh)!,key=`${kit.parts[i].id}:${original.slot}`;
        if(colors[key]||!(original.source instanceof T.MeshStandardMaterial))return;
        const material=original.source.clone();applySurface(material,original.source,project,kit.parts[i].id,original.slot);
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
      renderer.domElement.removeEventListener("pointerleave", leave);
      renderer.domElement.removeEventListener("wheel", wheel, { capture: true });
      gauge.remove(); plumb.removeFromParent(); plumb.geometry.dispose(); plumb.material.dispose();
      cursor.dispose();tape.dispose();drafting.dispose();turret.release();gear.release();effects.dispose();sound.silence();
      gizmo.detach(); gizmo.dispose(); gizmoHelper.removeFromParent();
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointercancel", release);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      mixer.stopAllAction(); mixer.uncacheRoot(model);
      paintLayer.dispose();decals.dispose();phantom.dispose();attachments.dispose();assemblyPreview.dispose();selectionBox.geometry.dispose();(selectionBox.material as T.Material).dispose();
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
