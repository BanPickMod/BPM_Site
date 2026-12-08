import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { available, commit, complete, fresh, mount, parseProject, snapshot, travel, validateKit, type Kit } from "../../lib/workshop/project.ts";
import { AnimationMixer, Box3, LoopOnce, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MechanismPlayback, canAnimateKit, mechanismForKit } from "../../lib/workshop/motion.ts";
import { batchStaticParts } from "../../lib/workshop/batching.ts";
import { Matrix4, Mesh } from "three";
import { applyKitPose } from "../../lib/workshop/poses.ts";
import { beltPath, compressedBeltPath, rigNodes } from "../../lib/workshop/kinematics.ts";
import { measureHoseClearance, segmentDistance } from "../../lib/workshop/clearance.ts";
// Preserved v5 mechanical regression. The current v6 modeling contract is
// checked separately in workshop-v6.test.mts; v5 clearance is not v6 evidence.
const kit: Kit = JSON.parse(readFileSync(new URL("../../content/workshop/crucio-v5-kit.json", import.meta.url), "utf8"));
const legacyKit: Kit = JSON.parse(readFileSync(new URL("../../content/workshop/crucio-v2-kit.json", import.meta.url), "utf8"));
test("kit DAG, prerequisites, duplicate mount and completion", () => {
  validateKit(kit);
  let p = fresh(kit);
  assert.equal(mount(p, kit, "D05"), p);
  for (const part of kit.parts) {
    assert.ok(available(p, part), part.id);
    p = mount(p, kit, part.id);
    assert.equal(mount(p, kit, part.id), p);
  }
  assert.ok(complete(p, kit));
  assert.throws(() => validateKit({ ...kit, parts: [...kit.parts, kit.parts[0]] }));
  assert.throws(() => validateKit({ ...kit, parts: kit.parts.map(p => ({ ...p, dependsOn: [p.id] })) }));
});
test("paint, undo/redo, reset and JSON roundtrip keep state consistent", () => {
  let p = fresh(kit);
  for (const part of kit.parts) p = mount(p, kit, part.id);
  const before = p;
  p = commit(p, { ...snapshot(p), colors: { "C01:armor": "#abcdef" } });
  assert.deepEqual(travel(p, "undo").colors, before.colors);
  assert.deepEqual(travel(travel(p, "undo"), "redo"), p);
  p = commit(p, { ...snapshot(p), pose: kit.supportedPoses?.includes("siege") === false ? "tank" : "siege" });
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p)), kit), p);
  const reset = commit(p, snapshot(fresh(kit)));
  assert.deepEqual(travel(reset, "undo").assembled, p.assembled);
  assert.equal(travel(reset, "undo").pose, p.pose);
  assert.deepEqual(travel(commit(travel(p, "undo"), { ...snapshot(p), colors: {} }), "redo").checkpoint.future, []);
});
test("malformed, incompatible, missing prerequisites, bad paint/history rejected", () => {
  const p = fresh(kit);
  for (const value of [null, {}, { ...p, schemaVersion: 9 }, { ...p, assetVersion: 9 }, { ...p, assembled: ["D05"] }, { ...p, assembled: ["A01", "A01"] }, { ...p, pose: "siege" }, { ...p, colors: { "A01:armor": "red" } }, { ...p, colors: { "no:slot": "#aabbcc" } }, { ...p, checkpoint: { past: [{}], future: [] } }]) {
    assert.throws(() => parseProject(value, kit));
  }
});
test("preserved v2 GLB nodes, material slots, clips and 20 deployment cycles", async () => {
  const kit = legacyKit;
  const bytes = readFileSync(new URL(`../../public${kit.asset}`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  for (const part of kit.parts) {
    const node = gltf.scene.getObjectByName(part.node);
    assert.ok(node, part.node);
    const slots = new Set<string>();
    node.traverse((o: any) => { if (o.isMesh) slots.add(o.material.name); });
    part.slots.forEach(s => assert.ok(slots.has(s), `${part.id}:${s}`));
  }
  const clip = gltf.animations.find(c => c.name === "deploy"); assert.ok(clip);
  const mixer = new AnimationMixer(gltf.scene), action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1); action.clampWhenFinished = true; action.play();
  const nodes = kit.parts.map(p => gltf.scene.getObjectByName(p.node)!);
  mixer.setTime(0); gltf.scene.updateMatrixWorld(true);
  const start = nodes.map(n => n.getWorldPosition(new Vector3()));
  let end: Vector3[] = [];
  for (let cycle = 0; cycle < 20; cycle++) {
    action.paused = false; mixer.setTime(clip.duration - .00001);
    gltf.scene.updateMatrixWorld(true);
    if (!cycle) end = nodes.map(n => n.getWorldPosition(new Vector3()));
    nodes.forEach((n, i) => assert.ok(n.getWorldPosition(new Vector3()).distanceTo(end[i]) < .00001));
    action.paused = false; mixer.setTime(0);
    gltf.scene.updateMatrixWorld(true);
    nodes.forEach((n, i) => assert.ok(n.getWorldPosition(new Vector3()).distanceTo(start[i]) < .00001));
  }
  assert.ok(end.some((p, i) => p.distanceTo(start[i]) > .5));
});
test("expert parts belong to their normal group, and v1 save history migrates", async () => {
  assert.equal(kit.parts.length, 22);
  assert.ok(kit.details!.length > legacyKit.details!.length, "detail growth has no arbitrary maximum");
  const bytes = readFileSync(new URL(`../../public${kit.asset}`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  for (const d of kit.details!) {
    const node = gltf.scene.getObjectByName(d.node); assert.ok(node, d.id);
    const group = gltf.scene.getObjectByName(d.group)!;
    let parent = node.parent;
    while (parent && parent !== group) parent = parent.parent;
    assert.equal(parent, group, `${d.id} must inherit its assembly visibility`);
  }
  let p = fresh(kit);
  p = mount(p, kit, "A01");
  p = commit(p, { ...snapshot(p), colors: { "A01:dark": "#c0ffee" } });
  const migrated = parseProject({ ...p, assetVersion: 1 }, kit);
  assert.equal(migrated.assetVersion, kit.assetVersion);
  assert.deepEqual(migrated.colors, p.colors);
  assert.deepEqual(migrated.checkpoint, p.checkpoint);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(migrated)), kit), migrated);
});

test("static reference model loads complete geometry, paint slots and grounded tracks without a clip", async () => {
  assert.ok(kit.supportedPoses?.includes("tank"));
  assert.deepEqual(kit.clips, []);
  const bytes = readFileSync(new URL(`../../public${kit.asset}`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  assert.equal(gltf.animations.length, 0);
  gltf.scene.updateMatrixWorld(true);
  const geometries = new Set(); let meshInstances = 0;
  gltf.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    meshInstances++; geometries.add(o.geometry);
    const positions = o.geometry.attributes.position;
    assert.ok(positions.count > 0 && o.geometry.attributes.normal);
    for (const value of positions.array) assert.ok(Number.isFinite(value));
  });
  assert.ok(meshInstances > geometries.size * 2, "repeated tread and pin geometry must be shared");
  for (const part of kit.parts) {
    const node = gltf.scene.getObjectByName(part.node)!;
    const materials = new Set<string>();
    node.traverse((o: any) => { if (o.isMesh) materials.add(o.material.name); });
    part.slots.forEach(slot => assert.ok(materials.has(slot), `${part.id}:${slot}`));
  }
  const bounds = new Box3().setFromObject(gltf.scene);
  const size = bounds.getSize(new Vector3());
  const hullBounds=new Box3();
  for(const p of kit.parts.filter(p=>!["D03","D04","D05"].includes(p.id))) hullBounds.union(new Box3().setFromObject(gltf.scene.getObjectByName(p.node)!));
  const hullSize=hullBounds.getSize(new Vector3());
  // The user requested longer tank barrels; compare reference length against the hull footprint.
  assert.ok(Math.abs(size.y / size.x - 1.274777 / 2.168242) < .05 && Math.abs(hullSize.z / size.x - 2.833109 / 2.168242) < .05, `reference hull proportions ${hullSize.toArray()}`);
  assert.ok(bounds.min.y >= -.015 && bounds.min.y < .03, `ground plane ${bounds.min.y}`);
  for (const id of ["B01", "B02", "B03", "B04", "E01", "E02"]) {
    const track = new Box3().setFromObject(gltf.scene.getObjectByName(id)!);
    assert.ok(track.min.y >= -.015 && track.min.y < .03, `${id} ground ${track.min.y}`);
  }
  for (const [left,right] of [["B01","B02"],["B03","B04"],["C01","C02"],["C03","C04"],["D04","D05"],["E01","E02"]]) {
    const a=new Box3().setFromObject(gltf.scene.getObjectByName(left)!);
    const b=new Box3().setFromObject(gltf.scene.getObjectByName(right)!);
    assert.ok(a.getSize(new Vector3()).distanceTo(b.getSize(new Vector3())) < .00001, `${left}/${right} dimensions`);
    assert.ok(Math.abs(a.min.x+b.max.x)<.00001 && Math.abs(a.max.x+b.min.x)<.00001, `${left}/${right} reflected bounds`);
  }
  const middle=new Box3().setFromObject(gltf.scene.getObjectByName("E01")!);
  const front=new Box3().setFromObject(gltf.scene.getObjectByName("B01")!);
  assert.ok(middle.min.x < front.min.x - .3, "middle track is outboard, not a third inline copy");
  console.log(`Model width/height/length: ${size.toArray().map(v=>v.toFixed(3)).join(" / ")}`);
});

test("tank cannons clear the front hull slightly and telescope back in siege without resizing", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  applyKitPose(scene,kit,"tank"); scene.updateMatrixWorld(true);
  const hull=new Box3();
  for(const p of kit.parts.filter(p=>!["D03","D04","D05"].includes(p.id))) hull.union(new Box3().setFromObject(scene.getObjectByName(p.node)!));
  for(const gid of ["D04","D05"]) {
    const bounds=new Box3().setFromObject(scene.getObjectByName(gid)!);
    assert.ok(bounds.max.z-hull.max.z>.12&&bounds.max.z-hull.max.z<.30,`${gid} modest muzzle overhang ${bounds.max.z-hull.max.z}`);
    assert.ok(Math.abs(scene.getObjectByName('pose_tank_barrel_'+gid)!.position.z-1.04)<1e-6);
    const shroud=kit.details!.find(d=>d.group===gid&&d.label==="hollow faceted cannon shroud")!;
    const width=new Box3().setFromObject(scene.getObjectByName(shroud.node)!).getSize(new Vector3()).x;
    assert.ok(width>.35&&width<.37,`${gid} narrowed jacket width ${width}`);
    const center=new Box3().setFromObject(scene.getObjectByName('pose_tank_central_spine')!);
    assert.ok(Math.abs(center.max.z-bounds.max.z)<.01,"central spine ends at same muzzle line");
  }
  applyKitPose(scene,kit,"siege");
  for(const gid of ["D04","D05"]) assert.ok(scene.getObjectByName('pose_tank_barrel_'+gid)!.position.length()<1e-6);
});

test("v2 saves preserve paint, assembly, history and a supported endpoint pose", () => {
  let p = fresh(legacyKit);
  for (const part of legacyKit.parts) p = mount(p, legacyKit, part.id);
  p = commit(p, { ...snapshot(p), colors: { "F03:accent": "#abcdef", "C01:armor": "#112233" }, pose: "siege" });
  const migrated = parseProject(p, kit);
  assert.equal(migrated.assetVersion, kit.assetVersion);
  assert.equal(migrated.pose, kit.supportedPoses?.includes("siege") ? "siege" : "tank");
  assert.deepEqual(migrated.colors, p.colors);
  assert.deepEqual(migrated.assembled, p.assembled);
  assert.equal(migrated.checkpoint.past.length, p.checkpoint.past.length);
  assert.ok(migrated.checkpoint.past.every(s => s.pose === "tank"));
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(migrated)), kit), migrated);
});

test("detailed static endpoints retain part ancestry, grounded tracks and claws, and inspection", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const allNodes: any[]=[]; gltf.scene.traverse(o=>allNodes.push(o));
  const initial=new Map(allNodes.map(n=>[n.name,n.position.clone()]));
  applyKitPose(gltf.scene,kit,"tank"); gltf.scene.updateMatrixWorld(true);
  for (const node of allNodes) assert.ok(node.position.distanceTo(initial.get(node.name))<.00001,`tank rest transform ${node.name}`);
  const baseline=new Map(kit.parts.map(p=>[p.id,new Box3().setFromObject(gltf.scene.getObjectByName(p.node)!)]));
  for (let cycle=0;cycle<3;cycle++) {
    applyKitPose(gltf.scene,kit,"siege"); gltf.scene.updateMatrixWorld(true);
    const nose = new Vector3(0,0,1).applyQuaternion(gltf.scene.getObjectByName("pose_track_1")!.quaternion);
    assert.ok(nose.y < -.1,"front track points down towards its outside contact");
    for (const id of ["B01","B02","B03","B04"]) {
      const b=new Box3().setFromObject(gltf.scene.getObjectByName(id)!);
      assert.ok(Math.abs(b.min.y)<.018,`${id} siege ground ${b.min.y}`);
    }
    for (const d of kit.details!.filter(d=>/ground claw fork toe|ground shoe center/.test(d.label))) {
      const b=new Box3().setFromObject(gltf.scene.getObjectByName(d.node)!);
      assert.ok(Math.abs(b.min.y)<.018,`${d.id} claw ground ${b.min.y}`);
    }
    const cassette = new Box3().setFromObject(gltf.scene.getObjectByName("pose_middle_pack_E01")!);
    assert.ok(cassette.max.x < -.91, `track cassette must stay outside crew wall ${cassette.max.x}`);
    const wing=kit.details!.find(d=>d.group==="A02"&&d.label==="hull lateral shoulder winglet")!;
    assert.ok(cassette.max.y<new Box3().setFromObject(gltf.scene.getObjectByName(wing.node)!).min.y-.01,"cassette clears shoulder roof");
    applyKitPose(gltf.scene,kit,"tank"); gltf.scene.updateMatrixWorld(true);
    for (const p of kit.parts) {
      const b=new Box3().setFromObject(gltf.scene.getObjectByName(p.node)!);
      assert.ok(b.min.distanceTo(baseline.get(p.id)!.min)<.00001 && b.max.distanceTo(baseline.get(p.id)!.max)<.00001,p.id);
    }
  }
  const hatch=gltf.scene.getObjectByName("F02")!, closed=hatch.quaternion.clone();
  applyKitPose(gltf.scene,kit,"tank",true,true);
  assert.ok(hatch.quaternion.angleTo(closed)>1,"hatch actually opens");
  for(const name of kit.inspection!.coverGroups) assert.equal(gltf.scene.getObjectByName(name)!.visible,false);
  assert.ok(kit.details!.some(d=>d.label.includes("seat cushion")) && kit.details!.some(d=>d.label.includes("cyan status lamp")));
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString("utf8"));
  assert.equal(json.images,undefined,"no source game texture is embedded");
});

test("compact running gear keeps wheel circles separated and brake axes aligned", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  gltf.scene.updateMatrixWorld(true);
  const world=(id:string)=>gltf.scene.getObjectByName(id)!.getWorldPosition(new Vector3());
  for(const gid of ["B01","B02","B03","B04","E01","E02"]) {
    const wheels=kit.details!.filter(d=>d.group===gid&&d.label==="paired road wheel rubber tire");
    const ends=kit.details!.filter(d=>d.group===gid&&["compensating idler","drive sprocket"].includes(d.label));
    assert.equal(wheels.length,6); assert.equal(ends.length,2);
    for(const wheel of wheels) for(const end of ends) {
      const a=world(wheel.node),b=world(end.node);
      assert.ok(Math.hypot(a.y-b.y,a.z-b.z)>.195+.24,`${gid} wheel/idler radial clearance`);
    }
    const rotor=kit.details!.find(d=>d.group===gid&&d.label==="brake rotor twin friction faces")!;
    const drive=ends.find(d=>d.label==="drive sprocket")!;
    const a=world(rotor.node),b=world(drive.node);
    assert.ok(Math.hypot(a.y-b.y,a.z-b.z)<.00001,`${gid} coaxial brake`);
  }
});

test("rigid review keeps sockets connected and segment dimensions fixed throughout a roundtrip", async () => {
  assert.ok(kit.kinematics, "kinematic rig must be exported, not stale v5 asset");
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const nodes=rigNodes(gltf.scene), world=(name:string)=>nodes.get(name)!.getWorldPosition(new Vector3());
  for(const pose of ["tank","siege"] as const) for(const [name,t] of Object.entries(kit.poses![pose]!)) {
    assert.ok(t.scale.every(s=>Math.abs(s-1)<1e-6),`${pose}/${name} cannot resize`);
  }
  applyKitPose(gltf.scene,kit,"tank"); gltf.scene.updateMatrixWorld(true);
  const rest=new Map([...nodes].map(([name,node])=>[name,node.matrixWorld.clone()]));
  for(const gid of ["E01","E02"]) {
    const belt=kit.kinematics!.belts.find(b=>b.group===gid)!;
    const beltBounds=new Box3(); belt.nodes.forEach(n=>beltBounds.union(new Box3().setFromObject(nodes.get(n)!)));
    for(const d of kit.details!.filter(d=>d.group===gid&&/ground shoe center|ground claw fork toe|ground heel pad/.test(d.label))) {
      const foot=new Box3().setFromObject(nodes.get(d.node)!);
      const overlap=foot.clone().expandByScalar(.005).intersect(beltBounds);
      assert.ok(overlap.isEmpty(),`${d.node} folded foot clears cassette in its outboard pocket`);
    }
  }
  for(let step=0;step<=200;step++) {
    const u=step<=100?step/100:(200-step)/100;
    applyKitPose(gltf.scene,kit,"tank",false,false,u); gltf.scene.updateMatrixWorld(true);
    for(const c of kit.kinematics!.chains) {
      let end=world(c.start);
      for(let i=0;i<c.nodes.length;i++) {
        const node=nodes.get(c.nodes[i])!, base=world(c.nodes[i]);
        assert.ok(base.distanceTo(end)<.00002,`${c.start} link ${i} continuity @${u}`);
        end=node.localToWorld(new Vector3(0,c.lengths[i],0));
        assert.ok(Math.abs(base.distanceTo(end)-c.lengths[i])<.00002,`${c.start} rigid length @${u}`);
        assert.ok(node.scale.distanceTo(new Vector3(1,1,1))<.00001);
      }
      assert.ok(end.distanceTo(world(c.end))<.00002,`${c.start} distal socket @${u}`);
    }
    for(const c of kit.kinematics!.actuators) {
      assert.ok(world(c.barrel).distanceTo(world(c.start))<.00002);
      assert.ok(world(c.rod).distanceTo(world(c.end))<.00002);
      const distance=world(c.start).distanceTo(world(c.end));
      assert.ok(c.barrelLength+c.rodLength-distance>.02,`piston overlap @${u}`);
    }
    for(const belt of kit.kinematics!.belts) if(belt.group.startsWith("B")) {
      const bounds=new Box3(); belt.nodes.forEach(n=>bounds.union(new Box3().setFromObject(nodes.get(n)!)));
      assert.ok(bounds.min.y>-.015,`${belt.group} swept belt ground @${u}: ${bounds.min.y}`);
    }
    if(u>.16&&u<1)for(const gid of ["E01","E02"]) {
      const foot=new Box3();
      for(const d of kit.details!.filter(d=>d.group===gid&&/ground shoe center|ground claw fork toe|ground heel pad/.test(d.label)))foot.union(new Box3().setFromObject(nodes.get(d.node)!));
      assert.ok(foot.min.y>-.015&&foot.max.y<kit.kinematics!.footCeiling!+.005,`${gid} foot stays between ground and open cover @${u}`);
    }
  }
  for(const [name,node] of nodes) {
    const previous=rest.get(name)!;
    node.matrixWorld.elements.forEach((v,i)=>assert.ok(Math.abs(v-previous.elements[i])<.00002,`${name} reversible transform`));
  }
});

test("clearance sequencing moves pods out before retracting and keeps nested tube air gaps", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const nodes=rigNodes(scene);
  applyKitPose(scene,kit,"tank",false,false,.08);
  for(const [gid,sign] of [["D04",-1],["D05",1]] as const) {
    assert.ok(Math.abs(nodes.get('pose_side_gun_'+gid)!.position.x-sign*1.08)<1e-6);
    assert.ok(Math.abs(nodes.get('pose_side_gun_'+gid)!.position.z-.05)<1e-6,"backward stroke waits for lateral clearance");
    assert.ok(Math.abs(nodes.get('pose_tank_barrel_'+gid)!.position.z-1.04)<1e-6,"jacket stays extended during lateral movement");
  }
  applyKitPose(scene,kit,"tank",false,false,.4);
  assert.ok(Math.abs(nodes.get('pose_shock_stage_1')!.position.z+1.12)<1e-6,"shock carriage waits for receiver retraction");
  assert.ok(Math.abs(nodes.get('pose_central_receiver')!.position.z+1.25)<1e-6);
  applyKitPose(scene,kit,"tank"); scene.updateMatrixWorld(true);
  for(const gid of ["D04","D05"]) {
    const detail=kit.details!.find(d=>d.group===gid&&d.label==='fixed telescopic tank cannon sleeve')!;
    const size=new Box3().setFromObject(nodes.get(detail.node)!).getSize(new Vector3());
    assert.ok((.34*.574-size.x)/2>.005&&(.13*.88-size.y)/2>.005,"rectangular sleeve clears shroud flat aperture");
  }
  const center=new Box3().setFromObject(nodes.get('pose_tank_central_spine')!);
  assert.ok(center.min.y-2.08>.005&&2.18-center.max.y>.005,"central slide clears receiver top and bottom");
});

test("running gear cycles pads, pins and guides together and preserves belt length under common compression", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const nodes=rigNodes(gltf.scene);
  for(const belt of kit.kinematics!.belts) {
    const carrier=nodes.get(belt.nodes[0])!;
    assert.equal(carrier.children.length,5,"shoe + pin + guide + 2 connectors");
    applyKitPose(gltf.scene,kit,"tank"); gltf.scene.updateMatrixWorld(true);
    const initial=carrier.position.clone(), offsets=carrier.children.map(n=>n.position.clone());
    const path=beltPath(belt.circles);
    for(const travel of [0,.01,.03,.045]) assert.ok(Math.abs(compressedBeltPath(belt.circles,travel).path.length-path.length)<1e-6,"tensioner preserves connector pitch under compression");
    applyKitPose(gltf.scene,kit,"tank",false,false,undefined,.3,.03);
    gltf.scene.updateMatrixWorld(true);
    assert.ok(carrier.position.distanceTo(initial)>.05,"belt actually circulates");
    carrier.children.forEach((n,i)=>assert.ok(n.position.distanceTo(offsets[i])<1e-6));
    let loopLength=0;
    // Carrier spacing is measured as arc distance, preserving connector pitch.
    const wheel=nodes.get(belt.wheels[0])!;
    assert.ok(Math.abs(wheel.position.y-(-.24+.03))<1e-6);
    for(let i=0;i<2000;i++) {
      const a=path.sample(i*path.length/2000),b=path.sample((i+1)*path.length/2000);
      loopLength+=Math.hypot(a[0]-b[0],a[1]-b[1]);
    }
    assert.ok(Math.abs(loopLength-path.length)<.001);
    applyKitPose(gltf.scene,kit,"tank",false,false,undefined,path.length,0);
    assert.ok(carrier.position.distanceTo(initial)<.00001,"full belt revolution returns exactly");
  }
});

test("static instancing preserves physical world positions and exploded-view movement", async () => {
  const bytes = readFileSync(new URL(`../../public${kit.asset}`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const groups = kit.parts.map(p => gltf.scene.getObjectByName(p.node)!);
  const renderMeshes = () => {
    let count = 0;
    gltf.scene.traverse(o => { if (o instanceof Mesh && o.visible) count++; });
    return count;
  };
  const before = renderMeshes();
  const batching = batchStaticParts(groups);
  assert.ok(renderMeshes() < before / 2, `${before} -> ${renderMeshes()}`);
  const matrix = new Matrix4();
  for (const exploded of [true, false]) {
    for (const d of kit.details!) gltf.scene.getObjectByName(d.node)!.position.y += exploded ? .12 : -.12;
    gltf.scene.updateMatrixWorld(true); batching.update();
    for (const { mesh, sources } of batching.batches) {
      sources.forEach((source, i) => {
        mesh.getMatrixAt(i, matrix); matrix.premultiply(mesh.matrixWorld);
        assert.ok(new Vector3().setFromMatrixPosition(matrix).distanceTo(source.getWorldPosition(new Vector3())) < .00001);
        assert.equal(source.visible, false);
      });
    }
  }
  console.log(`Static render mesh submissions: ${before} -> ${renderMeshes()}`);
});

test("viewer batching follows solved hoses, linkages and moving belts", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const batching=batchStaticParts(kit.parts.map(p=>gltf.scene.getObjectByName(p.node)!));
  const matrix=new Matrix4();
  for(const u of [0,.35,.65,1,0]) {
    applyKitPose(gltf.scene,kit,"tank",false,false,u,.37,.03);
    gltf.scene.updateMatrixWorld(true); batching.update();
    for(const {mesh,sources} of batching.batches) sources.forEach((source,i)=>{
      mesh.getMatrixAt(i,matrix); matrix.premultiply(mesh.matrixWorld);
      matrix.elements.forEach((n,j)=>assert.ok(Math.abs(n-source.matrixWorld.elements[j])<.00001,`${source.name} solved instance transform`));
    });
  }
});

test("hose service loops keep authored bend radius and nonlocal self-clearance", async () => {
  assert.equal(segmentDistance(new Vector3(-1,0,0),new Vector3(1,0,0),new Vector3(0,-1,0),new Vector3(0,1,0)),0);
  assert.ok(Math.abs(segmentDistance(new Vector3(),new Vector3(1,0,0),new Vector3(0,2,0),new Vector3(1,2,0))-2)<1e-8);
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  for(let step=0;step<=100;step++) {
    applyKitPose(scene,kit,"tank",false,false,step/100);
    for(const h of measureHoseClearance(scene,kit)) {
      assert.ok(h.bend>=4*h.radius,`${h.name} authored minimum bend @${step}: ${h.bend}`);
      assert.ok(h.gap>.005,`${h.name} nonlocal self-gap @${step}: ${h.gap}`);
    }
  }
});
test("preserved v2 pivots, elevation and ground contact remain available", async () => {
  const kit = legacyKit;
  const bytes = readFileSync(new URL(`../../public${kit.asset}`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const mixer = new AnimationMixer(gltf.scene), clip = gltf.animations.find(c => c.name === "deploy")!;
  assert.ok(Math.abs(clip.duration - 8) < .05, `clip duration ${clip.duration}`);
  const action = mixer.clipAction(clip); action.setLoop(LoopOnce,1); action.clampWhenFinished = true; action.play();
  const at = (progress: number) => { action.paused = false; mixer.setTime(progress * (clip.duration - .00001)); gltf.scene.updateMatrixWorld(true); };
  const world = (name: string) => gltf.scene.getObjectByName(name)!.getWorldPosition(new Vector3());
  at(0); const muzzleStart = world("D04_05"), podStart = world("B01");
  const podGap = world("B01").distanceTo(world("C01"));
  for (let i = 0; i <= 100; i++) {
    at(i/100);
    assert.ok(Math.abs(world("B01").distanceTo(world("C01")) - podGap) < .00001);
    for (const id of ["D03", "D04", "D05"]) assert.equal(gltf.scene.getObjectByName(id)!.parent!.parent!.name, id === "D03" ? "rig_turret_lift" : "rig_gun_elevation");
    for (const d of kit.details!.filter(p => /ground shoe/.test(p.label))) {
      const bounds = new Box3().setFromObject(gltf.scene.getObjectByName(d.node)!);
      assert.ok(bounds.min.y >= -.015, `shoe ${d.id} underground at ${i}: ${bounds.min.y}`);
      for (const pod of ["B01","B02","B03","B04"]) {
        const track = new Box3();
        for (const belt of kit.details!.filter(p => p.group === pod && p.label.includes("belt run"))) track.union(new Box3().setFromObject(gltf.scene.getObjectByName(belt.node)!));
        const overlap = bounds.clone().intersect(track);
        const size = overlap.getSize(new Vector3());
        assert.ok(Math.min(size.x,size.y,size.z) < .01, `shoe ${d.id} overlaps ${pod} at ${i}: ${size.toArray()} shoe ${bounds.min.toArray()} / ${bounds.max.toArray()} track ${track.min.toArray()} / ${track.max.toArray()}`);
      }
      if (i === 100) assert.ok(Math.abs(bounds.min.y) < .015, `shoe ${d.id} must contact ground: ${bounds.min.y}`);
    }
  }
  assert.ok(world("D04_05").y - muzzleStart.y > .65, "gun must rise, not dip");
  assert.ok(world("B01").distanceTo(podStart) > .5);
  at(.15); const early = world("D04_05");
  assert.ok(Math.abs(early.y - muzzleStart.y) < .01, "gun elevation waits for track clearance");
});
test("procedural and legacy kits expose their own playback duration", () => {
  assert.equal(canAnimateKit(kit), true);
  assert.equal(mechanismForKit(kit)?.duration, 12);
  assert.equal(canAnimateKit(legacyKit), true);
  assert.equal(mechanismForKit(legacyKit)?.duration, 8);
  assert.equal(canAnimateKit({ ...kit, kinematics: undefined }), false);
});

test("playback supports live speed, paused seeking, cancellation origin and instant motion", () => {
  const p = new MechanismPlayback();
  p.start(1, 12, 1);
  for (let i=0;i<30;i++) p.tick(.1);
  assert.ok(Math.abs(p.progress-.25)<1e-9);
  p.setSpeed(2);
  for (let i=0;i<15;i++) p.tick(.1);
  assert.ok(Math.abs(p.progress-.5)<1e-9);
  p.seek(.75); assert.equal(p.paused,true);
  p.tick(.1); assert.equal(p.progress,.75);
  p.paused=false;
  for (let i=0;i<15;i++) p.tick(.1);
  assert.equal(p.progress,1); assert.equal(p.active,false);
  p.start(0,12,.25);
  for (let i=0;i<480;i++) p.tick(.1);
  assert.equal(p.progress,0); assert.equal(p.active,false);
  p.seek(.6); p.start(1,12,1,false,0);
  p.seek(.8); p.cancel(12,2);
  assert.equal(p.paused,false);
  for(let i=0;i<48;i++) p.tick(.1);
  assert.equal(p.progress,0); assert.equal(p.active,false);
  p.seek(Number.NaN); p.tick(Number.NaN); assert.equal(p.progress,0);
  p.start(1,12,.25,true); assert.equal(p.tick(0),true); assert.equal(p.progress,1);
  p.start(0,12,2,true); p.tick(0); assert.equal(p.progress,0);
  p.start(1,12,1); p.seek(1); p.paused=false;
  assert.equal(p.tick(0),true); assert.equal(p.progress,1);
  p.halt(); assert.equal(p.active,false);
});

test("timed forward, reverse and seek reproduce manual GLB rig transforms", async () => {
  const bytes=readFileSync(new URL(`../../public${kit.asset}`,import.meta.url));
  const parse=()=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  const animated=(await parse()).scene, manual=(await parse()).scene;
  const nodes=rigNodes(animated), reference=rigNodes(manual);
  const p=new MechanismPlayback();
  let source: "tank" | "siege" = "tank";
  const compare=()=>{
    applyKitPose(animated,kit,source,false,false,p.progress);
    applyKitPose(manual,kit,"tank",false,false,p.progress);
    animated.updateMatrixWorld(true); manual.updateMatrixWorld(true);
    for(const [name,node] of nodes) {
      const expected=reference.get(name)!;
      assert.ok(node.matrixWorld.elements.every((v,i)=>Math.abs(v-expected.matrixWorld.elements[i])<1e-8),`${name} @${p.progress}`);
    }
  };
  p.start(1,12,1);
  for(let i=0;i<120;i++) { p.tick(i%2 ? .075 : .025); if(i%20===0) compare(); }
  assert.ok(Math.abs(p.progress-.5)<1e-9);
  p.seek(.83); compare(); p.paused=false;
  while(p.active) p.tick(.1);
  compare(); assert.equal(p.progress,1);
  source="siege"; p.start(0,12,2);
  for(let i=0;i<60;i++) { p.tick(.1); if(i%10===0) compare(); }
  compare(); assert.equal(p.progress,0);
});

test("playback respects 8 seconds, speed, pause, cancellation and reduced motion", () => {
  const playback = new MechanismPlayback();
  playback.start(1,8,1);
  for (let i=0;i<40;i++) playback.tick(.1);
  assert.ok(Math.abs(playback.progress-.5)<.00001);
  playback.paused=true; playback.tick(.1); assert.ok(Math.abs(playback.progress-.5)<.00001);
  playback.cancel(8,1);
  assert.equal(playback.paused,false);
  for (let i=0;i<41;i++) playback.tick(.1);
  assert.equal(playback.progress,0); assert.equal(playback.active,false);
  playback.start(1,8,.5);
  for (let i=0;i<80;i++) playback.tick(.1);
  assert.ok(Math.abs(playback.progress-.5)<.00001);
  playback.start(0,8,1,true); playback.tick(.1);
  assert.equal(playback.progress,0);
});
