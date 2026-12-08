import {Object3D,Quaternion,Vector3} from 'three';
import type {Kit,Pose} from './project.ts';

/** Modules that ride on the bearing (D01, which stays on the hull). */
export const TURRET_PARTS=['D02','D03','D04','D05','F02'];
/** Degrees per second. */
export const TURRET_SPEED=110;
/** In siege mode the raised track armour is in the way from about 30 degrees. */
export const SIEGE_TURRET_LIMIT=15;

export function clampTurret(degrees:number,pose:Pose) {
  if(pose==='siege')return Math.max(-SIEGE_TURRET_LIMIT,Math.min(SIEGE_TURRET_LIMIT,degrees));
  return ((degrees+180)%360+360)%360-180;
}
/** Next angle on the way to the target, going the short way round in tank mode. */
export function stepTurret(current:number,target:number,step:number) {
  const gap=((target-current+180)%360+360)%360-180;
  if(Math.abs(gap)<=step)return target;
  return ((current+Math.sign(gap)*step+180)%360+360)%360-180;
}

/** Turns the turret modules about the bearing axis on top of whatever the pose set; release() undoes it. */
export function createTurret(model:Object3D,kit:Kit) {
  const find=(id:string)=>{const part=kit.parts.find(p=>p.id===id);return part&&model.getObjectByName(part.node);};
  const nodes=TURRET_PARTS.map(find).filter((n):n is Object3D=>!!n),bearing=find('D01');
  const saved:{node:Object3D;position:Vector3;quaternion:Quaternion}[]=[];
  const up=new Vector3(0,1,0),turn=new Quaternion(),pivot=new Vector3();
  function release() {
    for(const s of saved){s.node.position.copy(s.position);s.node.quaternion.copy(s.quaternion);}
    saved.length=0;
  }
  return {
    nodes,release,
    apply(degrees:number) {
      release();
      if(!degrees||!bearing)return;
      turn.setFromAxisAngle(up,degrees*Math.PI/180);
      pivot.set(bearing.position.x,0,bearing.position.z);
      for(const node of nodes) {
        saved.push({node,position:node.position.clone(),quaternion:node.quaternion.clone()});
        node.position.sub(pivot).applyQuaternion(turn).add(pivot);
        node.quaternion.premultiply(turn);
      }
    },
  };
}
