import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Vector3} from 'three';
import type {Kit} from '../../lib/workshop/project.ts';
import {clampTurret,createTurret,stepTurret,SIEGE_TURRET_LIMIT} from '../../lib/workshop/turret.ts';

test('turret turns about the bearing, restores exactly and is limited in siege mode',()=>{
  const model=new Group(),ids=['D01','D02','D04'];
  for(const id of ids){const node=new Group();node.name=id;node.position.set(0,2,id==='D01'?-.1:1);model.add(node);}
  const turret=createTurret(model,{parts:ids.map(id=>({id,node:id}))} as Kit),gun=model.getObjectByName('D04')!,home=gun.position.clone();
  turret.apply(90);turret.apply(90);
  assert.ok(gun.position.distanceTo(new Vector3(1.1,2,-.1))<1e-6,'applying twice must not add up');
  assert.deepEqual(model.getObjectByName('D01')!.position.toArray(),[0,2,-.1]);
  turret.release();
  assert.ok(gun.position.distanceTo(home)<1e-9);
  assert.equal(clampTurret(190,'tank'),-170);
  assert.equal(clampTurret(90,'siege'),SIEGE_TURRET_LIMIT);
  assert.equal(stepTurret(170,-170,5),175,'goes the short way round');
  assert.equal(stepTurret(2,0,5),0);
});
