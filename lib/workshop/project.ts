import { MODES, DECAL_KINDS, DECAL_TARGETS, emptyCustomization, type Customization, type Decal } from './customization.ts';
import {ATTACHMENTS,type AttachmentId,type AttachmentPlacement} from './attachment-catalog.ts';
import {MAX_IMAGE_DECALS,validDecalImage} from './decal-image.ts';
import {WEATHERING_KEYS,type Weathering} from './weathering-state.ts';
import {emptyAssembly,assemblyPlan,installStep,detailPhase,gateCount,type AssemblyState} from './assembly.ts';
import {validAnchor,validTape,copyTape,decodePatch,MAX_TAPES,MAX_STROKES,MAX_STROKE_POINTS,MAX_PAINT_POINTS,type PaintStroke} from './surface-state.ts';
export type LocaleText = { ko: string; en: string };
export type Part = { id: string; node: string; name: LocaleText; dependsOn: string[]; slots: string[]; symmetry?: string; detailIds?: string[] };
export type DetailPart = { id: string; node: string; group: string; label: string; slots: string[]; family?:string };
export type NodeTransform = { position: number[]; quaternion: number[]; scale: number[] };
export type KinematicRig = {
  profile?: "split-v6";
  tracks?: Record<string, (NodeTransform & { at: number })[]>;
  telescopes?: {start:string; end:string; barrel:string; stages:string[]; length:number; overlap:number}[];
  chains: { kind: string; start: string; end: string; nodes: string[]; lengths: number[]; pole: number[]; radius: number; plane?: string }[];
  motionRanges?: Record<string, number[]>;
  positionRanges?: Record<string, Record<string, number[]>>;
  guardSwing?: number;
  footCeiling?: number;
  supportSwing?: { start: number; end: number; outward: number; lift: number };
  actuators: { start: string; end: string; barrel: string; rod: string; barrelLength: number; rodLength: number }[];
  belts: { group: string; nodes: string[]; circles: number[][]; wheels: string[]; arms: string[]; idlers: string[]; radius: number; centerX: number }[];
};
export type Kit = {
  kitId: string; assetVersion: number; asset: string; parts: Part[]; clips: string[];
  details?: DetailPart[]; compatibleAssetVersions?: number[]; legacySlots?: Record<string, string[]>;
  supportedPoses?: Pose[];
  poses?: Partial<Record<Pose, Record<string, NodeTransform>>>;
  kinematics?: KinematicRig;
  inspection?: { coverGroups: string[]; coverDetails: string[]; hatches: { node: string; closed: NodeTransform; open: NodeTransform }[] };
  mechanism?: { duration: number; phases: ({ at: number } & LocaleText)[] };
};
export type Pose = "tank" | "siege";
export type FinishMode = "normal" | "hard" | "expert";
export type SurfaceFinish = { roughness: number; metalness: number; texture: boolean; normal: number; weathering: boolean; decals: boolean; emissive?: number; clear?: boolean };
export const PLASTIC_FINISH: SurfaceFinish = { roughness: .42, metalness: 0, texture: false, normal: 0, weathering: false, decals: false };
export const PAINTED_FINISH: SurfaceFinish = { roughness: .78, metalness: .15, texture: true, normal: .3, weathering: true, decals: true };
export type Snapshot = { assembled: string[]; assembly:AssemblyState; colors: Record<string, string>; pose: Pose; mode: FinishMode; expertColors: Record<string,string>; finishes: Record<string,SurfaceFinish>; customization:Customization };
export type Project = Snapshot & { schemaVersion: 4; kitId: string; assetVersion: number; checkpoint: { past: Snapshot[]; future: Snapshot[] } };
export const HISTORY_LIMIT = 60;
export function fresh(kit: Kit): Project {
  return { schemaVersion: 4, kitId: kit.kitId, assetVersion: kit.assetVersion, assembled: [], assembly:emptyAssembly(), colors: {}, pose: "tank", mode: "normal", expertColors: {}, finishes: {}, customization:emptyCustomization(), checkpoint: { past: [], future: [] } };
}
export function snapshot(p: Snapshot): Snapshot { return { assembled: [...p.assembled], assembly:structuredClone(p.assembly), colors: { ...p.colors }, pose: p.pose, mode: p.mode, expertColors: {...p.expertColors}, finishes: Object.fromEntries(Object.entries(p.finishes).map(([key,value])=>[key,{...value}])), customization:structuredClone(p.customization) }; }
export function complete(p: Snapshot, kit: Kit) { return kit.parts.every(x => p.assembled.includes(x.id)); }
export function available(p: Snapshot, part: Part) { return !p.assembled.includes(part.id) && part.dependsOn.every(id => p.assembled.includes(id)); }
export function commit(p: Project, next: Snapshot): Project {
  if (JSON.stringify(snapshot(p)) === JSON.stringify(snapshot(next))) return p;
  return { ...p, ...snapshot(next), checkpoint: { past: [...p.checkpoint.past, snapshot(p)].slice(-HISTORY_LIMIT), future: [] } };
}
export function travel(p: Project, direction: "undo" | "redo"): Project {
  const { past, future } = p.checkpoint;
  const target = direction === "undo" ? past.at(-1) : future[0];
  if (!target) return p;
  return { ...p, ...snapshot(target), checkpoint: direction === "undo" ? { past: past.slice(0, -1), future: [snapshot(p), ...future].slice(0, HISTORY_LIMIT) } : { past: [...past, snapshot(p)].slice(-HISTORY_LIMIT), future: future.slice(1) } };
}
export function mount(p: Project, kit: Kit, id: string): Project {
  const step=assemblyPlan(kit,'normal').find(s=>s.id===id);
  return p.mode==='normal'&&step ? commit(p,installStep(p,kit,step)) : p;
}
export function validateKit(kit: Kit) {
  const ids = new Set(kit.parts.map(p => p.id));
  if (ids.size !== kit.parts.length || new Set(kit.parts.map(p => p.node)).size !== ids.size) throw Error("Duplicate part/node");
  const done = new Set<string>(), active = new Set<string>();
  const visit = (id: string) => {
    if (done.has(id)) return;
    if (active.has(id) || !ids.has(id)) throw Error("Invalid assembly dependency");
    active.add(id);
    kit.parts.find(p => p.id === id)!.dependsOn.forEach(visit);
    active.delete(id); done.add(id);
  };
  ids.forEach(visit);
  if (kit.details) {
    const detailIds = new Set(kit.details.map(p => p.id));
    if (detailIds.size !== kit.details.length || new Set(kit.details.map(p => p.node)).size !== detailIds.size) throw Error("Duplicate detail part/node");
    for (const d of kit.details) {
      const group = kit.parts.find(p => p.id === d.group);
      if (!group?.detailIds?.includes(d.id) || d.slots.some(s => !group.slots.includes(s))) throw Error("Invalid detail group/slot");
    }
    for (const p of kit.parts) if (!p.detailIds?.length || p.detailIds.some(id => !kit.details!.some(d => d.id === id && d.group === p.id))) throw Error("Missing detail part");
  }
}
export function parseProject(value: unknown, kit: Kit): Project {
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!record(value) || ![1,2,3,4].includes(value.schemaVersion as number) || value.kitId !== kit.kitId || value.assetVersion !== kit.assetVersion && !kit.compatibleAssetVersions?.includes(value.assetVersion as number)) throw Error("Unsupported project or asset version");
  const sameAsset = value.assetVersion === kit.assetVersion;
  const legacy = value.schemaVersion === 1;
  const modern=Number(value.schemaVersion)>=3;
  const slots=new Set(kit.parts.flatMap(p=>[...p.slots,...(kit.legacySlots?.[p.id]??[])].map(s=>`${p.id}:${s}`)));
  const detailSlots=new Set((kit.details??[]).flatMap(d=>d.slots.map(s=>`${d.id}:${s}`)));
  const validSlot = (key: string) => slots.has(key);
  const validDetailSlot=(key:string)=>detailSlots.has(key);
  const legacyDetailKey=(tail:string)=>/^[A-F]0[1-9]_\d{3}:[a-z]+$/.test(tail);
  const readColors = (input: unknown, valid=validSlot, allowRetired=false): Record<string,string> => {
    if (!record(input)) throw Error("Invalid paint map");
    const result: Record<string,string> = {};
    for (const [key,color] of Object.entries(input)) {
      if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) throw Error("Invalid paint slot/color");
      if (!valid(key)) {
        const [, ...tail] = key.split(":");
        if (allowRetired && MODES.includes(key.split(":")[0] as FinishMode) && legacyDetailKey(tail.join(":"))) continue;
        throw Error("Invalid paint slot/color");
      }
      result[key] = color;
    }
    return result;
  };
  const read = (v: unknown): Snapshot => {
    if (!record(v) || !Array.isArray(v.assembled) || !record(v.colors) || !["tank", "siege"].includes(String(v.pose))) throw Error("Invalid project state");
    if (v.assembled.length > kit.parts.length || new Set(v.assembled).size !== v.assembled.length) throw Error("Duplicate parts");
    const assembled = v.assembled.map(id => {
      if (typeof id !== "string" || !kit.parts.some(p => p.id === id)) throw Error("Unknown part");
      return id;
    });
    for (const part of kit.parts.filter(p => assembled.includes(p.id))) if (!part.dependsOn.every(id => assembled.includes(id))) throw Error("Missing prerequisite");
    const assembly=emptyAssembly(),details=new Map((kit.details??[]).map(d=>[d.id,d]));
    if(value.schemaVersion===4 && sameAsset) {
      const a=v.assembly;if(!record(a)||!Array.isArray(a.installed)||!Array.isArray(a.sanded)||!record(a.gates))throw Error('Invalid assembly progress');
      const ids=(input:unknown[])=>{if(input.length>details.size||new Set(input).size!==input.length||input.some(id=>typeof id!=='string'||!details.has(id)))throw Error('Invalid assembly detail');return input as string[];};
      assembly.installed=ids(a.installed);assembly.sanded=ids(a.sanded);
      for(const [id,mask] of Object.entries(a.gates)) {const d=details.get(id);if(!d||!Number.isInteger(mask)||Number(mask)<0||Number(mask)>=(1<<gateCount(d.label)))throw Error('Invalid gate state');assembly.gates[id]=Number(mask);}
      for(const id of assembly.sanded)if(assembly.gates[id]!==((1<<gateCount(details.get(id)!.label))-1))throw Error('Sanded before cutting');
      const installed=new Set(assembly.installed);
      for(const part of kit.parts) {
        const members=(kit.details??[]).filter(d=>d.group===part.id),some=members.some(d=>installed.has(d.id));
        if(members.length&&members.every(d=>installed.has(d.id))!==assembled.includes(part.id))throw Error('Module/detail completion mismatch');
        if(some&&!part.dependsOn.every(id=>assembled.includes(id)))throw Error('Detail prerequisite missing');
        const max=Math.max(-1,...members.filter(d=>installed.has(d.id)).map(d=>detailPhase(d.label)));
        if(members.some(d=>detailPhase(d.label)<max&&!installed.has(d.id)))throw Error('Missing inner assembly phase');
      }
    } else {
      if(value.schemaVersion===4) {
        const a=v.assembly;
        if(!record(a)||!Array.isArray(a.installed)||!record(a.gates)||!Array.isArray(a.sanded))throw Error('Invalid older assembly state');
        for(const id of [...a.installed,...Object.keys(a.gates),...a.sanded])if(typeof id!=='string'||!kit.parts.some(p=>p.id===id.split('_')[0]))throw Error('Invalid older assembly detail');
      }
      assembly.installed=(kit.details??[]).filter(d=>assembled.includes(d.group)).map(d=>d.id);
    }
    const colors = readColors(v.colors), expertColors = legacy ? {} : readColors(v.expertColors);
    const mode = legacy ? "normal" : v.mode;
    if (!MODES.includes(mode as FinishMode) || !modern && mode==='hard') throw Error("Invalid finish mode");
    const finishes: Record<string,SurfaceFinish> = {};
    if (!legacy) {
      if (!record(v.finishes)) throw Error("Invalid surface map");
      for (const [key,f] of Object.entries(v.finishes)) {
        const [prefix,...tail] = key.split(":");
        const target = tail.join(":");
        if (!MODES.includes(prefix as FinishMode) || !record(f)) throw Error("Invalid surface target");
        if (!(validSlot(target) || modern && validDetailSlot(target))) {
          if (!sameAsset && modern && legacyDetailKey(target)) continue;
          throw Error("Invalid surface target");
        }
        for (const n of ["roughness","metalness","normal"]) if (typeof f[n] !== "number" || !Number.isFinite(f[n]) || f[n] < 0 || f[n] > 1) throw Error("Invalid surface value");
        for (const n of ["texture","weathering","decals"]) if (typeof f[n] !== "boolean") throw Error("Invalid surface flag");
        if (f.emissive !== undefined && (typeof f.emissive !== "number" || !Number.isFinite(f.emissive) || f.emissive < 0 || f.emissive > 3)) throw Error("Invalid glow");
        if (f.clear !== undefined && typeof f.clear !== "boolean") throw Error("Invalid clear flag");
        finishes[key] = {...(f.emissive !== undefined ? {emissive:f.emissive as number} : {}), ...(f.clear !== undefined ? {clear:f.clear as boolean} : {}), roughness:f.roughness as number,metalness:f.metalness as number,normal:f.normal as number,texture:f.texture as boolean,weathering:f.weathering as boolean,decals:f.decals as boolean};
      }
    }
    const customization=emptyCustomization();
    if(modern) {
      const c=v.customization;
      if(!record(c)||!record(c.presets)||!Array.isArray(c.decals)||c.decals.length>48||!Array.isArray(c.savedThemes)||c.savedThemes.length>8)throw Error('Invalid customization');
      customization.hardColors=readColors(c.hardColors);
      if(c.weathering!==undefined) {
        if(!record(c.weathering))throw Error('Invalid weathering map');
        for(const [key,effect] of Object.entries(c.weathering)) {
          const [m,...tail]=key.split(':'),target=tail.join(':');
          if(!MODES.includes(m as FinishMode)||!record(effect))throw Error('Invalid weathering target');
          if(!(validSlot(target)||validDetailSlot(target))) {
            if(!sameAsset&&legacyDetailKey(target))continue;
            throw Error('Invalid weathering target');
          }
          const clean={} as Weathering;
          for(const k of WEATHERING_KEYS) {if(typeof effect[k]!=='number'||!Number.isFinite(effect[k])||effect[k]<0||effect[k]>1)throw Error('Invalid weathering strength');clean[k]=effect[k];}
          customization.weathering[key]=clean;
        }
      }
      customization.detailColors=readColors(c.detailColors,key=>{const [m,...tail]=key.split(':');return MODES.includes(m as FinishMode)&&validDetailSlot(tail.join(':'));},!sameAsset);
      if(c.strokes!==undefined) {
        if(!Array.isArray(c.strokes)||c.strokes.length>MAX_STROKES)throw Error('Too many paint strokes');
        const strokeIds=new Set<string>();let total=0;
        const migratedStrokes:PaintStroke[]=[];
        for(const s of c.strokes) {
          if(!record(s)||typeof s.id!=='string'||!s.id||s.id.length>80||strokeIds.has(s.id)||!MODES.includes(s.mode as FinishMode)||typeof s.color!=='string'||!/^#[0-9a-f]{6}$/i.test(s.color)||!['round','soft'].includes(String(s.brush))||typeof s.opacity!=='number'||!Number.isFinite(s.opacity)||s.opacity<.1||s.opacity>1||typeof s.radius!=='number'||!Number.isFinite(s.radius)||s.radius<.01||s.radius>.25||!Array.isArray(s.patches)||!s.patches.length||s.patches.length>MAX_STROKE_POINTS)throw Error('Invalid paint stroke');
          let count=0;
          const patches=[];
          for(const p of s.patches) {
            if(!record(p)||typeof p.detail!=='string'||typeof p.mesh!=='string'||typeof p.data!=='string')throw Error('Invalid paint patch');
            const patch={detail:p.detail,mesh:p.mesh,data:p.data},points=decodePatch(patch);
            if(points.some(a=>!validAnchor(a,kit))) {if(!sameAsset)continue;throw Error('Invalid paint surface');}
            count+=points.length;patches.push(patch);
          }
          total+=count;if(count>MAX_STROKE_POINTS||total>MAX_PAINT_POINTS)throw Error('Too many brush points');strokeIds.add(s.id);
          if(s.masks!==undefined&&(!Array.isArray(s.masks)||s.masks.length>MAX_TAPES))throw Error('Invalid stroke masking');
          const masks=Array.isArray(s.masks)?(sameAsset?s.masks.map(m=>{if(!validTape(m,kit))throw Error('Invalid stroke masking');return copyTape(m);}):s.masks.filter(m=>validTape(m,kit)).map(copyTape)):undefined;
          if(patches.length)migratedStrokes.push({id:s.id,mode:s.mode as FinishMode,color:s.color,opacity:s.opacity,radius:s.radius,brush:s.brush as PaintStroke['brush'],patches,...(masks?{masks}:{})});
        }
        customization.strokes=migratedStrokes;
      }
      if(c.masked!==undefined) {
        if(!Array.isArray(c.masked)||new Set(c.masked).size!==c.masked.length)throw Error('Invalid masked parts');
        const masked:string[]=[];
        for(const k of c.masked) {
          if(typeof k!=='string')throw Error('Invalid masked parts');
          const [m,id]=k.split(':');
          if(!MODES.includes(m as FinishMode))throw Error('Invalid masked parts');
          if(!details.has(id)){if(!sameAsset&&/^[A-F]0[1-9]_\d{3}$/.test(id))continue;throw Error('Invalid masked parts');}
          masked.push(k);
        }
        customization.masked=masked;
      }
      if(c.tapes!==undefined) {
        if(!Array.isArray(c.tapes)||c.tapes.length>MAX_TAPES*MODES.length)throw Error('Invalid tape');
        const tapes=[];
        for(const t of c.tapes) {
          if(!record(t)||!MODES.includes(t.mode as FinishMode))throw Error('Invalid tape');
          const tapeMode=t.mode as FinishMode;
          if(!validTape(t,kit)){if(!sameAsset)continue;throw Error('Invalid tape');}
          tapes.push({...copyTape(t),mode:tapeMode});
        }
        customization.tapes=tapes;
      }
      for(const m of MODES) {if(typeof c.presets[m]!=='string'||c.presets[m].length>80)throw Error('Invalid preset');customization.presets[m]=c.presets[m];}
      const ids=new Set<string>();let imageCount=0;
      const decals:Decal[]=[];
      for(const d of c.decals) {
        if(!record(d)||typeof d.id!=='string'||!d.id||d.id.length>80||ids.has(d.id)||!MODES.includes(d.mode as FinishMode)||!(DECAL_TARGETS.some(t=>t.id===d.target)||d.target==='surface')||!DECAL_KINDS.includes(d.kind as Decal['kind'])||typeof d.text!=='string'||!/^[A-Za-z0-9 -]{0,12}$/.test(d.text)||typeof d.color!=='string'||!/^#[0-9a-f]{6}$/i.test(d.color))throw Error('Invalid decal');
        if(d.image!==undefined&&(!validDecalImage(d.image)||++imageCount>MAX_IMAGE_DECALS))throw Error('Invalid decal image');
        for(const [key,min,max] of [['x',-.4,.4],['y',-.4,.4],['size',.2,1.5],['rotation',-180,180]] as const) if(typeof d[key]!=='number'||!Number.isFinite(d[key])||d[key]<min||d[key]>max)throw Error('Invalid decal transform');
        if(d.target==='surface') {
          if(typeof d.surfaceSize!=='number'||!Number.isFinite(d.surfaceSize)||d.surfaceSize<.04||d.surfaceSize>1)throw Error('Invalid free decal anchor');
          if(!validAnchor(d.anchor,kit)){if(!sameAsset)continue;throw Error('Invalid free decal anchor');}
        }
        ids.add(d.id);decals.push({id:d.id,mode:d.mode,target:d.target,kind:d.kind,text:d.text,color:d.color,x:d.x,y:d.y,size:d.size,rotation:d.rotation,...(d.image?{image:d.image}:{}),...(d.target==='surface'?{anchor:structuredClone(d.anchor),surfaceSize:d.surfaceSize}:{})} as Decal);
      }
      customization.decals=decals;
      if(c.attachments!==undefined) {
        if(!Array.isArray(c.attachments)||c.attachments.length>ATTACHMENTS.length||new Set(c.attachments).size!==c.attachments.length||c.attachments.some(id=>typeof id!=='string'||!ATTACHMENTS.some(a=>a.id===id)))throw Error('Invalid attachments');
        customization.attachments=[...c.attachments] as AttachmentId[];
      }
      if(c.attachmentPositions!==undefined) {
        if(!record(c.attachmentPositions)||Object.keys(c.attachmentPositions).length>ATTACHMENTS.length)throw Error('Invalid attachment positions');
        for(const [id,value] of Object.entries(c.attachmentPositions)) {
          if(!ATTACHMENTS.some(a=>a.id===id)||!record(value))throw Error('Invalid attachment position');
          if(!validAnchor(value.anchor,kit)){if(!sameAsset)continue;throw Error('Invalid attachment anchor');}
          if(typeof value.rotation!=='number'||!Number.isFinite(value.rotation)||Math.abs(value.rotation)>180||typeof value.size!=='number'||!Number.isFinite(value.size)||value.size<.5||value.size>1.5)throw Error('Invalid attachment transform');
          customization.attachmentPositions[id as AttachmentId]=structuredClone(value) as AttachmentPlacement;
        }
      }
      ids.clear();
      customization.savedThemes=c.savedThemes.map(t=>{
        if(!record(t)||typeof t.id!=='string'||!/^user-[a-z0-9-]{1,70}$/i.test(t.id)||ids.has(t.id)||typeof t.name!=='string'||!t.name.trim()||t.name.length>40)throw Error('Invalid saved theme');
        ids.add(t.id);return {id:t.id,name:t.name,colors:readColors(t.colors)};
      });
    }
    const s: Snapshot = { assembled, assembly, colors, pose: v.pose as Pose, mode:mode as FinishMode, expertColors, finishes, customization };
    if (s.pose === "siege" && !complete(s, kit)) throw Error("Incomplete siege pose");
    // Static model revisions keep assembly, paint and history while using a supported pose.
    if (kit.supportedPoses && !kit.supportedPoses.includes(s.pose)) s.pose = kit.supportedPoses[0];
    return s;
  };
  if (!record(value.checkpoint) || !Array.isArray(value.checkpoint.past) || !Array.isArray(value.checkpoint.future) || value.checkpoint.past.length > HISTORY_LIMIT || value.checkpoint.future.length > HISTORY_LIMIT) throw Error("Invalid history");
  return { ...fresh(kit), ...read(value), checkpoint: { past: value.checkpoint.past.map(read), future: value.checkpoint.future.map(read) } };
}
