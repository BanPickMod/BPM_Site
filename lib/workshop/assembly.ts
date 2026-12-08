import type {Kit,Snapshot,FinishMode,LocaleText} from './project.ts';

export type AssemblyState={installed:string[];gates:Record<string,number>;sanded:string[]};
export type Placement={offset:number[];rotation:number[]};
export type AssemblyStep={id:string;group:string;details:string[];name:LocaleText;phase:number;runner:string;gates:number};
export const EMPTY_PLACEMENT:Placement={offset:[0,0,0],rotation:[0,0,0]};
const plans=new WeakMap<Kit,Map<FinishMode,AssemblyStep[]>>();
export function emptyAssembly():AssemblyState{return {installed:[],gates:{},sanded:[]};}
export function detailPhase(label:string) {
  if(/brake|wheel|tread|spring|suspension|hose|hydraulic|hinge|axle|piston|trunnion|sprocket|idler|guide|load link/i.test(label))return 1;
  return /armor|shroud|cover|cap|badge|stencil|trim|fender|canopy|cowl|bustle|roof|lid|panel|warning|bolt|fastener|port/i.test(label)?2:0;
}
export function gateCount(label:string){return /armor|shroud|housing|frame|plate/i.test(label)?3:2;}
function hardPhase(label:string){const phase=detailPhase(label);return phase===2&&/bolt|fastener|stencil|warning|trim|marking/i.test(label)?3:phase;}
export function assemblyPlan(kit:Kit,mode:FinishMode):AssemblyStep[] {
  let cached=plans.get(kit);if(!cached){cached=new Map();plans.set(kit,cached);}if(cached.has(mode))return cached.get(mode)!;
  const result:AssemblyStep[]=[];
  for(const part of kit.parts) {
    const details=(kit.details??[]).filter(d=>d.group===part.id);
    if(mode==='normal'||!details.length)result.push({id:part.id,group:part.id,details:details.map(d=>d.id),name:part.name,phase:0,runner:part.id,gates:0});
    else if(mode==='expert') for(const d of details)result.push({id:d.id,group:part.id,details:[d.id],name:{ko:d.label,en:d.label},phase:detailPhase(d.label),runner:`${part.id}-${d.family??detailPhase(d.label)+1}`,gates:gateCount(d.label)});
    else for(const phase of [0,1,2,3]) {
      const members=details.filter(d=>hardPhase(d.label)===phase);if(!members.length)continue;
      result.push({id:`H_${part.id}_${phase+1}`,group:part.id,details:members.map(d=>d.id),phase,runner:`${part.id}-${phase+1}`,gates:1,name:{ko:`${part.name.ko} · ${['기초 구조','기계 기구','외장','체결·표식'][phase]}`,en:`${part.name.en} · ${['Structure','Mechanisms','Armor','Fasteners & markings'][phase]}`}});
    }
  }
  if(mode==='expert')result.sort((a,b)=>kit.parts.findIndex(p=>p.id===a.group)-kit.parts.findIndex(p=>p.id===b.group)||a.phase-b.phase||a.id.localeCompare(b.id));
  cached.set(mode,result);return result;
}
export function stepDone(p:Snapshot,step:AssemblyStep){return step.details.length?step.details.every(id=>p.assembly.installed.includes(id)):p.assembled.includes(step.group);}
export function assemblyReason(p:Snapshot,kit:Kit,step:AssemblyStep):'done'|'pose'|'prerequisite'|'earlier'|undefined {
  if(stepDone(p,step))return 'done';if(p.pose!=='tank')return 'pose';
  const part=kit.parts.find(p=>p.id===step.group)!;
  if(!part.dependsOn.every(id=>p.assembled.includes(id)))return 'prerequisite';
  const installed=new Set(p.assembly.installed);
  if(p.mode!=='normal'&&(kit.details??[]).some(d=>d.group===step.group&&(p.mode==='hard'?hardPhase(d.label):detailPhase(d.label))<step.phase&&!installed.has(d.id)))return 'earlier';
}
export function prepareStep(p:Snapshot,kit:Kit,step:AssemblyStep,action:'cut'|'sand',gate=0):Snapshot {
  const canonical=assemblyPlan(kit,p.mode).find(s=>s.id===step.id);if(!canonical)return p;step=canonical;
  if(p.pose!=='tank'||stepDone(p,step))return p;
  const assembly=structuredClone(p.assembly);
  for(const id of step.details) {
    const d=kit.details!.find(d=>d.id===id)!,mask=(1<<gateCount(d.label))-1;
    if(action==='cut') {
      if(p.mode==='hard')assembly.gates[id]=mask;
      else if(gate>=0&&gate<gateCount(d.label))assembly.gates[id]=(assembly.gates[id]??0)|(1<<gate);
    } else if(assembly.gates[id]===mask&&!assembly.sanded.includes(id))assembly.sanded.push(id);
  }
  return {...p,assembly};
}
/** Unprepared parts sharing this step's label, so repeated parts can be cleaned up in one batch. */
export function sameShape(p:Snapshot,kit:Kit,step:AssemblyStep) {
  return assemblyPlan(kit,p.mode).filter(s=>s.id!==step.id&&s.name.en===step.name.en&&!stepDone(p,s)&&!prepared(p,kit,s));
}
export function prepareSame(p:Snapshot,kit:Kit,step:AssemblyStep):Snapshot {
  if(p.mode!=='expert'||p.pose!=='tank')return p;
  const peers=sameShape(p,kit,step);if(!peers.length)return p;
  const assembly=structuredClone(p.assembly),sanded=new Set(assembly.sanded);
  for(const peer of peers)for(const id of peer.details) {
    assembly.gates[id]=(1<<gateCount(kit.details!.find(d=>d.id===id)!.label))-1;sanded.add(id);
  }
  assembly.sanded=[...sanded];
  return {...p,assembly};
}
export function prepared(p:Snapshot,kit:Kit,step:AssemblyStep) {
  if(p.mode==='normal')return true;
  return step.details.every(id=>{const d=kit.details!.find(d=>d.id===id)!;return (p.assembly.gates[id]??0)===(1<<gateCount(d.label))-1&&(p.mode!=='expert'||p.assembly.sanded.includes(id));});
}
export function placementError(value:Placement) {
  if(value.offset.length!==3||value.rotation.length!==3||[...value.offset,...value.rotation].some(v=>!Number.isFinite(v)))return {distance:Infinity,angle:Infinity};
  const [x,y,z]=value.rotation.map(v=>v*Math.PI/360);
  const w=Math.cos(x)*Math.cos(y)*Math.cos(z)-Math.sin(x)*Math.sin(y)*Math.sin(z);
  return {distance:Math.hypot(...value.offset),angle:2*Math.acos(Math.min(1,Math.abs(w)))*180/Math.PI};
}
export function alignmentReady(mode:FinishMode,value:Placement) {const e=placementError(value);return mode==='normal'||e.distance<=(mode==='hard'?.12:.035)&&e.angle<=(mode==='hard'?10:3);}
export function initialPlacement(mode:FinishMode,group=''):Placement{return mode==='normal'?structuredClone(EMPTY_PLACEMENT):{offset:/^(B01|B03|C01|C03|E01|D04)$/.test(group)?[-1.7,1,1.3]:[1.7,1,-1.3],rotation:mode==='hard'?[0,90,0]:[90,180,0]};}
export function installStep(p:Snapshot,kit:Kit,step:AssemblyStep,value:Placement=EMPTY_PLACEMENT):Snapshot {
  const canonical=assemblyPlan(kit,p.mode).find(s=>s.id===step.id);if(!canonical)return p;step=canonical;
  if(assemblyReason(p,kit,step)||!prepared(p,kit,step)||!alignmentReady(p.mode,value))return p;
  const installed=[...new Set([...p.assembly.installed,...step.details])];
  const mounted=new Set(installed);
  const assembled=kit.parts.filter(part=>part.id===step.group&&!step.details.length||(part.detailIds?.length?part.detailIds.every(id=>mounted.has(id)):p.assembled.includes(part.id))).map(p=>p.id);
  return {...p,assembled,assembly:{...p.assembly,installed}};
}
export function autoAssembly(p:Snapshot,kit:Kit):Snapshot {return {...p,pose:'tank',assembled:kit.parts.map(p=>p.id),assembly:{...p.assembly,installed:(kit.details??[]).map(d=>d.id)}};}
