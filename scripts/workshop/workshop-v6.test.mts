import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3, SRGBColorSpace, Matrix4, ShaderLib } from 'three';
import sharp from 'sharp';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { batchStaticParts } from '../../lib/workshop/batching.ts';
import { validateKit, fresh, mount, complete, parseProject, commit, snapshot, travel, PLASTIC_FINISH, PAINTED_FINISH, type Kit } from '../../lib/workshop/project.ts';
import { applySurface } from '../../lib/workshop/surface.ts';
import { applyKitPose } from '../../lib/workshop/poses.ts';
import { MechanismPlayback, canAnimateKit } from '../../lib/workshop/motion.ts';
import {applyPreset,paintSelection,paintTargets,modeColors,weatheringSelection,previewWeathering,DECAL_TARGETS,DECAL_KINDS,type Decal} from '../../lib/workshop/customization.ts';
import {ATTACHMENTS} from '../../lib/workshop/attachment-catalog.ts';
import {createAttachmentLayer} from '../../lib/workshop/attachments.ts';
import {applyWeathering,prepareWeatheringGeometry} from '../../lib/workshop/weathering.ts';
import {CLEAN_WEATHERING,WEATHERING_PRESETS,weatheringContext,weatheringResponse,type WeatheringPreview} from '../../lib/workshop/weathering-state.ts';
import {pickPart} from '../../lib/workshop/selection.ts';
import {projectDecal,decalTarget} from '../../lib/workshop/decals.ts';
import {projectSurface} from '../../lib/workshop/surface-geometry.ts';
import {encodeStroke} from '../../lib/workshop/surface-state.ts';
import {applySurfaceAction} from '../../lib/workshop/surface-actions.ts';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const output=process.env.WORKSHOP_V6_OUTPUT;
const kit:Kit=JSON.parse(readFileSync(resolve(output ?? `${root}/public/workshop/crucio`,'kit.json'),'utf8'));
// CPU PNG decoding for GLTFLoader in Node. The returned pixels are inspected
// below; this is not a browser ImageBitmap or a GPU rendering test.
Object.assign(globalThis,{self:globalThis,createImageBitmap:async(blob:Blob)=>{
  const {data,info}=await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return {width:info.width,height:info.height,data,close(){}};
}});
async function model() {
  const bytes=readFileSync(output ? resolve(output,'crucio-v6.glb') : resolve(root,'public'+kit.asset));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  scene.updateMatrixWorld(true); return scene;
}
function detail(group:string,label:string) { return kit.details!.find(d=>d.group===group&&d.label===label)!; }

test('v7 current assembly, detail slots and rigid symmetric geometry remain valid',async()=>{
  validateKit(kit); assert.equal(kit.assetVersion,7); assert.equal(kit.parts.length,22);
  assert.deepEqual(kit.supportedPoses,['tank','siege']); assert.deepEqual(kit.clips,[]);
  let p=fresh(kit); for(const part of kit.parts) p=mount(p,kit,part.id);
  assert.ok(complete(p,kit));
  const scene=await model();
  scene.traverse(node=>{
    assert.ok(node.scale.distanceTo(new Vector3(1,1,1))<1e-6,node.name);
    if((node as Mesh).isMesh) for(const v of (node as Mesh).geometry.attributes.position.array) assert.ok(Number.isFinite(v));
  });
  for(const part of kit.parts) {
    assert.ok(scene.getObjectByName(part.node));
    if(!part.symmetry) continue;
    const a=new Box3().setFromObject(scene.getObjectByName(part.node)!);
    const b=new Box3().setFromObject(scene.getObjectByName(part.symmetry)!);
    assert.ok(Math.abs(a.min.x+b.max.x)<1e-5 && Math.abs(a.max.x+b.min.x)<1e-5,part.id);
    assert.ok(a.getSize(new Vector3()).distanceTo(b.getSize(new Vector3()))<1e-5,part.id);
  }
  for(const d of kit.details!) assert.ok(scene.getObjectByName(d.node)?.parent?.name===d.group,d.id);
});

test('v6 roof keeps a narrow central seam across its full height',async()=>{
  const scene=await model();
  for(const group of ['D04','D05']) {
    const body=scene.getObjectByName(detail(group,'split shock-cannon main shroud half').node)!;
    const sign=group==='D04'?-1:1;
    // At 6mm from the center, the roof must be present, not tapered away.
    for(const z of [1.4,1.8,2.2,2.45]) {
      const ray=new Raycaster(new Vector3(sign*.006,3,z),new Vector3(0,-1,0));
      const hits=ray.intersectObject(body,true);
      assert.ok(hits.length>0,`${group}: open roof at ${z}`);
      assert.ok(Math.abs(hits[0].point.y-2.26)<.006,`${group}: continuous roof`);
    }
    const bounds=new Box3().setFromObject(body);
    assert.ok(Math.abs((sign<0?bounds.max.x:bounds.min.x)-sign*.004)<1e-5);
  }
});

test('v6 mantlet has a crowned roof and separate large panels with real seams',async()=>{
  const scene=await model();
  const labels=['mantlet forward crown panel','mantlet center crown panel','mantlet aft crown panel'];
  const panels=labels.map(label=>scene.getObjectByName(detail('D03',label).node)!);
  const center=new Raycaster(new Vector3(0,3,.76),new Vector3(0,-1,0)).intersectObject(panels[1],true)[0];
  const edge=new Raycaster(new Vector3(.48,3,.76),new Vector3(0,-1,0)).intersectObject(panels[1],true)[0];
  assert.ok(center && edge); assert.ok(center.point.y-edge.point.y>.045,'roof rises toward its center');
  const boxes=panels.map(p=>new Box3().setFromObject(p));
  for(let i=0;i<2;i++) assert.ok(Math.abs(boxes[i].min.z-boxes[i+1].max.z-.006)<1e-5,'large panel seam');
  assert.equal(kit.details!.filter(d=>d.label==='mantlet curved side skirt').length,2);
});

test('v6 split channels own their nested rails, outer cheeks and interlocking breech bridge without any separate central cannon',async()=>{
  const scene=await model();
  assert.ok(!kit.details!.some(d=>/concealed shock plasma breech trough/.test(d.label)));
  for(const group of ['D04','D05']) {
    const rail=scene.getObjectByName(detail(group,'nested telescopic shock jaw rail').node)!;
    assert.equal(rail.userData.mechanismRole,'nested-extension');
    const body=scene.getObjectByName(detail(group,'split shock-cannon main shroud half').node)!;
    assert.equal(body.userData.mechanismRole,'split-channel');
    const rb=new Box3().setFromObject(rail),bb=new Box3().setFromObject(body);
    assert.ok(bb.containsBox(rb),`${group} rail must be stored inside this half`);
    // The rail fits the C-channel's internal ceiling/floor with an air gap.
    assert.ok(rb.min.y>1.99 && rb.max.y<2.21);
    const coupling=scene.getObjectByName(detail(group,'nested nose coupling').node)!;
    const cb=new Box3().setFromObject(coupling);
    assert.equal(coupling.userData.mechanismRole,'nested-extension');
    assert.ok(cb.intersectsBox(rb),`${group} nose coupling joins the rail`);
    for(const label of ['split central hexagonal nose cap','unified central nose half face']) {
      const nb=new Box3().setFromObject(scene.getObjectByName(detail(group,label).node)!);
      assert.ok(cb.intersectsBox(nb),`${group} floating ${label}`);
    }
    for(const pad of kit.details!.filter(d=>d.group===group&&d.label==='internal split jaw guide pad')) {
      const pb=new Box3().setFromObject(scene.getObjectByName(pad.node)!);
      assert.ok(pb.intersect(rb).isEmpty(),`${group} rail/guide interference`);
    }
    for(const label of ['split central hexagonal nose cap','unified central nose half face','nested outer shock jaw armor cheek'])
      assert.equal(scene.getObjectByName(detail(group,label).node)!.userData.mechanismRole,'nested-extension');
    const breech=scene.getObjectByName(detail(group,'split jaw inboard breech bridge').node)!;
    const crossbar=scene.getObjectByName(detail(group,'split jaw lower crossbar grille').node)!;
    assert.equal(breech.userData.mechanismRole,'breech-bridge');
    assert.equal(crossbar.userData.mechanismRole,'crossbar-bridge');
    assert.ok(bb.containsBox(new Box3().setFromObject(breech)),`${group} breech bridge stowed cleanly inside shroud in Tank Mode`);
    assert.ok(bb.containsBox(new Box3().setFromObject(crossbar)),`${group} crossbar grille stowed cleanly inside shroud in Tank Mode`);
  }
});

test('v5 and v6 saves migrate to v7 without losing assembly, paint, history or reshaped-panel surface anchors',async()=>{
  const scene=await model();
  let p=fresh(kit); for(const part of kit.parts) p=mount(p,kit,part.id);
  const d02Shoulder=detail('D02','turret forward shoulder block');
  const shoulderNode=scene.getObjectByName(d02Shoulder.node)!;
  const shoulderMesh=shoulderNode.children.find(c=>c instanceof Mesh) as Mesh;
  shoulderMesh.geometry.computeBoundingBox();
  const sb=shoulderMesh.geometry.boundingBox!,sc=sb.getCenter(new Vector3());
  const anchor={detail:d02Shoulder.id,mesh:shoulderMesh.name,point:[sc.x,sb.max.y+.035,sc.z],normal:[0,1,0]};
  const stroke=encodeStroke({
    id:'migrated-stroke',mode:'normal',color:'#cc4433',opacity:.9,radius:.12,brush:'round',
    points:[anchor],
  });
  p=commit(p,{
    ...snapshot(p),
    colors:{'D04:armor':'#123456'},
    customization:{
      ...p.customization,
      detailColors:{[`normal:${d02Shoulder.id}:${d02Shoulder.slots[0]}`]:'#234567','normal:E01_999:armor':'#999999'},
      strokes:[stroke],
      decals:[{
        id:'migrated-surface-decal',mode:'normal',target:'surface',kind:'number',text:'54',color:'#ffffff',
        x:0,y:0,size:.6,rotation:0,surfaceSize:.24,anchor,
      }],
    },
  });
  const migratedV5=parseProject({...p,assetVersion:5,pose:'siege'},kit);
  assert.equal(migratedV5.assetVersion,7); assert.equal(migratedV5.pose,'siege');
  assert.deepEqual(migratedV5.assembled,p.assembled); assert.deepEqual(migratedV5.colors,p.colors);
  assert.equal(migratedV5.customization.detailColors[`normal:${d02Shoulder.id}:${d02Shoulder.slots[0]}`],'#234567');
  assert.equal(migratedV5.customization.detailColors['normal:E01_999:armor'],undefined,'retired detail keys safely skipped during cross-asset migration');
  assert.equal(migratedV5.customization.strokes.length,1);
  assert.equal(migratedV5.customization.decals.length,1);
  assert.equal(migratedV5.checkpoint.past.length,p.checkpoint.past.length);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(migratedV5)),kit),migratedV5);

  const migratedV6=parseProject({...p,assetVersion:6,pose:'tank'},kit);
  assert.equal(migratedV6.assetVersion,7);
  const projected=projectSurface(scene,anchor,.24);
  assert.ok(projected && projected.geometry.attributes.position.count>=3,'reshaped panel reprojects saved SurfaceAnchor');
  projected?.geometry.dispose();
});

test('current siege rig preserves grounded 6-point stance, filled split cannon center, reference ratios and reversible sampled motion',async()=>{
  const scene=await model(), rig=kit.kinematics!;
  assert.ok(canAnimateKit(kit)); assert.equal(rig.profile,'split-v6');
  const nodes=new Map<string,import('three').Object3D>(); scene.traverse(n=>nodes.set(n.name,n));
  const world=(name:string)=>nodes.get(name)!.getWorldPosition(new Vector3());
  const tracked=Object.keys(rig.tracks!);
  const chassisY=nodes.get('A01')!.position.y, hatchY=nodes.get('F02')!.position.y;

  applyKitPose(scene,kit,'tank',false,false,0); scene.updateMatrixWorld(true);
  const tankSize=new Box3().setFromObject(scene).getSize(new Vector3());

  const sample=(u:number)=>{
    applyKitPose(scene,kit,'tank',false,false,u); scene.updateMatrixWorld(true);
    const raised=nodes.get('A01')!.position.y-chassisY;
    if(u<=.57) assert.ok(Math.abs(raised)<1e-6,'hull must wait for foot contact');
    if(u>=.76) assert.ok(Math.abs(raised-.36)<1e-6,'hull must visibly rise on the legs');
    assert.ok(Math.abs(nodes.get('F02')!.position.y-hatchY-raised)<1e-6,'hatch follows lifted turret');
    for(const name of tracked) assert.ok(nodes.get(name)!.scale.distanceTo(new Vector3(1,1,1))<1e-8,name);
    for(const c of rig.actuators) {
      const length=world(c.start).distanceTo(world(c.end));
      assert.ok(length>=c.barrelLength-1e-6 && length<=c.barrelLength+c.rodLength+1e-6,`${c.start}@${u}: ${length}`);
      assert.ok(world(c.barrel).distanceTo(world(c.start))<1e-6);
      assert.ok(world(c.rod).distanceTo(world(c.end))<1e-6);
    }
    for(const c of rig.telescopes??[]) {
      const a=world(c.start),b=world(c.end),axis=b.clone().sub(a).normalize(),distance=a.distanceTo(b);
      assert.ok(distance>=c.length && distance<=c.length+c.stages.length*(c.length-c.overlap),`${c.start}: telescope stroke ${distance}`);
      assert.ok(world(c.barrel).distanceTo(a)<1e-6);
      let preceding=c.length;
      for(const name of c.stages) {
        const reach=world(name).sub(a).dot(axis);
        assert.ok(c.length-(reach-preceding)>=c.overlap-1e-6,`${name}: stage overlap`);
        preceding=reach;
      }
      assert.ok(world(c.stages.at(-1)!).distanceTo(b)<1e-6);
      if(u===0) assert.ok(distance<.50,'transport telescope must collapse inside its bay');
    }
    for(const c of rig.chains) {
      const joints=c.nodes.map(world).concat(world(c.end));
      assert.ok(joints[0].distanceTo(world(c.start))<1e-6);
      c.lengths.forEach((length,i)=>assert.ok(Math.abs(joints[i].distanceTo(joints[i+1])-length)<1e-5,`${c.start}@${u}`));
    }
    for(let i=1;i<=4;i++) {
      if(u>=.76) {
        const forward=new Vector3(0,0,1).applyQuaternion(nodes.get(`B0${i}`)!.quaternion);
        assert.ok(i<=2 ? forward.y<-.20 : forward.y>.20,`front/rear pitch must oppose in Siege stance: B0${i}@${u}: ${forward.y}`);
      }
      const bounds=new Box3();
      kit.details!.filter(d=>d.group===`B0${i}`&&d.label.startsWith('tread shoe ')).forEach(d=>bounds.union(new Box3().setFromObject(nodes.get(d.node)!)));
      assert.ok(bounds.min.y>=.001 && bounds.min.y<.020,`corner ${i}@${u} must remain grounded in 6-point stance: ${bounds.min.y}`);
    }
    for(const gid of ['E01','E02']) for(const d of kit.details!.filter(d=>d.group===gid&&/stowed ground/.test(d.label))) {
      const bounds=new Box3().setFromObject(nodes.get(d.node)!);
      assert.ok(bounds.min.y>=-.001,`${d.node}@${u}: underground ${bounds.min.y}`);
      if(u>=.57) assert.ok(Math.abs(bounds.min.y-.008)<1e-5,`${d.node}: ground lock throughout hull lift and descent`);
      if(u>=.57 && d.label.includes('fork toe')) assert.ok(new Vector3(0,1,0).applyQuaternion(nodes.get(d.node)!.quaternion).y>.999,'fork toes must stay flat until wheels land');
    }
    return tracked.map(name=>nodes.get(name)!.matrixWorld.elements.slice());
  };
  const forward=Array.from({length:201},(_,i)=>sample(i/200));
  for(let i=200;i>=0;i--) assert.deepEqual(sample(i/200),forward[i]);
  applyKitPose(scene,kit,'siege'); scene.updateMatrixWorld(true);
  assert.deepEqual(tracked.map(name=>nodes.get(name)!.matrixWorld.elements.slice()),forward[200]);

  const siegeSize=new Box3().setFromObject(scene).getSize(new Vector3());
  const widthRatio=siegeSize.x/tankSize.x, lengthRatio=siegeSize.z/tankSize.z, heightRatio=siegeSize.y/tankSize.y;
  assert.ok(widthRatio>=1.43 && widthRatio<=1.54,`W_siege/W_tank=${widthRatio.toFixed(4)} (ref 1.485)`);
  assert.ok(lengthRatio>=1.04 && lengthRatio<=1.13,`L_siege/L_tank=${lengthRatio.toFixed(4)} (ref 1.079)`);
  assert.ok(heightRatio>=1.45 && heightRatio<=1.60,`H_siege/H_tank=${heightRatio.toFixed(4)} (ref 1.531)`);

  const cannonRoots=[nodes.get('D03')!,nodes.get('D04')!,nodes.get('D05')!];
  for(const [x,z] of [[-.08,1.5],[.08,1.5],[-.12,2.0],[.12,2.0],[-.08,2.45],[.08,2.45]] as const) {
    const hits=new Raycaster(new Vector3(x,4.5,z),new Vector3(0,-1,0)).intersectObjects(cannonRoots,true);
    assert.ok(hits.length>0,`P0 empty center hole detected in Siege cannon at x=${x}, z=${z}`);
  }

  for(const gid of ['E01','E02']) {
    const s=gid==='E01'?-1:1;
    const center=nodes.get(detail(gid,'outrigger center door frame').node)!;
    const doorX=center.getWorldPosition(new Vector3()).x;
    assert.ok(Math.abs(doorX)>1.55 && Math.sign(doorX)===s,'center outrigger door forms upper thigh armor hood');
    for(const end of ['front','rear']) {
      const panel=nodes.get(detail(gid,`middle ${end} C-bolster frame`).node)!;
      const box=new Box3().setFromObject(panel);
      const outerX=s<0 ? Math.abs(box.min.x) : box.max.x;
      assert.ok(outerX>1.45 && outerX<2.05,`C-bolster frames Siege bay beneath winglet: ${outerX}`);
      assert.ok(box.max.y>1.45,'C-bolster meets upper hull skirt without hanging loose');
    }
    for(const name of ['stowed ground shoe center','stowed ground claw fork toe']) {
      const nodesForPart=kit.details!.filter(d=>d.group===gid&&d.label===name).map(d=>nodes.get(d.node)!);
      for(const n of nodesForPart) assert.ok(new Box3().setFromObject(n).getSize(new Vector3()).y>.15,'ground plates need substantial armor thickness');
    }
  }
  const batch=batchStaticParts(kit.parts.map(p=>nodes.get(p.node)!));
  for(const u of [.15,.35,.55,.75,1,0]) {
    sample(u); batch.update();
    for(const item of batch.batches) for(let i=0;i<item.sources.length;i++) {
      const actual=new Matrix4(); item.mesh.getMatrixAt(i,actual);
      actual.premultiply(item.group.matrixWorld);
      assert.ok(actual.elements.every((v,j)=>Math.abs(v-item.sources[i].matrixWorld.elements[j])<1e-5));
    }
  }
  const clock=new MechanismPlayback(); clock.start(1,kit.mechanism!.duration,1);
  while(clock.active) clock.tick(.1);
  assert.equal(clock.progress,1); clock.start(0,kit.mechanism!.duration,.25);
  clock.seek(.53); assert.ok(clock.paused); sample(clock.progress);
  clock.paused=false; while(clock.active) clock.tick(.1); assert.equal(clock.progress,0);
});

test('v6 red fender decks sit on their canopy instead of disappearing inside it',async()=>{
  const scene=await model();
  for(const [group,x,depths] of [['C01',-.98,[2.15,1.95,1.6]],['C02',.98,[2.15,1.95,1.6]],['C03',-.92,[-1.7,-2.05,-2.3]],['C04',.92,[-1.7,-2.05,-2.3]]] as const) {
    // Compare the paint skin against its backing, excluding intentional
    // steel vent teeth that sit on top of the red panel.
    const surfaces=kit.details!.filter(d=>d.group===group && /canopy|red armor deck/.test(d.label)).map(d=>scene.getObjectByName(d.node)!);
    for(const z of depths) {
      const hits=new Raycaster(new Vector3(x,3,z),new Vector3(0,-1,0)).intersectObjects(surfaces,true);
      assert.ok(hits.length,`${group} top surface`);
      assert.equal((hits[0].object as Mesh).material instanceof MeshStandardMaterial && ((hits[0].object as Mesh).material as MeshStandardMaterial).name,'accent',`${group} paint buried at ${z}`);
    }
  }
});

test('v6 PBR maps, grayscale edge wear and paint-compatible shared textures survive GLB export',async()=>{
  const scene=await model();
  const geometries=new Set(); const maps=new Set(); let meshInstances=0;
  scene.traverse(node=>{
    if(!(node instanceof Mesh)) return;
    meshInstances++;
    const geometry=node.geometry;
    if(!geometries.has(geometry)) {
      geometries.add(geometry);
      const uv=geometry.attributes.uv,wear=geometry.attributes.color;
      assert.ok(uv && wear,`${node.name} UV and wear`);
      for(let i=0;i<wear.count;i++) {
        assert.ok(Math.abs(wear.getX(i)-wear.getY(i))<1e-6 && Math.abs(wear.getX(i)-wear.getZ(i))<1e-6,'wear must not inject a hue');
        assert.ok(wear.getX(i)>=.5 && wear.getX(i)<=1,'bounded wear');
      }
      for(const value of uv.array) assert.ok(Number.isFinite(value));
    }
    const material=node.material as MeshStandardMaterial;
    assert.ok(material.vertexColors);
    if(['light','indicator'].includes(material.name)) return;
    assert.ok(material.map && material.roughnessMap && material.normalMap,material.name);
    if(material.name==='accent') assert.ok(material.color.r>material.color.g*4,'export preserves red paint factor');
    assert.equal(material.map.colorSpace,SRGBColorSpace);
    assert.equal(material.normalMap.colorSpace,'');
    assert.ok(Math.abs(material.normalScale.x-(material.name==='upholstery'?.12:.3))<1e-6);
    maps.add(material.map);
    const tinted=material.clone(); tinted.color.set('#315d88');
    assert.equal(tinted.map,material.map); assert.equal(tinted.normalMap,material.normalMap);
    assert.ok(tinted.vertexColors); tinted.dispose();
  });
  assert.ok(meshInstances>geometries.size*3,'repeated physical parts still share geometry');
  assert.equal(maps.size,1,'one neutral albedo map supports every paint slot');
  const map=[...maps][0] as MeshStandardMaterial['map'];
  const bitmap=map!.image as {data:Uint8Array;width:number;height:number};
  const pixels=bitmap.data;
  assert.equal(bitmap.width,768); assert.equal(bitmap.height,512);
  let minimum=255,maximum=0;
  for(let i=0;i<pixels.length;i+=4) {
    assert.equal(pixels[i],pixels[i+1]); assert.equal(pixels[i],pixels[i+2]);
    minimum=Math.min(minimum,pixels[i]); maximum=Math.max(maximum,pixels[i]);
  }
  assert.ok(maximum-minimum>30,'albedo must contain real surface variation');
  const familyTiles=new Set<string>();
  for(const detail of kit.details!) {
    const root=scene.getObjectByName(detail.node);
    root?.traverse(child=>{
      if(!(child instanceof Mesh))return;
      const uv=child.geometry.attributes.uv;
      if(!uv?.count)return;
      const x=uv.getX(0),y=uv.getY(0);
      familyTiles.add(`${Math.floor(x*3)}:${Math.floor(y*2)}`);
    });
  }
  assert.equal(familyTiles.size,6,'all authored surface families have mapped geometry');
  for(const [label, slot, expectedColumn] of [
    ['paired road wheel rim','steel',1], ['tread shoe ','armor',2],
    ['paired road wheel rubber tire','dark',0], ['damper chrome piston','steel',1],
  ] as const) {
    const detail=kit.details!.find(d=>d.label.startsWith(label));
    assert.ok(detail,`${label} exists`);
    const root=scene.getObjectByName(detail.node)!;
    let column=-1;
    root.traverse(child=>{if(child instanceof Mesh && (child.material as MeshStandardMaterial).name===slot && column<0)column=Math.floor(child.geometry.attributes.uv.getX(0)*3);});
    assert.equal(column,expectedColumn,`${label} uses its physical finish`);
  }
  const batching=batchStaticParts(kit.parts.map(p=>scene.getObjectByName(p.node)!));
  assert.ok(batching.batches.length>0);
  for(const {mesh} of batching.batches) {
    const material=mesh.material as MeshStandardMaterial;
    assert.ok(material.vertexColors);
    if(!['light','indicator'].includes(material.name)) assert.ok(material.map && material.normalMap && material.roughnessMap);
  }
});

test('schema v1 migrates to normal and expert work survives mode changes, undo and JSON',()=>{
  const p=fresh(kit);
  const oldSnapshot={assembled:[],colors:{'D04:armor':'#123456'},pose:'tank'};
  const legacy={schemaVersion:1,kitId:kit.kitId,assetVersion:5,...oldSnapshot,checkpoint:{past:[oldSnapshot],future:[]}};
  const migrated=parseProject(legacy,kit);
  assert.equal(migrated.schemaVersion,4); assert.equal(migrated.mode,'normal');
  assert.deepEqual(migrated.colors,oldSnapshot.colors); assert.deepEqual(migrated.expertColors,{});
  assert.equal(migrated.checkpoint.past[0].mode,'normal');
  const expert=commit(migrated,{...snapshot(migrated),mode:'expert',expertColors:{'D04:armor':'#abcdef'},finishes:{'expert:D04:armor':{...PAINTED_FINISH,metalness:.6}}});
  const normal=commit(expert,{...snapshot(expert),mode:'normal'});
  assert.deepEqual(normal.colors,oldSnapshot.colors); assert.equal(normal.expertColors['D04:armor'],'#abcdef');
  assert.deepEqual(snapshot(travel(normal,'undo')),snapshot(expert));
  assert.deepEqual(travel(travel(normal,'undo'),'redo'),normal);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(normal)),kit),normal);
  const invalid=[{...normal,mode:'other'},{...normal,expertColors:{'D04:armor':'invalid'}},{...normal,finishes:{'expert:D04:armor':{...PLASTIC_FINISH,roughness:Infinity}}},{...normal,finishes:{'expert:missing:armor':PLASTIC_FINISH}}];
  for(const value of invalid) assert.throws(()=>parseProject(value,kit));
  assert.equal(p.mode,'normal');
});

test('normal factory finish and expert bare plastic stay reversible on actual batched materials',async()=>{
  const scene=await model(), normal=fresh(kit), expert={...fresh(kit),mode:'expert' as const};
  const batch=batchStaticParts(kit.parts.map(p=>scene.getObjectByName(p.node)!));
  const all:Mesh[]=[]; scene.traverse(node=>{if(node instanceof Mesh)all.push(node);});
  assert.ok(batch.batches.length>0);
  for(const mesh of all) {
    const source=mesh.material as MeshStandardMaterial,target=source.clone();
    const color=source.color.clone();
    const visible=applySurface(target,source,expert,'D04',source.name);
    assert.equal(visible,!['marking','warning'].includes(source.name));
    assert.equal(target.map,null); assert.equal(target.normalMap,null); assert.equal(target.roughnessMap,null);
    assert.equal(target.vertexColors,false); assert.equal(target.metalness,0); assert.equal(target.roughness,.42);
    assert.equal(target.emissive.getHex(),0); assert.equal(target.color.getHexString(),'b6b5af');
    assert.equal(applySurface(target,source,normal,'D04',source.name),true);
    assert.equal(target.map,source.map); assert.equal(target.vertexColors,source.vertexColors);
    assert.ok(target.color.equals(color)); assert.ok(source.color.equals(color));
    target.dispose();
  }
  const source=all.map(o=>o.material as MeshStandardMaterial).find(m=>m.name==='armor')!,target=source.clone();
  const finished={...expert,expertColors:{'D04:armor':'#315d88'},finishes:{'expert:D04:armor':{...PAINTED_FINISH,roughness:.27,metalness:.8,normal:.6}}};
  applySurface(target,source,finished,'D04','armor');
  assert.equal(target.color.getHexString(),'315d88'); assert.equal(target.normalScale.x,.6);
  assert.equal(target.map,source.map); assert.equal(target.roughness,.27); assert.equal(target.metalness,.8);
  target.dispose();
});

test('three paint modes migrate old work, retain detail/decal history and reject malformed imports',()=>{
  const old={...fresh(kit),schemaVersion:2,mode:'expert',expertColors:{'D04:armor':'#abcdef'}};
  const migrated=parseProject(old,kit);assert.equal(migrated.schemaVersion,4);assert.equal(migrated.expertColors['D04:armor'],'#abcdef');
  assert.deepEqual(migrated.customization.hardColors,{});
  const d=kit.details!.find(d=>d.group==='D04'&&d.slots.includes('armor'))!;
  let p=commit(migrated,{...snapshot(migrated),mode:'hard'});
  p=commit(p,paintSelection(p,kit,'D04',d.id,'part',false,'armor','#789abc'));
  p=commit(p,{...snapshot(p),mode:'expert'});
  p=commit(p,paintSelection(p,kit,'D04',d.id,'detail',false,'armor','#123456',PAINTED_FINISH));
  const decal:Decal={id:'test-number',mode:'expert',target:'hatch',kind:'number',text:'07',color:'#ffffff',x:0,y:0,size:.8,rotation:15};
  p=commit(p,{...snapshot(p),customization:{...p.customization,decals:[decal],savedThemes:[{id:'user-test',name:'My paint',colors:{'D04:armor':'#abcdef'}}]}});
  assert.equal(p.customization.hardColors['D04:armor'],'#789abc');assert.equal(p.customization.detailColors[`expert:${d.id}:armor`],'#123456');
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p)),kit),p);
  assert.equal(travel(p,'undo').customization.decals.length,0);assert.deepEqual(travel(travel(p,'undo'),'redo'),p);
  const copy=snapshot(p);copy.customization.decals[0].text='99';assert.equal(p.customization.decals[0].text,'07');
  const invalid=[{...p.customization,detailColors:{'expert:missing:armor':'#123456'}},{...p.customization,hardColors:{'D04:armor':'bad'}},{...p.customization,decals:[{...decal,target:'anything'}]},{...p.customization,decals:[{...decal,x:NaN}]},{...p.customization,decals:[{...decal,kind:'unknown'}]},{...p.customization,decals:[{...decal,text:'<script>'}]},{...p.customization,decals:[decal,decal]},{...p.customization,decals:Array.from({length:49},(_,i)=>({...decal,id:String(i)}))},{...p.customization,savedThemes:[{id:'user-x',name:'X',colors:{'missing:armor':'#123456'}}]}];
  for(const customization of invalid)assert.throws(()=>parseProject({...p,customization},kit));
});

test('expanded markings and optional accessories save, validate and follow their host',async()=>{
  const decals=DECAL_KINDS.map((kind,i):Decal=>({id:`mark-${i}`,mode:'normal',target:'hatch',kind,text:'54',color:'#ffffff',x:0,y:0,size:.5,rotation:0}));
  const base=fresh(kit);
  const p=commit(base,{...snapshot(base),customization:{...base.customization,decals,attachments:ATTACHMENTS.map(a=>a.id)}});
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p)),kit),p);
  assert.deepEqual(travel(p,'undo').customization.attachments,[]);
  const old=JSON.parse(JSON.stringify(p));delete old.customization.attachments;
  assert.deepEqual(parseProject(old,kit).customization.attachments,[]);
  delete old.customization.attachmentPositions;
  assert.deepEqual(parseProject(old,kit).customization.attachmentPositions,{});
  assert.throws(()=>parseProject({...p,customization:{...p.customization,attachments:['unknown']}},kit));
  const modelRoot=await model(),layer=createAttachmentLayer(modelRoot);
  for(const spec of ATTACHMENTS)assert.ok(modelRoot.getObjectByName(`attachment_${spec.id}`)?.children.length,`${spec.id} has modeled geometry`);
  const roof=kit.details!.find(d=>d.group==='F02'&&d.slots.length)!;
  let roofMesh:Mesh|undefined;
  modelRoot.getObjectByName(roof.node)!.traverse(node=>{if(node instanceof Mesh&&!roofMesh)roofMesh=node;});
  assert.ok(roofMesh);
  const normal={...fresh(kit),assembly:{...base.assembly,installed:[roof.id]}};
  const free:Decal={...decals[5],id:'normal-free',target:'surface',anchor:{detail:roof.id,mesh:roofMesh.name,point:[0,0,0],normal:[0,0,1]},surfaceSize:.3};
  const placed=applySurfaceAction(normal,kit,{type:'decal',decal:free});
  assert.equal(placed.customization.decals[0].kind,'wings','normal mode accepts a free surface marking');
  const placement={anchor:free.anchor!,rotation:35,size:.8};
  const positioned=applySurfaceAction(normal,kit,{type:'attachment',id:'searchlight',placement});
  assert.deepEqual(positioned.customization.attachmentPositions.searchlight,placement);
  const stored=commit(p,{...snapshot(p),customization:{...p.customization,attachmentPositions:{searchlight:placement}}});
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(stored)),kit).customization.attachmentPositions.searchlight,placement);
  assert.throws(()=>parseProject({...stored,customization:{...stored.customization,attachmentPositions:{searchlight:{...placement,size:3}}}},kit));
  const searchlight=modelRoot.getObjectByName('attachment_searchlight')!;
  layer.sync(p);assert.equal(searchlight.visible,false,'unassembled host cannot show accessory');
  layer.sync({...p,assembled:['A01','D01','D02','F02']});assert.equal(searchlight.visible,true);
  modelRoot.updateMatrixWorld(true);
  const before=searchlight.getWorldPosition(new Vector3()).x;
  modelRoot.getObjectByName('D02')!.position.x+=.3;modelRoot.updateMatrixWorld(true);
  assert.ok(Math.abs(searchlight.getWorldPosition(new Vector3()).x-before-.3)<1e-5,'accessory follows moving turret');
  layer.sync(positioned);assert.equal(searchlight.parent?.name,roof.node,'free placement follows the exact assembled detail');
  assert.equal(searchlight.visible,true);assert.ok(Math.abs(searchlight.scale.x-.8)<1e-6);
  const moved=searchlight.getWorldPosition(new Vector3()).x;
  modelRoot.getObjectByName(roof.node)!.position.x+=.2;modelRoot.updateMatrixWorld(true);
  assert.ok(Math.abs(searchlight.getWorldPosition(new Vector3()).x-moved-.2)<1e-5);
  layer.dispose();assert.equal(modelRoot.getObjectByName('attachment_searchlight'),undefined);
});

test('detail paint and finishes override module presets with symmetric and isolated reset',async()=>{
  const scene=await model();const d=kit.details!.find(d=>d.group==='D04'&&d.slots.includes('armor'))!;
  let p={...fresh(kit),mode:'expert' as const};
  p=commit(p,applyPreset(p,kit,'raiders')) as typeof p;
  p=commit(p,paintSelection(p,kit,'D04',d.id,'detail',true,'armor','#ddcc44',{...PLASTIC_FINISH,roughness:.15})) as typeof p;
  const targets=paintTargets(kit,'D04',d.id,'detail',true);assert.equal(targets.length,2);assert.ok('group' in targets[1]);assert.equal(targets[1].group,'D05');
  const shoulder=kit.details!.find(d=>d.group==='D02'&&d.label==='turret front shoulder')??kit.details!.find(d=>d.group==='D02'&&d.label==='turret bustle side red panel')!;
  assert.equal(paintTargets(kit,'D02',shoulder.id,'detail',true).length,2,'turret sides share one assembly group but still mirror paint');
  p=commit(p,applyPreset(p,kit,'snow')) as typeof p;
  for(const t of targets) {
    assert.ok('group' in t);
    const node=scene.getObjectByName(t.node)!;let mesh:Mesh|undefined;node.traverse(o=>{if(o instanceof Mesh&&(o.material as MeshStandardMaterial).name==='armor')mesh=o;});
    const source=mesh!.material as MeshStandardMaterial,target=source.clone();applySurface(target,source,p,t.group,'armor',t.id);
    assert.equal(target.color.getHexString(),'ddcc44');assert.equal(target.roughness,.15);assert.equal(target.map,null);target.dispose();
  }
  const reset=commit(p,paintSelection(p,kit,'D04',d.id,'detail',false,'armor',undefined,undefined,true));
  assert.equal(reset.customization.detailColors[`expert:${d.id}:armor`],undefined);
  assert.ok(reset.customization.detailColors[`expert:${targets[1].id}:armor`]);
  const moduleReset=paintSelection(p,kit,'D04',d.id,'part',false,'armor',undefined,undefined,true);
  assert.equal(moduleReset.customization.detailColors[`expert:${d.id}:armor`],undefined);assert.ok(moduleReset.customization.detailColors[`expert:${targets[1].id}:armor`]);
  assert.equal(modeColors(reset)['D04:armor'],'#d3dce0');
  const hard={...fresh(kit),mode:'hard' as const};const mesh=scene.getObjectByName(d.node)!.children[0] as Mesh,source=mesh.material as MeshStandardMaterial,target=source.clone();
  applySurface(target,source,hard,'D04',source.name,d.id);assert.equal(target.color.getHexString(),'9b9fa2');assert.ok(target.map);assert.equal(target.roughness,.72);target.dispose();
});

test('instance picking resolves detail ownership and edited sources leave and rejoin their batch',async()=>{
  const scene=await model(),batch=batchStaticParts(kit.parts.map(p=>scene.getObjectByName(p.node)!));
  const b=batch.batches.find(b=>b.sources.length>=3)!,source=b.sources[0];
  const direct=pickPart({object:source},kit),instanced=pickPart({object:b.mesh,instanceId:0},kit,batch.batches);
  assert.deepEqual(instanced,direct);assert.ok(direct?.detail);
  const before=source.matrixWorld.clone();batch.update(new Set([source]));assert.equal(source.visible,true);
  const matrix=new Matrix4();b.mesh.getMatrixAt(0,matrix);assert.equal(matrix.determinant(),0);assert.ok(source.matrixWorld.equals(before));
  batch.update();assert.equal(source.visible,false);b.mesh.getMatrixAt(0,matrix);assert.notEqual(matrix.determinant(),0);
  batch.update(new Set(),new Set([source]));assert.equal(source.visible,false);b.mesh.getMatrixAt(0,matrix);assert.equal(matrix.determinant(),0);
});

test('all designated decal surfaces project real geometry and follow siege motion and hatch inspection',async()=>{
  const scene=await model();let count=0;
  for(const t of DECAL_TARGETS) {
    const d:Decal={id:`surface-${t.id}`,mode:'normal',target:t.id,kind:'number',text:'07',color:'#ffffff',x:0,y:0,size:1,rotation:0};
    const projected=projectDecal(scene,kit,d);assert.ok(projected,`${t.id}: projection missing`);
    assert.ok(projected.geometry.attributes.position.count>=3,t.id);
    const normals=projected.geometry.attributes.normal,index=projected.geometry.index!;
    assert.ok(index.count>0);
    for(let i=0;i<index.count;i+=3) {
      const normal=new Vector3();for(let j=0;j<3;j++)normal.add(new Vector3().fromBufferAttribute(normals,index.getX(i+j)));
      assert.ok(normal.normalize().dot(new Vector3().fromArray(t.normal))>0,'decal must not project through the rear armor face');
    }
    for(const v of projected.geometry.attributes.position.array)assert.ok(Number.isFinite(v));
    const parent=decalTarget(scene,kit,t.id)!.node;assert.equal(projected.parent,parent);
    const mesh=new Mesh(projected.geometry);mesh.userData.workshopDecal=true;parent.add(mesh);
    const local=mesh.geometry.attributes.position.array.slice();
    for(const u of [0,.35,.7,1,0]) {
      applyKitPose(scene,kit,'tank',true,false,u);scene.updateMatrixWorld(true);
      assert.ok(mesh.matrixWorld.equals(parent.matrixWorld));assert.deepEqual(mesh.geometry.attributes.position.array,local);
    }
    mesh.removeFromParent();mesh.geometry.dispose();(mesh.material as MeshStandardMaterial).dispose();count++;
  }
  assert.equal(count,7);
});

test('weathering persists independently of paint and modes, migrates older schema 3, and resets by scope',()=>{
  let p=fresh(kit);const detail=kit.details!.find(d=>d.group==='D04'&&d.slots.includes('armor'))!;
  const old=JSON.parse(JSON.stringify(p));old.schemaVersion=3;delete old.assembly;delete old.customization.weathering;assert.deepEqual(parseProject(old,kit).customization.weathering,{});
  p=commit(p,paintSelection(p,kit,'D04',detail.id,'part',true,'armor','#876543',PAINTED_FINISH));
  const colors={...p.colors},finishes=structuredClone(p.finishes);
  const field=WEATHERING_PRESETS.find(p=>p.id==='field')!.value;
  p=commit(p,weatheringSelection(p,kit,'D04',detail.id,'part',true,'armor',field));
  assert.deepEqual(p.colors,colors);assert.deepEqual(p.finishes,finishes);
  assert.deepEqual(p.customization.weathering['normal:D05:armor'],field);
  const expert=commit(p,{...snapshot(p),mode:'expert'});
  const modified=commit(expert,weatheringSelection(expert,kit,'D04',detail.id,'detail',false,'armor',{...CLEAN_WEATHERING,rust:.65}));
  assert.deepEqual(modified.customization.weathering['normal:D04:armor'],field);
  assert.equal(modified.customization.weathering[`expert:${detail.id}:armor`].rust,.65);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(modified)),kit),modified);
  assert.deepEqual(snapshot(travel(modified,'undo')),snapshot(expert));assert.deepEqual(travel(travel(modified,'undo'),'redo'),modified);
  const copy=snapshot(modified);copy.customization.weathering[`expert:${detail.id}:armor`].rust=0;assert.equal(modified.customization.weathering[`expert:${detail.id}:armor`].rust,.65);
  const cleared=weatheringSelection(modified,kit,'D04',detail.id,'part',false,'armor',CLEAN_WEATHERING,true);
  assert.equal(cleared.customization.weathering[`expert:${detail.id}:armor`],undefined);assert.deepEqual(cleared.colors,colors);assert.deepEqual(cleared.finishes,finishes);
  for(const weathering of [{'normal:missing:armor':field},{'unknown:D04:armor':field},{'normal:D04:armor':{...field,dust:NaN}},{'normal:D04:armor':{...field,rust:1.1}},{'normal:D04:armor':{panel:0}}])assert.throws(()=>parseProject({...p,customization:{...p.customization,weathering}},kit));
});

test('actual GLB bevel masks share geometry and leave authored textures and vertex colors intact',async()=>{
  const scene=await model();const geometries=new Set<import('three').BufferGeometry>();let edges=0,faces=0;
  scene.traverse(node=>{if(node instanceof Mesh)geometries.add(node.geometry);});
  for(const geometry of geometries) {
    const colors=geometry.attributes.color?.array.slice(),positions=geometry.attributes.position.array;
    prepareWeatheringGeometry(geometry);const mask=geometry.attributes.workshopEdge;
    assert.equal(mask.count,geometry.attributes.position.count);
    for(const v of mask.array){assert.ok(v>=0&&v<=1);if(v>.9)edges++;if(v<.1)faces++;}
    prepareWeatheringGeometry(geometry);assert.equal(mask,geometry.attributes.workshopEdge);
    assert.equal(positions,geometry.attributes.position.array);if(colors)assert.deepEqual(geometry.attributes.color.array,colors);
  }
  assert.ok(edges>100&&faces>100);
  const batch=batchStaticParts(kit.parts.map(p=>scene.getObjectByName(p.node)!));
  assert.ok(batch.batches.every(b=>b.mesh.geometry===b.sources[0].geometry&&b.mesh.geometry.hasAttribute('workshopEdge')));
});

test('weathering augments standard PBR shaders, updates shared uniforms and clears without touching source materials',async()=>{
  const scene=await model();let mesh:Mesh|undefined;scene.traverse(n=>{if(n instanceof Mesh&&(n.material as MeshStandardMaterial).name==='armor')mesh=n;});
  const source=mesh!.material as MeshStandardMaterial,target=source.clone(),p=fresh(kit);
  const originalHook=target.onBeforeCompile,key=target.customProgramCacheKey(),originalSource=source.onBeforeCompile;
  p.customization.weathering['normal:D04:armor']={panel:.4,wear:.6,dust:.2,rust:.1,soot:.3};
  applySurface(target,source,p,'D04','armor');
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}} as Parameters<typeof target.onBeforeCompile>[0];
  target.onBeforeCompile(shader,{} as never);
  assert.ok(shader.vertexShader.includes('attribute float workshopEdge;'));
  assert.ok(shader.fragmentShader.includes('diffuseColor.rgb=mix'));
  assert.ok(shader.fragmentShader.includes('roughnessFactor=mix')&&shader.fragmentShader.includes('metalnessFactor*=1.0'));
  for(const chunk of ['map_fragment','color_fragment','roughnessmap_fragment','metalnessmap_fragment'])assert.ok(shader.fragmentShader.includes(`#include <${chunk}>`));
  const uniforms=shader.uniforms.workshopAmounts.value;assert.deepEqual(uniforms.toArray(),[.4,.6,.2].map(v=>Math.pow(v,.60)));
  const version=target.version,program=target.customProgramCacheKey();
  p.customization.weathering['normal:D04:armor'].dust=.8;applySurface(target,source,p,'D04','armor');
  assert.equal(shader.uniforms.workshopAmounts.value,uniforms);assert.equal(uniforms.z,Math.pow(.8,.60));assert.equal(target.version,version);assert.equal(target.customProgramCacheKey(),program);
  assert.equal(target.map,source.map);assert.ok(target.color.equals(source.color));assert.equal(source.onBeforeCompile,originalSource);
  p.customization.weathering['normal:D04:armor']={...CLEAN_WEATHERING};applySurface(target,source,p,'D04','armor');
  assert.equal(target.onBeforeCompile,originalHook);assert.equal(target.customProgramCacheKey(),key);
  applyWeathering(target,{...CLEAN_WEATHERING,rust:1});assert.notEqual(target.onBeforeCompile,originalHook);
  applySurface(target,source,p,'D04','light');assert.equal(target.onBeforeCompile,originalHook,'lights are protected');target.dispose();
});

test('weathering preview changes only render state, restores on comparison and expires on target changes',()=>{
  const p=fresh(kit),before=JSON.stringify(p),effects={...CLEAN_WEATHERING,dust:.65,wear:.4};
  const context=weatheringContext(p.mode,'A01','','part','armor',true);
  const preview:WeatheringPreview={context,selected:'A01',detail:'',scope:'all',slot:'all',symmetric:true,effects};
  const rendered=previewWeathering(p,kit,preview,context);
  assert.notEqual(rendered,p);assert.deepEqual(rendered.customization.weathering['normal:C01:accent'],effects,'whole-model preview covers visible red armor rather than just hidden chassis');
  assert.deepEqual(rendered.customization.weathering['normal:D04:steel'],effects);
  assert.equal(JSON.stringify(p),before,'preview must not be autosaved through the live project');
  assert.equal(rendered.checkpoint,p.checkpoint);assert.equal(previewWeathering(p,kit,undefined,context),p,'before/after comparison restores saved rendering');
  assert.equal(previewWeathering(p,kit,preview,weatheringContext('expert','D04','D04_001','detail','steel',true)),p,'stale previews must not bleed across modes or targets');
  const applied=commit(p,weatheringSelection(p,kit,'A01','','all',true,'all',effects));
  assert.deepEqual(applied.customization.weathering,rendered.customization.weathering);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(applied)),kit),applied);assert.deepEqual(snapshot(travel(applied,'undo')),snapshot(p));
});

test('weathering response makes low strengths visible while preserving clean and full endpoints',()=>{
  assert.deepEqual(weatheringResponse(CLEAN_WEATHERING),CLEAN_WEATHERING);
  const full={panel:1,wear:1,dust:1,rust:1,soot:1};assert.deepEqual(weatheringResponse(full),full);
  const low=weatheringResponse({panel:.25,wear:.25,dust:.25,rust:.25,soot:.25});
  for(const strength of Object.values(low))assert.ok(strength>.40&&strength<.50,'25% input must have a perceptible mid-low response');
  let previous=-1;for(let i=0;i<=100;i++){const value=weatheringResponse({...CLEAN_WEATHERING,dust:i/100}).dust;assert.ok(value>previous&&value<=1);previous=value;}
});
