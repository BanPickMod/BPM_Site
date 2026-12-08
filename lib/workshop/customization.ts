import type { FinishMode, Kit, Project, Snapshot, SurfaceFinish } from './project.ts';
import {CLEAN_WEATHERING,WEATHERING_KEYS,type Weathering,type WeatheringPreview} from './weathering-state.ts';
import type {SurfaceAnchor,PaintStroke,TapePiece} from './surface-state.ts';
import type {AttachmentId,AttachmentPlacement} from './attachment-catalog.ts';

export const MODES = ['normal','hard','expert'] as const;
export type DecalKind = 'number'|'shield'|'star'|'chevron'|'kills'|'wings'|'gear'|'crosshair'|'laurel'|'hazard';
export const DECAL_KINDS: DecalKind[]=['number','shield','star','chevron','kills','wings','gear','crosshair','laurel','hazard'];
export type Decal = {id:string; mode:FinishMode; target:string; kind:DecalKind; text:string; color:string; x:number; y:number; size:number; rotation:number;anchor?:SurfaceAnchor;surfaceSize?:number;image?:string};
export const DECAL_TARGETS = [
  {id:'hatch',ko:'포탑 상부',en:'Turret roof',group:'F02',label:'hatch red identification plate',side:0,normal:[0,1,0],width:.23,height:.30},
  {id:'front-left',ko:'좌전방 궤도 장갑',en:'Front left armor',group:'C01',label:'front fender red armor deck',side:-1,normal:[0,1,0],width:.42,height:.64},
  {id:'front-right',ko:'우전방 궤도 장갑',en:'Front right armor',group:'C02',label:'front fender red armor deck',side:1,normal:[0,1,0],width:.42,height:.64},
  {id:'rear-left',ko:'좌후방 궤도 장갑',en:'Rear left armor',group:'C03',label:'rear fender red armor deck',side:-1,normal:[0,1,0],width:.42,height:.64},
  {id:'rear-right',ko:'우후방 궤도 장갑',en:'Rear right armor',group:'C04',label:'rear fender red armor deck',side:1,normal:[0,1,0],width:.42,height:.64},
  {id:'turret-left',ko:'포탑 좌측',en:'Turret left',group:'D02',label:'turret bustle side red panel',side:-1,normal:[-1,0,0],width:.40,height:.17},
  {id:'turret-right',ko:'포탑 우측',en:'Turret right',group:'D02',label:'turret bustle side red panel',side:1,normal:[1,0,0],width:.40,height:.17},
];
export const PRESETS = [
  {id:'dominion',ko:'자치령 · 레드/스틸',en:'Dominion · red / steel',armor:'#777e83',accent:'#963b32',steel:'#929ba1',dark:'#252b30',warning:'#bd963f',light:'#ffc879'},
  {id:'raiders',ko:'레이너 · 블루/건메탈',en:'Raiders · blue / gunmetal',armor:'#465d73',accent:'#315d88',steel:'#87949c',dark:'#202a32',warning:'#c5a665',light:'#80d7ff'},
  {id:'umojan',ko:'우모자 · 화이트/시안',en:'Umojan · white / cyan',armor:'#d6dedc',accent:'#399ba9',steel:'#9aaeb4',dark:'#394c55',warning:'#ddbd61',light:'#89f0ed'},
  {id:'industrial',ko:'산업용 · 옐로/차콜',en:'Industrial · yellow / charcoal',armor:'#a99753',accent:'#c79532',steel:'#8c9089',dark:'#323530',warning:'#f0cc56',light:'#ffdc93'},
  {id:'desert',ko:'사막 배색',en:'Desert colors',armor:'#b8a27d',accent:'#8d6b49',steel:'#9d9787',dark:'#443e34',warning:'#d3b770',light:'#ffcf8a'},
  {id:'snow',ko:'설원 배색',en:'Snow colors',armor:'#d3dce0',accent:'#849aab',steel:'#b2bec5',dark:'#3a4854',warning:'#c8b572',light:'#a8e6ff'},
];
export type Customization = {hardColors:Record<string,string>; detailColors:Record<string,string>; weathering:Record<string,Weathering>; strokes:PaintStroke[];presets:Record<FinishMode,string>; decals:Decal[]; attachments:AttachmentId[]; attachmentPositions:Partial<Record<AttachmentId,AttachmentPlacement>>; savedThemes:{id:string;name:string;colors:Record<string,string>}[]; masked:string[]; tapes:(TapePiece&{mode:FinishMode})[]};
export function emptyCustomization():Customization {return {hardColors:{},detailColors:{},weathering:{},strokes:[],presets:{normal:'factory',hard:'primer',expert:'plastic'},decals:[],attachments:[],attachmentPositions:{},savedThemes:[],masked:[],tapes:[]};}
export function modeColors(p:Snapshot) {return p.mode==='expert'?p.expertColors:p.mode==='hard'?p.customization.hardColors:p.colors;}
export function withColors(p:Snapshot,colors:Record<string,string>):Snapshot {
  return p.mode==='expert'?{...p,expertColors:colors}:p.mode==='hard'?{...p,customization:{...p.customization,hardColors:colors}}:{...p,colors};
}
export function paintTargets(kit:Kit,selected:string,detail:string,scope:string,symmetric:boolean) {
  const part=kit.parts.find(p=>p.id===selected); if(!part)return [];
  if(scope==='detail') {
    const d=kit.details?.find(d=>d.id===detail&&d.group===selected); if(!d)return [];
    const result=[d];
    if(symmetric&&part.symmetry) {
      const peers=kit.details!.filter(x=>x.group===selected&&x.label===d.label);
      const opposite=kit.details!.filter(x=>x.group===part.symmetry&&x.label===d.label)[peers.findIndex(x=>x.id===d.id)];
      if(opposite)result.push(opposite);
    } else if(symmetric&&selected==='D02') {
      const pair=kit.details!.filter(x=>x.group===selected&&x.label===d.label);
      if(pair.length===2)result.push(pair.find(x=>x.id!==d.id)!);
    }
    return result;
  }
  return kit.parts.filter(p=>scope==='all'||scope==='group'&&p.id[0]===selected[0]||p.id===selected||symmetric&&p.id===part.symmetry);
}
export function paintSelection(p:Project,kit:Kit,selected:string,detail:string,scope:string,symmetric:boolean,slot:string,color?:string,finish?:SurfaceFinish,reset=false):Snapshot {
  let next:Snapshot={...p,customization:{...p.customization,detailColors:{...p.customization.detailColors},weathering:{...p.customization.weathering}},finishes:{...p.finishes}};
  const colors={...modeColors(p)};
  for(const target of paintTargets(kit,selected,detail,scope,symmetric)) for(const key of target.slots) {
    if(slot!=='all'&&key!==slot)continue;
    const paintKey=`${target.id}:${key}`,id=`${p.mode}:${paintKey}`;
    if(reset) {
      delete next.finishes[id];
      delete next.customization.weathering[id];
      if(scope==='detail')delete next.customization.detailColors[id];
      else {
        delete colors[paintKey];
        for(const d of kit.details??[]) if(d.group===target.id&&d.slots.includes(key)) {
          delete next.customization.detailColors[`${p.mode}:${d.id}:${key}`];delete next.finishes[`${p.mode}:${d.id}:${key}`];
          delete next.customization.weathering[`${p.mode}:${d.id}:${key}`];
        }
      }
    }
    else {if(color){if(scope==='detail')next.customization.detailColors[id]=color;else colors[paintKey]=color;} if(finish)next.finishes[id]={...finish};}
  }
  next=withColors(next,colors);return next;
}
export function weatheringSelection(p:Project,kit:Kit,selected:string,detail:string,scope:string,symmetric:boolean,slot:string,effects:Weathering,reset=false):Snapshot {
  const weathering={...p.customization.weathering};
  for(const target of paintTargets(kit,selected,detail,scope,symmetric))for(const key of target.slots) {
    if(slot!=='all'&&slot!==key)continue;
    const inherited='group' in target?weathering[`${p.mode}:${target.group}:${key}`]??CLEAN_WEATHERING:CLEAN_WEATHERING;
    const id=`${p.mode}:${target.id}:${key}`;
    if(WEATHERING_KEYS.every(k=>effects[k]===0&&inherited[k]===0))delete weathering[id];
    else weathering[id]={...effects};
    if(reset&&scope!=='detail')for(const d of kit.details??[]) if(d.group===target.id&&d.slots.includes(key))delete weathering[`${p.mode}:${d.id}:${key}`];
  }
  return {...p,customization:{...p.customization,weathering}};
}
export function applyPreset(p:Snapshot,kit:Kit,id:string):Snapshot {
  const preset=PRESETS.find(x=>x.id===id),saved=p.customization.savedThemes.find(x=>x.id===id);
  if(!preset&&!saved)return p;
  const colors:Record<string,string>=saved?{...saved.colors}:{};
  if(preset) for(const part of kit.parts) for(const slot of part.slots) {
    const color=(preset as unknown as Record<string,string>)[slot];if(color)colors[`${part.id}:${slot}`]=color;
  }
  return {...withColors(p,colors),customization:{...withColors(p,colors).customization,presets:{...p.customization.presets,[p.mode]:id}}};
}
/** Temporary render state. Never commits history or mutates the saved project. */
export function previewWeathering(p:Project,kit:Kit,preview:WeatheringPreview|undefined,context:string):Project {
  if(!preview||preview.context!==context)return p;
  return {...p,...weatheringSelection(p,kit,preview.selected,preview.detail,preview.scope,preview.symmetric,preview.slot,preview.effects)};
}
