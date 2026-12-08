/** Rebindable single-key shortcuts. Undo/redo and Escape stay fixed. */
export const ACTIONS=[
  ['orbit','v','시점 돌리기','Orbit'],['brush','b','붓','Brush'],['fill','f','채우기','Fill'],['pick','i','스포이드','Eyedropper'],['mask','m','마스킹','Masking'],['erase','e','지우기','Erase'],['decal','d','데칼','Decal'],
  ['smaller','[','붓 작게','Smaller brush'],['larger',']','붓 크게','Larger brush'],
  ['turnX','x','부품 X축 회전','Turn part X'],['turnY','y','부품 Y축 회전','Turn part Y'],['turnZ','z','부품 Z축 회전','Turn part Z'],['rings','r','회전 고리','Rotation rings'],
  ['drive','g','주행 시작·정지','Drive on/off'],['fire','j','발사','Fire'],
  ['turretLeft',',','포탑 왼쪽','Turret left'],['turretRight','.','포탑 오른쪽','Turret right'],
  ['hint','h','다음 힌트','Next hint'],['xray','t','투시 보기','X-ray'],['help','?','도움말','Help'],
] as const;
export type Action=typeof ACTIONS[number][0];
export type Bindings=Record<Action,string>;
export const KEY_STORAGE='bpm.workshop.keys';

export function defaultBindings():Bindings {return Object.fromEntries(ACTIONS.map(([id,key])=>[id,key])) as Bindings;}
const usable=(key:unknown):key is string=>typeof key==='string'&&key.length===1&&key!==' ';
export function parseBindings(text:string|null):Bindings {
  const result=defaultBindings();
  try {
    const saved=JSON.parse(text??'') as Partial<Bindings>;
    for(const [id] of ACTIONS)if(usable(saved[id]))result[id]=saved[id]!.toLowerCase();
  } catch { /* A damaged preference falls back to the defaults. */ }
  return result;
}
/** Giving a key to one action takes it from the other by swapping. */
export function rebind(bindings:Bindings,action:Action,key:string):Bindings {
  if(!usable(key))return bindings;
  const next={...bindings},wanted=key.toLowerCase();
  const other=ACTIONS.find(([id])=>id!==action&&next[id]===wanted)?.[0];
  if(other)next[other]=next[action];
  next[action]=wanted;return next;
}
export function actionFor(bindings:Bindings,key:string):Action|undefined {return ACTIONS.find(([id])=>bindings[id]===key.toLowerCase())?.[0];}
export function keyLabel(key:string) {return key.toUpperCase();}
