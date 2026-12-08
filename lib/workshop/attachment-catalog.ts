/** Optional cosmetic parts; IDs are persisted in workshop projects. */
import type {SurfaceAnchor} from './surface-state.ts';
export const ATTACHMENTS = [
  {id:'searchlight',ko:'포탑 탐조등',en:'Turret searchlight',group:'D02'},
  {id:'antenna',ko:'장거리 통신 안테나',en:'Long-range antenna',group:'F02'},
  {id:'smoke',ko:'양측 연막탄 발사기',en:'Paired smoke launchers',group:'D02'},
  {id:'spares',ko:'후방 예비 궤도 랙',en:'Rear spare-track rack',group:'A01'},
  {id:'special_armor',ko:'특수부대 강화 포탑 장갑',en:'Special Forces reinforced turret armor',group:'D02'},
  {id:'special_collar',ko:'특수부대 포신 보강 링',en:'Special Forces cannon collar',group:'D04'},
  {id:'mira_spikes',ko:'미라의 약탈단 장갑 가시',en:"Mira's Marauders armor spikes",group:'C01'},
  {id:'mira_cage',ko:'미라의 약탈단 엔진 보호대',en:"Mira's Marauders engine cage",group:'C06'},
] as const;
export type AttachmentId=(typeof ATTACHMENTS)[number]['id'];
export type AttachmentPlacement={anchor:SurfaceAnchor;rotation:number;size:number};
