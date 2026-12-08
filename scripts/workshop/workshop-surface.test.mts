import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Mesh,Raycaster,Vector3,Box3,Group,BoxGeometry,MeshStandardMaterial} from 'three';
import sharp from 'sharp';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {fresh,mount,commit,travel,parseProject,type Kit} from '../../lib/workshop/project.ts';
import {surfaceAnchor,projectSurface} from '../../lib/workshop/surface-geometry.ts';
import {paintProjection} from '../../lib/workshop/surface-paint.ts';
import {encodeStroke,decodePatch,validAnchor,paintPointCount,type SurfaceAnchor,type LiveStroke} from '../../lib/workshop/surface-state.ts';
import {applySurfaceAction} from '../../lib/workshop/surface-actions.ts';
import {batchStaticParts} from '../../lib/workshop/batching.ts';
import {applyKitPose} from '../../lib/workshop/poses.ts';
import {projectDecal} from '../../lib/workshop/decals.ts';
import type {Decal} from '../../lib/workshop/customization.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const kit:Kit=JSON.parse(readFileSync(resolve(root,'public/workshop/crucio/kit.json'),'utf8'));
Object.assign(globalThis,{self:globalThis,createImageBitmap:async(blob:Blob)=>{const {data,info}=await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {width:info.width,height:info.height,data,close(){}};}});
const bytes=readFileSync(resolve(root,'public'+kit.asset));
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
scene.updateMatrixWorld(true);
const roof=kit.details!.find(d=>d.group==='D03'&&d.label==='mantlet center crown panel')!;
const hit=new Raycaster(new Vector3(0,3,.76),new Vector3(0,-1,0)).intersectObject(scene.getObjectByName(roof.node)!,true)[0];
const anchor=surfaceAnchor(scene,kit,hit)!;
function completed(mode:'hard'|'expert'='expert') {let p=fresh(kit);for(const part of kit.parts)p=mount(p,kit,part.id);p.mode=mode;p.checkpoint={past:[],future:[]};return p;}
const live=(points:SurfaceAnchor[]=[anchor]):LiveStroke=>({id:'stroke-one',mode:'expert',color:'#bb6633',radius:.06,opacity:.8,brush:'round',points});
const decal=():Decal=>({id:'free-one',mode:'expert',target:'surface',anchor:structuredClone(anchor),surfaceSize:.3,kind:'shield',text:'54',color:'#eeeeee',x:0,y:0,size:1,rotation:0});

test('surface anchors use actual source mesh coordinates and compact points round-trip within 0.13mm',()=>{
  assert.ok(validAnchor(anchor,kit));assert.equal(anchor.detail,roof.id);
  const source=scene.getObjectByName(anchor.mesh)!;
  assert.ok(source.localToWorld(new Vector3().fromArray(anchor.point)).distanceTo(hit.point)<1e-7);
  const stroke=encodeStroke(live([anchor,{...anchor,point:anchor.point.map(v=>v+.00123)}]));
  assert.equal(paintPointCount([stroke]),2);
  const points=decodePatch(stroke.patches[0]);
  points.forEach((a,i)=>{for(let j=0;j<3;j++)assert.ok(Math.abs(a.point[j]-[anchor,{point:anchor.point.map(v=>v+.00123)}][i].point[j])<=1/8192);assert.ok(validAnchor(a,kit));});
  assert.throws(()=>decodePatch({...stroke.patches[0],data:'AAAA'}));
  assert.equal(validAnchor({...anchor,mesh:'unrelated_mesh'},kit),false);
  assert.equal(validAnchor({...anchor,normal:[0,0,0]},kit),false);
});

test('projected paint clips the hit mesh front face, without mutating source geometry or material',()=>{
  const mesh=scene.getObjectByName(anchor.mesh) as Mesh;
  const before=Array.from(mesh.geometry.attributes.position.array),material=mesh.material;
  const projected=projectSurface(scene,anchor,.12)!;assert.ok(projected);assert.equal(projected.parent.name,roof.node);
  assert.ok(projected.geometry.index!.count>0);
  const n=projected.geometry.attributes.normal;
  for(const i of projected.geometry.index!.array)assert.ok(new Vector3().fromBufferAttribute(n,i).y>.5);
  const paint=paintProjection(scene,anchor,.06)!;assert.ok(paint.position.count>0);assert.equal(paint.uv.count,paint.position.count);
  assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),before);assert.equal(mesh.material,material);projected.geometry.dispose();
});

test('thin armor paint never projects onto its rear face',()=>{
  const model=new Group(),parent=new Group();parent.name='detail';model.add(parent);
  const mesh=new Mesh(new BoxGeometry(1,1,.01),new MeshStandardMaterial());mesh.name='detail__armor_0';parent.add(mesh);model.updateMatrixWorld(true);
  const a={detail:'detail',mesh:mesh.name,point:[0,0,.005],normal:[0,0,1]};
  const p=projectSurface(model,a,.3)!;assert.ok(p);
  for(const i of p.geometry.index!.array)assert.ok(p.geometry.attributes.normal.getZ(i)>.9);
  p.geometry.dispose();mesh.geometry.dispose();(mesh.material as MeshStandardMaterial).dispose();
});

test('one completed brush gesture is one undo, isolated per mode and saved through JSON',()=>{
  const initial=completed(),painted=commit(initial,applySurfaceAction(initial,kit,{type:'stroke',stroke:live()}));
  assert.equal(painted.checkpoint.past.length,1);assert.equal(initial.customization.strokes.length,0);
  assert.equal(travel(painted,'undo').customization.strokes.length,0);
  assert.deepEqual(travel(travel(painted,'undo'),'redo').customization.strokes,painted.customization.strokes);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(painted)),kit).customization.strokes,painted.customization.strokes);
  assert.equal(applySurfaceAction({...painted,mode:'normal'},kit,{type:'stroke',stroke:live()} ).customization.strokes.length,1);
  assert.equal(applySurfaceAction({...painted,mode:'hard'},kit,{type:'erase',stroke:'stroke-one'}).customization.strokes.length,1);
  const erased=commit(painted,applySurfaceAction(painted,kit,{type:'erase',stroke:'stroke-one'}));
  assert.equal(erased.customization.strokes.length,0);assert.equal(travel(erased,'undo').customization.strokes.length,1);
  assert.throws(()=>applySurfaceAction({...fresh(kit),mode:'expert'},kit,{type:'stroke',stroke:live()}));
  assert.throws(()=>applySurfaceAction(initial,kit,{type:'stroke',stroke:live(Array(257).fill(anchor))}));
  const legacy=JSON.parse(JSON.stringify(initial));delete legacy.customization.strokes;
  assert.deepEqual(parseProject(legacy,kit).customization.strokes,[]);
  const invalid=JSON.parse(JSON.stringify(painted));invalid.customization.strokes[0].patches[0].data='AAAA';
  assert.throws(()=>parseProject(invalid,kit));
});

test('fill uses the clicked detail and actual material slot; free decals move without duplication',()=>{
  const initial=completed(),slot=roof.slots.find(s=>anchor.mesh.startsWith(`${roof.id}__${s}_`))!;
  const filled=applySurfaceAction(initial,kit,{type:'fill',anchor,color:'#abcdef',symmetric:false});
  assert.deepEqual(filled.customization.detailColors,{[`expert:${roof.id}:${slot}`]:'#abcdef'});
  let p=commit(initial,applySurfaceAction(initial,kit,{type:'decal',decal:decal()}));
  const moved={...decal(),rotation:45,anchor:{...anchor,point:anchor.point.map((v,i)=>v+(i===0?.03:0))}};
  p=commit(p,applySurfaceAction(p,kit,{type:'decal',decal:moved}));
  assert.equal(p.customization.decals.length,1);assert.equal(p.customization.decals[0].rotation,45);
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p)),kit).customization.decals,p.customization.decals);
  const bad=JSON.parse(JSON.stringify(p));bad.customization.decals[0].anchor.normal=[0,0,0];assert.throws(()=>parseProject(bad,kit));
});

test('anchored decals follow the articulated detail during siege deployment',()=>{
  const projected=projectDecal(scene,kit,decal())!;assert.ok(projected);
  const overlay=new Mesh(projected.geometry,new MeshStandardMaterial());projected.parent.add(overlay);scene.updateMatrixWorld(true);
  const before=new Box3().setFromObject(overlay).getCenter(new Vector3());
  applyKitPose(scene,kit,'siege',false,false,1);scene.updateMatrixWorld(true);
  assert.equal(overlay.parent?.name,roof.node);
  const after=new Box3().setFromObject(overlay).getCenter(new Vector3());assert.ok(before.distanceTo(after)>.02);
  overlay.removeFromParent();overlay.geometry.dispose();(overlay.material as MeshStandardMaterial).dispose();
  applyKitPose(scene,kit,'tank',false,false,0);scene.updateMatrixWorld(true);
});

test('ray picking an InstancedMesh resolves the physical source detail for painting',()=>{
  const batching=batchStaticParts(kit.parts.map(p=>scene.getObjectByName(p.node)!));
  const batch=batching.batches.find(b=>b.sources.some(s=>kit.details!.some(d=>s.name.startsWith(`${d.id}__`))));assert.ok(batch);
  const source=batch.sources[0],position=source.geometry.attributes.position,normal=source.geometry.attributes.normal;
  const point=new Vector3().fromBufferAttribute(position,0),n=new Vector3().fromBufferAttribute(normal,0);
  const a=surfaceAnchor(scene,kit,{object:batch.mesh,point:source.localToWorld(point.clone()),face:{a:0,b:1,c:2,normal:n,materialIndex:0},instanceId:0,distance:1},batching.batches)!;
  assert.ok(validAnchor(a,kit));assert.equal(a.mesh,source.name);assert.ok(new Vector3().fromArray(a.point).distanceTo(point)<1e-6);
});
