import {Euler,MathUtils,Quaternion,Vector3} from 'three';
import type {FinishMode} from './project.ts';
import {placementError,type Placement} from './assembly.ts';

/** Screen distance (px) at which a dropped part clicks into its mount. */
export const SNAP_PIXELS:Record<FinishMode,number>={normal:72,hard:44,expert:22};
const ANGLE_LIMIT:Record<FinishMode,number>={normal:180,hard:10,expert:3};

/** Expert also needs the part pushed to the right depth, within this many model units. */
export const DEPTH_LIMIT=.4;
export function clampOffset(offset:number[]) {return offset.map(v=>Math.max(-2,Math.min(2,v)));}
/** Normal mode starts the loose part beside the model so there is something to grab. */
export function stagedPlacement(group:string):Placement {
  return {offset:/^(B01|B03|C01|C03|E01|D04)$/.test(group)?[-1.8,1,1.4]:[1.8,1,-1.4],rotation:[0,0,0]};
}
export function rotationFits(mode:FinishMode,value:Placement) {return placementError(value).angle<=ANGLE_LIMIT[mode];}
function degrees(q:Quaternion) {
  const e=new Euler().setFromQuaternion(q,'XYZ');
  return [e.x,e.y,e.z].map(v=>Math.round(MathUtils.radToDeg(v))||0);
}
/** Turns the part about a world axis, whatever orientation it already has. */
export function rotatePlacement(value:Placement,axis:0|1|2,angle:number):Placement {
  const q=new Quaternion().setFromEuler(new Euler(...value.rotation.map(v=>MathUtils.degToRad(v)) as [number,number,number],'XYZ'));
  q.premultiply(new Quaternion().setFromAxisAngle(new Vector3().setComponent(axis,1),MathUtils.degToRad(angle)));
  return {offset:[...value.offset],rotation:placementError({offset:[0,0,0],rotation:degrees(q)}).angle<.5?[0,0,0]:degrees(q)};
}
