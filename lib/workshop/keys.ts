/** Rebindable single-key shortcuts. Undo/redo and Escape stay fixed. */
export const ACTIONS=[
  ['moveForward','w','앞으로 이동','Move forward'],['moveLeft','a','왼쪽 이동','Move left'],['moveBack','s','뒤로 이동','Move back'],['moveRight','d','오른쪽 이동','Move right'],
  ['orbit','v','시점 돌리기','Orbit'],['brush','b','붓','Brush'],['fill','f','채우기','Fill'],['pick','i','스포이드','Eyedropper'],['mask','m','마스킹','Masking'],['erase','e','지우기','Erase'],['decal','c','데칼','Decal'],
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
    // Preferences saved before the movement keys existed may already use W, A, S or D.
    for(const [added,key] of ACTIONS){
      if(!added.startsWith('move')||usable(saved[added]))continue;
      for(const [id,fallback] of ACTIONS){
        if(id===added||!usable(saved[id])||result[id]!==key)continue;
        const taken=new Set(Object.values(result));
        result[id]=[fallback,...'cknopqu'].find(k=>!taken.has(k))??fallback;
      }
    }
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
/** Camera direction from the held movement actions: x is right, z is forward. */
export function moveVector(held:Iterable<Action>):[number,number] {
  const on=new Set(held);
  return [Number(on.has('moveRight'))-Number(on.has('moveLeft')),Number(on.has('moveForward'))-Number(on.has('moveBack'))];
}
export function keyLabel(key:string) {return key.toUpperCase();}
