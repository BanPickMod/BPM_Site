import type {FinishMode,Kit} from './project.ts';
import type {Decal,DecalKind} from './customization.ts';
import type {AttachmentId,AttachmentPlacement} from './attachment-catalog.ts';
export type SurfaceAnchor={detail:string;mesh:string;point:number[];normal:number[]};
export type PaintPatch={detail:string;mesh:string;data:string};
/** A straight strip of masking tape laid on one detail part. */
export type TapePiece={id:string;anchor:SurfaceAnchor;width:number;length:number;rotation:number};
export type PaintStroke={id:string;mode:FinishMode;color:string;opacity:number;radius:number;brush:'round'|'soft';patches:PaintPatch[];masks?:TapePiece[]};
export type LiveStroke=Omit<PaintStroke,'patches'>&{points:SurfaceAnchor[]};
export type SurfaceTool='orbit'|'brush'|'fill'|'erase'|'decal'|'attachment'|'pick'|'mask';
export type SurfaceOptions={tool:SurfaceTool;radius:number;opacity:number;brush:'round'|'soft';kind:DecalKind;text:string;image?:string;decalSize:number;rotation:number;attachmentId:AttachmentId;maskShape:'part'|'strip';tapeWidth:number;tapeLength:number;tapeAngle:number};
export const DEFAULT_SURFACE:SurfaceOptions={tool:'orbit',radius:.06,opacity:.85,brush:'round',kind:'shield',text:'54',decalSize:.30,rotation:0,attachmentId:'searchlight',maskShape:'part',tapeWidth:.08,tapeLength:.4,tapeAngle:0};
export type SurfaceAction={type:'stroke';stroke:LiveStroke}|{type:'fill';anchor:SurfaceAnchor;color:string;symmetric:boolean}|{type:'decal';decal:Decal}|{type:'attachment';id:AttachmentId;placement:AttachmentPlacement}|{type:'erase';stroke?:string;decal?:string}|{type:'selectDecal';id:string}|{type:'pick';color:string}|{type:'mask';detail:string}|{type:'tape';tape:TapePiece}|{type:'untape';id:string}|{type:'peel'};
export const MAX_TAPES=24;
export const MAX_STROKES=160,MAX_STROKE_POINTS=256,MAX_PAINT_POINTS=8192;
export function validAnchor(value:unknown,kit:Kit):value is SurfaceAnchor {
  if(!value||typeof value!=='object')return false;
  const a=value as SurfaceAnchor,d=kit.details?.find(d=>d.id===a.detail);
  return !!d&&typeof a.mesh==='string'&&a.mesh.length<128&&d.slots.some(s=>a.mesh.startsWith(`${d.id}__${s}_`))&&/^[A-Za-z0-9_]+$/.test(a.mesh)&&Array.isArray(a.point)&&a.point.length===3&&a.point.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<8)&&Array.isArray(a.normal)&&a.normal.length===3&&a.normal.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1.001)&&Math.abs(Math.hypot(...a.normal)-1)<.02;
}
export function validTape(value:unknown,kit:Kit):value is TapePiece {
  if(!value||typeof value!=='object')return false;
  const t=value as TapePiece,within=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
  return typeof t.id==='string'&&!!t.id&&t.id.length<=80&&validAnchor(t.anchor,kit)&&within(t.width,.02,.4)&&within(t.length,.05,1)&&within(t.rotation,-180,180);
}
export function copyTape(t:TapePiece):TapePiece {
  return {id:t.id,anchor:{detail:t.anchor.detail,mesh:t.anchor.mesh,point:[...t.anchor.point],normal:[...t.anchor.normal]},width:t.width,length:t.length,rotation:t.rotation};
}
export function encodeStroke(stroke:LiveStroke):PaintStroke {
  const groups=new Map<string,SurfaceAnchor[]>();
  for(const p of stroke.points) {const key=`${p.detail}:${p.mesh}`;const list=groups.get(key)??[];list.push(p);groups.set(key,list);}
  const patches=[...groups.values()].map(points=>{
    const bytes=new Uint8Array(points.length*12),view=new DataView(bytes.buffer);
    points.forEach((p,i)=>{for(let j=0;j<3;j++){view.setInt16(i*12+j*2,Math.max(-32767,Math.min(32767,Math.round(p.point[j]*4096))),true);view.setInt16(i*12+6+j*2,Math.round(p.normal[j]*32767),true);}});
    return {detail:points[0].detail,mesh:points[0].mesh,data:btoa(String.fromCharCode(...bytes))};
  });
  const {points:_,...metadata}=stroke;void _;return {...metadata,patches};
}
export function decodePatch(patch:PaintPatch):SurfaceAnchor[] {
  if(typeof patch.data!=='string'||patch.data.length>4096||!/^[A-Za-z0-9+/]*={0,2}$/.test(patch.data))throw Error('Invalid brush data');
  const raw=atob(patch.data);if(!raw.length||raw.length%12||btoa(raw)!==patch.data)throw Error('Invalid brush encoding');
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
  return Array.from({length:bytes.length/12},(_,i)=>({detail:patch.detail,mesh:patch.mesh,point:[0,1,2].map(j=>view.getInt16(i*12+j*2,true)/4096),normal:[0,1,2].map(j=>view.getInt16(i*12+6+j*2,true)/32767)}));
}
export function paintPointCount(strokes:PaintStroke[]){return strokes.reduce((n,s)=>n+s.patches.reduce((n,p)=>n+p.data.length*3/4/12,0),0);}
