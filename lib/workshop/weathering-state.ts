export type Weathering = {panel:number;wear:number;dust:number;rust:number;soot:number};
export const CLEAN_WEATHERING:Weathering={panel:0,wear:0,dust:0,rust:0,soot:0};
export const WEATHERING_KEYS=['panel','wear','dust','rust','soot'] as const;
export type WeatheringPreview={context:string;selected:string;detail:string;scope:string;slot:string;symmetric:boolean;effects:Weathering};
export function weatheringContext(mode:string,selected:string,detail:string,scope:string,slot:string,symmetric:boolean){return JSON.stringify([mode,selected,detail,scope,slot,symmetric]);}
/** Lift low/mid settings without changing saved percentages or the clean endpoint. */
export function weatheringResponse(value:Weathering):Weathering {
  return Object.fromEntries(WEATHERING_KEYS.map(k=>[k,Math.pow(Math.max(0,Math.min(1,value[k])),.60)])) as Weathering;
}
export const WEATHERING_PRESETS=[
  {id:'clean',ko:'추가 효과 없음',en:'No added weathering',value:CLEAN_WEATHERING},
  {id:'field',ko:'실전 운용',en:'Field service',value:{panel:.50,wear:.45,dust:.35,rust:.10,soot:.18}},
  {id:'desert',ko:'사막 먼지',en:'Desert dust',value:{panel:.35,wear:.30,dust:.75,rust:0,soot:.08}},
  {id:'aged',ko:'장기 방치',en:'Long storage',value:{panel:.55,wear:.45,dust:.40,rust:.75,soot:.18}},
  {id:'exhaust',ko:'배기 그을음',en:'Exhaust soot',value:{panel:.30,wear:.15,dust:.08,rust:.15,soot:.85}},
];
