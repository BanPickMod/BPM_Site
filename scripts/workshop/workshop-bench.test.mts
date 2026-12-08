import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fresh,parseProject,commit,type Kit} from '../../lib/workshop/project.ts';
import {assemblyPlan,sameShape,prepareSame,prepared} from '../../lib/workshop/assembly.ts';
import {defaultBindings,parseBindings,rebind,actionFor} from '../../lib/workshop/keys.ts';
const kit:Kit=JSON.parse(readFileSync(new URL('../../public/workshop/crucio/kit.json',import.meta.url),'utf8'));

test('batch preparation cleans identical parts only, mounts nothing and stays loadable',()=>{
  const p={...fresh(kit),mode:'expert' as const};
  const step=assemblyPlan(kit,'expert').find(s=>sameShape(p,kit,s).length>0)!;
  const peers=sameShape(p,kit,step),next=prepareSame(p,kit,step);
  assert.ok(peers.every(s=>s.name.en===step.name.en&&prepared(next,kit,s)));
  assert.equal(prepared(next,kit,step),false);
  assert.equal(next.assembly.installed.length,0);
  assert.equal(sameShape(next,kit,step).length,0);
  parseProject(JSON.parse(JSON.stringify(commit(p,next))),kit);
  assert.equal(prepareSame({...p,mode:'hard'},kit,step).assembly.sanded.length,0);
});

test('key bindings swap on conflict and survive damaged storage',()=>{
  const swapped=rebind(defaultBindings(),'xray','b');
  assert.equal(actionFor(swapped,'B'),'xray');
  assert.equal(actionFor(swapped,'t'),'brush');
  assert.deepEqual(parseBindings('not json'),defaultBindings());
  assert.deepEqual(parseBindings(null),defaultBindings());
  assert.equal(parseBindings(JSON.stringify({hint:'J',help:'long'})).hint,'j');
  assert.equal(parseBindings(JSON.stringify({help:'long'})).help,'?');
});

test('tape cuts a triangle exactly along its edges',async()=>{
  const {clipOutside}=await import('../../lib/workshop/tape.ts');
  const area=(t:number[][])=>Math.abs((t[1][0]-t[0][0])*(t[2][1]-t[0][1])-(t[2][0]-t[0][0])*(t[1][1]-t[0][1]))/2;
  const local=(v:number[])=>[v[0],v[1],v[2]],triangle=[[-1,-1,0],[1,-1,0],[0,1,0]];
  const cut=clipOutside(triangle,local,[.25,5,1]);
  // A vertical strip |x|<=.25 removes 0.875 of the 2.0 area.
  assert.ok(Math.abs(cut.reduce((n,t)=>n+area(t),0)-(2-.875))<1e-9);
  assert.deepEqual(clipOutside(triangle,local,[.25,.25,-1]).length>0,true);
  assert.equal(clipOutside(triangle,v=>[v[0]+9,v[1],v[2]],[1,1,1])[0],triangle);
  assert.equal(clipOutside(triangle,local,[5,5,1]).length,0);
});

test('tape, glow and clear settings save, undo and reload; strokes remember their masking',async()=>{
  const {applySurfaceAction}=await import('../../lib/workshop/surface-actions.ts');
  const {autoAssembly}=await import('../../lib/workshop/assembly.ts');
  const base={...fresh(kit),mode:'hard' as const},p=commit(base,autoAssembly(base,kit));
  const detail=kit.details![0],slot=detail.slots[0];
  const anchor={detail:detail.id,mesh:`${detail.id}__${slot}_0`,point:[0,0,0],normal:[0,1,0]};
  const tape={id:'tape-1',anchor,width:.1,length:.4,rotation:0};
  const taped=commit(p,applySurfaceAction(p,kit,{type:'tape',tape}));
  const painted=commit(taped,applySurfaceAction(taped,kit,{type:'stroke',stroke:{id:'s1',mode:'hard',color:'#ff0000',opacity:1,radius:.05,brush:'round',masks:taped.customization.tapes,points:[anchor]}}));
  const peeled=commit(painted,applySurfaceAction(painted,kit,{type:'peel'}));
  assert.equal(peeled.customization.tapes.length,0);
  assert.equal(peeled.customization.strokes[0].masks![0].id,'tape-1');
  const wrapped=commit(peeled,applySurfaceAction(peeled,kit,{type:'mask',detail:detail.id}));
  assert.deepEqual(wrapped.customization.masked,[`hard:${detail.id}`]);
  const glow={...wrapped,finishes:{[`hard:${detail.group}:${slot}`]:{roughness:.1,metalness:0,normal:0,texture:false,weathering:false,decals:false,emissive:2,clear:true}}};
  const loaded=parseProject(JSON.parse(JSON.stringify(commit(wrapped,glow))),kit);
  assert.deepEqual(loaded.finishes,glow.finishes);
  assert.deepEqual(loaded.customization,glow.customization);
});
