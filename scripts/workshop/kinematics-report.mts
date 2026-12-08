// Geometry/constraint diagnostics only; not an FPS or collision benchmark.
import { readFileSync } from "node:fs";
import { Box3, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { applyKitPose } from "../../lib/workshop/poses.ts";
import { rigNodes } from "../../lib/workshop/kinematics.ts";
import { measureHoseClearance } from "../../lib/workshop/clearance.ts";
import type { Kit } from "../../lib/workshop/project.ts";
const kit:Kit=JSON.parse(readFileSync(new URL('../../public/workshop/crucio/kit.json',import.meta.url),'utf8'));
const bytes=readFileSync(new URL('../../public'+kit.asset,import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const nodes=rigNodes(scene), rows:any[]=[];
const strokes=new Map<string,{min:number,max:number}>();
const errors:string[]=[];
let minimumBendRatio=Infinity,minimumHoseGap=Infinity;
for(let i=0;i<=100;i++) {
  try {applyKitPose(scene,kit,'tank',false,false,i/100);} catch(e) {errors.push(`${i}: ${String(e)}`);}
  scene.updateMatrixWorld(true);
  for(const hose of measureHoseClearance(scene,kit)) {
    minimumBendRatio=Math.min(minimumBendRatio,hose.bend/hose.radius);
    minimumHoseGap=Math.min(minimumHoseGap,hose.gap);
  }
  for(const c of kit.kinematics?.actuators??[]) {
    const d=nodes.get(c.start)!.getWorldPosition(new Vector3()).distanceTo(nodes.get(c.end)!.getWorldPosition(new Vector3()));
    const r=strokes.get(c.start)??{min:Infinity,max:0}; r.min=Math.min(r.min,d);r.max=Math.max(r.max,d);strokes.set(c.start,r);
  }
  if([0,25,50,75,100].includes(i)) {
    const bounds=new Box3().setFromObject(scene);
    const extremes=kit.details!.map(d=>({label:d.label,node:d.node,b:new Box3().setFromObject(nodes.get(d.node)!)}));
    rows.push({u:i/100,size:bounds.getSize(new Vector3()).toArray(),min:bounds.min.toArray(),
      left:extremes.sort((a,b)=>a.b.min.x-b.b.min.x).slice(0,2).map(d=>[d.node,d.label,d.b.min.toArray()]),
      high:extremes.sort((a,b)=>b.b.max.y-a.b.max.y).slice(0,2).map(d=>[d.node,d.label,d.b.max.toArray()])});
    rows.at(-1).low=extremes.sort((a,b)=>a.b.min.y-b.b.min.y).slice(0,3).map(d=>[d.node,d.label,d.b.min.toArray()]);
    rows.at(-1).mechanisms=Object.fromEntries(['pose_tank_central_spine','pose_middle_guard_E01','pose_support_arm_E01',...kit.details!.filter(d=>['turret seating flange','layered upper hull tub','middle track armored side plate'].includes(d.label)).map(d=>d.node)].map(name=>{const b=new Box3().setFromObject(nodes.get(name)!);return [name,{min:b.min.toArray(),max:b.max.toArray()}];}));
  }
}
console.log(JSON.stringify({errors,minimumBendRatio,minimumHoseGap,rows,strokes:Object.fromEntries(strokes)},null,2));
if(errors.length) process.exitCode=1;
