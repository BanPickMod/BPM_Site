import {paintSelection,DECAL_KINDS} from './customization.ts';
import {ATTACHMENTS} from './attachment-catalog.ts';
import type {Kit,Project,Snapshot} from './project.ts';
import {encodeStroke,validAnchor,validTape,copyTape,paintPointCount,MAX_TAPES,MAX_STROKES,MAX_STROKE_POINTS,MAX_PAINT_POINTS,type SurfaceAction} from './surface-state.ts';

/** A completed gesture produces one snapshot; cancelling never calls this function. */
export function applySurfaceAction(p:Project,kit:Kit,action:SurfaceAction):Snapshot {
  if((p.mode==='normal'&&action.type!=='decal'&&action.type!=='attachment')||action.type==='selectDecal'||action.type==='pick')return p;
  const installed=(a:Parameters<typeof validAnchor>[0])=>validAnchor(a,kit)&&p.assembly.installed.includes(a.detail);
  const customization=structuredClone(p.customization);
  if(action.type==='stroke') {
    const s=action.stroke;
    if(s.mode!==p.mode||!s.points.length||s.points.length>MAX_STROKE_POINTS||!s.points.every(installed)||!/^#[0-9a-f]{6}$/i.test(s.color)||!Number.isFinite(s.radius)||s.radius<.01||s.radius>.25||!Number.isFinite(s.opacity)||s.opacity<.1||s.opacity>1||!['round','soft'].includes(s.brush)||!s.id||s.id.length>80||customization.strokes.some(v=>v.id===s.id))throw Error('Invalid paint stroke');
    if(customization.strokes.length>=MAX_STROKES||paintPointCount(customization.strokes)+s.points.length>MAX_PAINT_POINTS)throw Error('Paint layer is full. Erase a stroke before adding more.');
    // Only tape that can touch this stroke is remembered with it, so peeling later reveals clean plastic.
    const masks=(s.masks??[]).filter(m=>s.points.some(a=>a.detail===m.anchor.detail));
    if(masks.length>MAX_TAPES||!masks.every(m=>validTape(m,kit)))throw Error('Invalid stroke masking');
    const {masks:_,...bare}=s;void _;
    customization.strokes.push(encodeStroke(masks.length?{...bare,masks:masks.map(copyTape)}:bare));
  } else if(action.type==='fill') {
    if(!installed(action.anchor)||!/^#[0-9a-f]{6}$/i.test(action.color))return p;
    const detail=kit.details!.find(d=>d.id===action.anchor.detail)!;
    const slot=detail.slots.find(s=>action.anchor.mesh.startsWith(`${detail.id}__${s}_`));
    return slot?paintSelection(p,kit,detail.group,detail.id,'detail',action.symmetric,slot,action.color):p;
  } else if(action.type==='mask') {
    if(!p.assembly.installed.includes(action.detail))return p;
    const key=`${p.mode}:${action.detail}`;
    customization.masked=customization.masked.includes(key)?customization.masked.filter(k=>k!==key):[...customization.masked,key];
  } else if(action.type==='tape') {
    const tape=action.tape;
    if(!validTape(tape,kit)||!installed(tape.anchor)||customization.tapes.some(t=>t.id===tape.id))throw Error('Invalid tape');
    if(customization.tapes.length>=MAX_TAPES)throw Error('Too much tape (24).');
    customization.tapes.push({...copyTape(tape),mode:p.mode});
  } else if(action.type==='untape') {
    if(!customization.tapes.some(t=>t.id===action.id&&t.mode===p.mode))return p;
    customization.tapes=customization.tapes.filter(t=>t.id!==action.id||t.mode!==p.mode);
  } else if(action.type==='peel') {
    customization.tapes=customization.tapes.filter(t=>t.mode!==p.mode);
    customization.masked=customization.masked.filter(k=>!k.startsWith(`${p.mode}:`));
    if(customization.tapes.length===p.customization.tapes.length&&customization.masked.length===p.customization.masked.length)return p;
  } else if(action.type==='attachment') {
    const {id,placement}=action;
    if(!ATTACHMENTS.some(a=>a.id===id)||!installed(placement.anchor)||!Number.isFinite(placement.rotation)||Math.abs(placement.rotation)>180||!Number.isFinite(placement.size)||placement.size<.5||placement.size>1.5)throw Error('Invalid attachment placement');
    if(!customization.attachments.includes(id))customization.attachments.push(id);
    customization.attachmentPositions[id]=structuredClone(placement);
  } else if(action.type==='decal') {
    const d=action.decal;
    if(d.mode!==p.mode||d.target!=='surface'||!installed(d.anchor)||!/^#[0-9a-f]{6}$/i.test(d.color)||!DECAL_KINDS.includes(d.kind)||!d.id||d.id.length>80||!d.surfaceSize||d.surfaceSize<.04||d.surfaceSize>1||!Number.isFinite(d.rotation)||Math.abs(d.rotation)>180||!Number.isFinite(d.size)||d.size<.2||d.size>1.5)throw Error('Invalid surface decal');
    const previous=customization.decals.find(v=>v.id===d.id);
    if(previous&&previous.mode!==p.mode)return p;
    if(!previous&&customization.decals.length>=48)throw Error('Decal layer is full (48).');
    customization.decals=customization.decals.filter(v=>v.id!==d.id);
    customization.decals.push(structuredClone(d));
  } else {
    customization.strokes=customization.strokes.filter(s=>s.id!==action.stroke||s.mode!==p.mode);
    customization.decals=customization.decals.filter(d=>d.id!==action.decal||d.mode!==p.mode);
    if(customization.strokes.length===p.customization.strokes.length&&customization.decals.length===p.customization.decals.length)return p;
  }
  return {...p,customization};
}
