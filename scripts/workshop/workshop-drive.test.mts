import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {Box3,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {Kit} from '../../lib/workshop/project.ts';
import {applyKitPose} from '../../lib/workshop/poses.ts';
import {createRunningGear} from '../../lib/workshop/running-gear.ts';
const kit:Kit=JSON.parse(readFileSync(new URL('../../public/workshop/crucio/kit.json',import.meta.url),'utf8'));
Object.assign(globalThis,{self:globalThis,createImageBitmap:async(blob:Blob)=>{const {data,info}=await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {data,width:info.width,height:info.height,close(){}};}});

test('tread links stay on their loop, wheels turn in place and release restores the pose',async()=>{
  const b=readFileSync(new URL('../../public'+kit.asset,import.meta.url));
  const model=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
  applyKitPose(model,kit,'tank');model.updateMatrixWorld(true);
  const centre=(n:string)=>{model.updateMatrixWorld(true);return new Box3().setFromObject(model.getObjectByName(n)!).getCenter(new Vector3());};
  const shoes=kit.details!.filter(d=>d.group==='B01'&&/^tread shoe/.test(d.label));
  const rim=kit.details!.find(d=>d.group==='B01'&&/road wheel rim/.test(d.label))!;
  const before=shoes.map(d=>centre(d.node)),rimBefore=centre(rim.node),turn=model.getObjectByName(rim.node)!.quaternion.clone();
  const lowest=before.reduce((best,p,i)=>p.y<before[best].y?i:best,0);
  const gear=createRunningGear(model,kit);
  gear.apply(.05,1);
  console.log('running gear',gear.counts);
  assert.ok(gear.counts.links>600&&gear.counts.wheels>100);
  const after=shoes.map(d=>centre(d.node));
  assert.ok(after[lowest].z<before[lowest].z,'bottom run moves backwards when driving towards +z');
  for(const p of after)assert.ok(Math.min(...before.map(q=>q.distanceTo(p)))<.2,'a link left its loop');
  assert.ok(centre(rim.node).distanceTo(rimBefore)<.02);
  assert.ok(model.getObjectByName(rim.node)!.quaternion.angleTo(turn)>.1);
  gear.apply(100,1);
  for(const d of shoes)assert.ok(Math.min(...before.map(q=>q.distanceTo(centre(d.node))))<.2);
  gear.release();
  // Every track, left and right, must run the same way.
  for(const group of kit.parts.map(x=>x.id)) {
    const links=kit.details!.filter(d=>d.group===group&&/^tread shoe/.test(d.label));if(!links.length)continue;
    const home=links.map(d=>centre(d.node)),low=home.reduce((best,p,i)=>p.y<home[best].y?i:best,0);
    gear.apply(.05,1);const moved=centre(links[low].node);gear.release();
    assert.ok(moved.z<home[low].z,group);
  }
  shoes.forEach((d,i)=>assert.ok(centre(d.node).distanceTo(before[i])<1e-6));
});
