import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {Group,Box3,Mesh,Matrix4,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {fresh,commit,snapshot,parseProject,travel,complete,mount,type Kit,type Snapshot} from '../../lib/workshop/project.ts';
import {assemblyPlan,stepDone,assemblyReason,prepareStep,prepared,installStep,alignmentReady,initialPlacement,EMPTY_PLACEMENT} from '../../lib/workshop/assembly.ts';
import {applyAssemblyVisibility,createAssemblyPreview} from '../../lib/workshop/assembly-view.ts';
import {batchStaticParts} from '../../lib/workshop/batching.ts';
import {applyKitPose} from '../../lib/workshop/poses.ts';
const kit:Kit=JSON.parse(readFileSync(new URL('../../public/workshop/crucio/kit.json',import.meta.url),'utf8'));
const totalDetails=kit.details!.length;
Object.assign(globalThis,{self:globalThis,createImageBitmap:async(blob:Blob)=>{const {data,info}=await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {data,width:info.width,height:info.height,close(){}};}});
async function model(){const b=readFileSync(new URL('../../public'+kit.asset,import.meta.url));return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;}
function prepare(p:Snapshot,s:ReturnType<typeof assemblyPlan>[number]) {for(let i=0;i<s.gates;i++)p=prepareStep(p,kit,s,'cut',i);return p.mode==='expert'?prepareStep(p,kit,s,'sand'):p;}

test('normal, hard and expert plans partition actual physical parts without expert bundles',()=>{
  assert.ok(totalDetails>=1951);
  const normal=assemblyPlan(kit,'normal'),hard=assemblyPlan(kit,'hard'),expert=assemblyPlan(kit,'expert');
  console.log(`Assembly plans: normal ${normal.length}, hard ${hard.length}, expert ${expert.length}`);
  assert.equal(normal.length,22);assert.ok(hard.length>=50&&hard.length<=85);assert.equal(expert.length,totalDetails);
  for(const plan of [normal,hard,expert]) {
    const all=plan.flatMap(s=>s.details);assert.equal(all.length,totalDetails);assert.equal(new Set(all).size,totalDetails);
    assert.deepEqual(new Set(all),new Set(kit.details!.map(d=>d.id)));
  }
  for(const step of expert){assert.deepEqual(step.details,[step.id]);assert.ok(step.gates>=2&&step.gates<=3);}
});

test('expert mounts only one prepared, sanded and aligned part and reports prerequisite failures',()=>{
  let p={...fresh(kit),mode:'expert' as const};const plan=assemblyPlan(kit,'expert'),step=plan[0];
  assert.equal(installStep(p,kit,step),p);assert.equal(mount(p,kit,step.group),p,'module mount cannot bypass expert assembly');
  assert.equal(installStep(p,kit,assemblyPlan(kit,'hard')[0]),p,'a hard bundle cannot be mounted in expert mode');
  const partial=prepareStep(p,kit,step,'cut',0);assert.equal(prepareStep(partial,kit,step,'sand').assembly.sanded.length,0);
  p=commit(p,prepare(p,step)) as typeof p;assert.ok(prepared(p,kit,step));
  assert.equal(installStep(p,kit,step,initialPlacement('expert')),p);
  assert.ok(alignmentReady('hard',{offset:[.08,0,0],rotation:[0,5,0]}));assert.ok(!alignmentReady('expert',{offset:[.08,0,0],rotation:[0,5,0]}));
  assert.ok(!alignmentReady('expert',{offset:[0,0,NaN],rotation:[0,0,0]}));
  const next=commit(p,installStep(p,kit,step,EMPTY_PLACEMENT));
  assert.deepEqual(next.assembly.installed,[step.id]);assert.equal(next.assembled.length,0);assert.equal(stepDone(next,plan[1]),false);
  assert.equal(assemblyReason(next,kit,plan.find(s=>s.group===step.group&&s.phase>0)!),'earlier');
  assert.equal(assemblyReason(next,kit,plan.find(s=>s.group==='B01')!),'prerequisite');
  assert.deepEqual(snapshot(travel(next,'undo')),snapshot(p));assert.deepEqual(travel(travel(next,'undo'),'redo'),next);
});

test('all expert parts can be individually prepared and installed; final missing part blocks completion',()=>{
  let p:Snapshot={...fresh(kit),mode:'expert'};const plan=assemblyPlan(kit,'expert');
  for(const step of plan) {
    assert.equal(assemblyReason(p,kit,step),undefined,step.id);p=prepare(p,step);
    const before=p.assembly.installed.length;p=installStep(p,kit,step);assert.equal(p.assembly.installed.length,before+1,step.id);
    if(step===plan.at(-2))assert.equal(complete(p,kit),false);
  }
  assert.ok(complete(p,kit));assert.equal(p.assembly.installed.length,totalDetails);
  const saved={...fresh(kit),...p};assert.deepEqual(parseProject(JSON.parse(JSON.stringify(saved)),kit),saved);
  const switched={...p,mode:'hard' as const};assert.ok(assemblyPlan(kit,'hard').every(s=>stepDone(switched,s)));assert.deepEqual(switched.assembly,p.assembly);
});

test('hard uses prepared subassemblies and legacy module saves migrate into physical progress',()=>{
  let p:Snapshot={...fresh(kit),mode:'hard'};
  for(const step of assemblyPlan(kit,'hard')) {p=prepare(p,step);assert.ok(prepared(p,kit,step));p=installStep(p,kit,step);}
  assert.ok(complete(p,kit));assert.equal(p.assembly.installed.length,totalDetails);
  let normal=fresh(kit);normal=mount(normal,kit,kit.parts[0].id);normal=commit(normal,{...snapshot(normal),colors:{'A01:steel':'#123456'}});
  const old=JSON.parse(JSON.stringify(normal));old.schemaVersion=3;delete old.assembly;for(const s of old.checkpoint.past)delete s.assembly;
  const migrated=parseProject(old,kit);assert.equal(migrated.schemaVersion,4);assert.deepEqual(migrated.colors,normal.colors);assert.deepEqual(new Set(migrated.assembly.installed),new Set(kit.parts[0].detailIds));
  const expert={...migrated,mode:'expert' as const};assert.ok(assemblyPlan(kit,'expert').filter(s=>s.group===kit.parts[0].id).every(s=>stepDone(expert,s)));
});

test('partial expert state survives mode changes and rejects impossible imports',()=>{
  let p={...fresh(kit),mode:'expert' as const};const step=assemblyPlan(kit,'expert')[0];p=commit(p,installStep(prepare(p,step),kit,step)) as typeof p;
  const hard=commit(p,{...snapshot(p),mode:'hard'}),normal=commit(hard,{...snapshot(hard),mode:'normal'});
  assert.deepEqual(normal.assembly,p.assembly);assert.deepEqual(parseProject(JSON.parse(JSON.stringify(normal)),kit),normal);
  for(const assembly of [{...p.assembly,installed:[step.id,step.id]},{...p.assembly,installed:['missing']},{...p.assembly,gates:{[step.id]:99}},{installed:[],gates:{},sanded:[step.id]}])assert.throws(()=>parseProject({...p,assembly},kit));
  assert.throws(()=>parseProject({...p,assembled:[step.group]},kit));
});

test('partial visibility, instancing and requested guides use individual physical nodes',async()=>{
  const root=await model(),scene=new Group();scene.add(root);
  let p:Snapshot={...fresh(kit),mode:'expert'};const plan=assemblyPlan(kit,'expert'),first=plan[0],second=plan[1];
  p=installStep(prepare(p,first),kit,first);applyKitPose(root,kit,'tank');applyAssemblyVisibility(root,kit,p,first.group);
  for(const d of kit.details!)assert.equal(root.getObjectByName(d.node)!.visible,d.id===first.id,d.id);
  assert.equal(root.getObjectByName(first.group)!.visible,true);
  const batch=batchStaticParts(kit.parts.map(p=>root.getObjectByName(p.node)!));root.updateMatrixWorld(true);batch.update();
  for(const b of batch.batches) for(let i=0;i<b.sources.length;i++) {
    const source=b.sources[i],d=source.parent!;if(d.name===first.id)continue;
    const matrix=new Matrix4();b.mesh.getMatrixAt(i,matrix);assert.equal(matrix.determinant(),0);
  }
  const preview=createAssemblyPreview(scene,root,kit),source=root.getObjectByName(second.id)!,before=source.matrixWorld.clone();
  preview.update(p,second.id,initialPlacement('expert'),0);assert.ok(preview.preview.children.length>0);assert.equal(preview.guide.visible,false);assert.equal(preview.area.visible,false);
  preview.update(p,second.id,EMPTY_PLACEMENT,2);assert.equal(preview.area.visible,true);assert.equal(preview.guide.visible,false);
  preview.update(p,second.id,EMPTY_PLACEMENT,3);assert.equal(preview.guide.visible,true);assert.ok(source.matrixWorld.equals(before));
  assert.ok(new Box3().setFromObject(preview.preview).getSize(new Vector3()).length()>0);
  p=installStep(prepare(p,second),kit,second);applyAssemblyVisibility(root,kit,p,first.group);assert.ok(root.getObjectByName(second.id)!.visible);
  preview.update(p,second.id,EMPTY_PLACEMENT,3);assert.equal(preview.preview.visible,false);preview.dispose();
});
