"use client";
import type {Project} from '@/lib/workshop/project';
import {DECAL_KINDS,type Decal} from '@/lib/workshop/customization';
import {paintPointCount,MAX_PAINT_POINTS,type SurfaceOptions,type SurfaceTool} from '@/lib/workshop/surface-state';
import {keyLabel,type Bindings} from '@/lib/workshop/keys';
import styles from './workshop.module.css';

export type Layers={strokes:boolean;decals:boolean;weathering:boolean};
export type Coat='matte'|'semi'|'gloss';

export function SurfaceTools({options,onOptions,color,onColor,project,disabled,lang,selected,onDecal,recent,keys,layers,onLayers,onCompare,onSurfacer,onCoat,onWeathering,onUndoStroke,onPeel}:{options:SurfaceOptions;onOptions:(v:SurfaceOptions)=>void;color:string;onColor:(v:string)=>void;project:Project;disabled:boolean;lang:string;selected:string;onDecal:(d:Decal)=>void;recent:string[];keys:Bindings;layers:Layers;onLayers:(l:Layers)=>void;onCompare:(on:boolean)=>void;onSurfacer:()=>void;onCoat:(c:Coat)=>void;onWeathering:()=>void;onUndoStroke:(id:string)=>void;onPeel:()=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const decal=project.customization.decals.find(d=>d.id===selected&&d.mode===project.mode&&d.anchor);
  const strokes=project.customization.strokes.filter(s=>s.mode===project.mode);
  const tools:[Exclude<SurfaceTool,'attachment'>,string,string][]=[['orbit','✥',t('시점 돌리기','Orbit')],['brush','🖌',t('붓·에어브러시','Brush')],['fill','▣',t('부품 채우기','Fill')],['pick','◉',t('스포이드','Eyedropper')],['mask','▤',t('마스킹 테이프','Masking')],['erase','⌫',t('지우기','Erase')],['decal','★',t('데칼','Decal')]];
  const taped=project.customization.masked.filter(k=>k.startsWith(`${project.mode}:`)).length+project.customization.tapes.filter(p=>p.mode===project.mode).length;
  const use=(tool:SurfaceTool,extra:Partial<SurfaceOptions>={})=>onOptions({...options,...extra,tool});
  const weathered=Object.keys(project.customization.weathering).some(k=>k.startsWith(`${project.mode}:`));
  const primed=Object.keys(project.mode==='hard'?project.customization.hardColors:project.expertColors).length>0;
  const steps:[string,boolean,()=>void][]=[
    [t('서페이서 뿌리기 (전체 밑바탕)','Spray surfacer (whole model)'),primed,onSurfacer],
    [t('밑색 에어브러시','Airbrush base colour'),strokes.some(s=>s.brush==='soft'),()=>use('brush',{brush:'soft',radius:.18,opacity:.45})],
    [t('마스킹 테이프 붙이기','Apply masking tape'),taped>0,()=>use('mask')],
    [t('세필로 부분 도색','Detail with a fine brush'),strokes.some(s=>s.brush==='round'),()=>use('brush',{brush:'round',radius:.025,opacity:1})],
    [t('테이프 떼고 데칼 붙이기','Peel tape, apply decals'),project.customization.decals.some(d=>d.mode===project.mode),()=>{onPeel();use('decal');}],
    [t('먹선·웨더링','Panel lining & weathering'),weathered,onWeathering],
  ];
  return <fieldset disabled={disabled}><legend>{t('3D 직접 도색','Paint directly in 3D')}</legend>
    <details className={styles.fine}><summary>{t('도색 공정 (실제 모형 순서)','Painting process')}</summary>
      <ol className={styles.process}>{steps.map(([label,done,run])=><li key={label}><button onClick={run}><span aria-hidden>{done?'✓':'○'}</span>{label}<span className={styles.srOnly}>{done?t(' 완료',' done'):''}</span></button></li>)}
        <li><div className={styles.buttons}><span>{t('마감 코트','Top coat')}</span><button onClick={()=>onCoat('matte')}>{t('무광','Matte')}</button><button onClick={()=>onCoat('semi')}>{t('반광','Satin')}</button><button onClick={()=>onCoat('gloss')}>{t('유광','Gloss')}</button></div></li>
      </ol>
    </details>
    <div className={styles.toolgrid} role="group" aria-label={t('도색 도구','Paint tools')}>{tools.map(([tool,icon,name])=><button key={tool} aria-pressed={options.tool===tool} title={`${name} (${keyLabel(keys[tool])})`} onClick={()=>use(tool)}><span aria-hidden>{icon}</span>{name}<kbd>{keyLabel(keys[tool])}</kbd></button>)}</div>
    {(options.tool==='brush'||options.tool==='fill'||options.tool==='pick'||options.tool==='decal')&&<>
      <label>{t('도구 색상','Tool color')}<input type="color" value={color} onChange={e=>onColor(e.target.value)}/></label>
      {recent.length>0&&<div className={styles.swatches} role="group" aria-label={t('최근 사용한 색','Recent colours')}>{recent.map(c=><button key={c} title={c} aria-label={c} aria-pressed={c===color} style={{background:c}} onClick={()=>onColor(c)}/>)}</div>}
    </>}
    {options.tool==='brush'&&<>
      <div className={styles.buttons}><button onClick={()=>use('brush',{brush:'round',radius:.015,opacity:1})}>{t('세필','Fine')}</button><button onClick={()=>use('brush',{brush:'round',radius:.07,opacity:.95})}>{t('평붓','Flat')}</button><button onClick={()=>use('brush',{brush:'soft',radius:.18,opacity:.45})}>{t('에어브러시','Airbrush')}</button></div>
      <label>{t('붓 끝','Brush tip')}<select value={options.brush} onChange={e=>onOptions({...options,brush:e.target.value as SurfaceOptions['brush']})}><option value="round">{t('원형 붓','Round')}</option><option value="soft">{t('부드러운 에어브러시','Soft airbrush')}</option></select></label>
      <label>{t('붓 크기','Brush size')} · {Math.round(options.radius*1000)} ({keyLabel(keys.smaller)} / {keyLabel(keys.larger)})<input type="range" min=".01" max=".25" step=".005" value={options.radius} onChange={e=>onOptions({...options,radius:Number(e.target.value)})}/></label>
      <label>{t('불투명도 (에어브러시는 겹쳐 뿌리기)','Opacity (layer airbrush passes)')} · {Math.round(options.opacity*100)}%<input type="range" min=".1" max="1" step=".05" value={options.opacity} onChange={e=>onOptions({...options,opacity:Number(e.target.value)})}/></label>
    </>}
    {options.tool==='decal'&&<>
      <label>{t('새 데칼 문양','New decal design')}<select value={options.kind} onChange={e=>onOptions({...options,kind:e.target.value as Decal['kind']})}>{DECAL_KINDS.map(k=><option value={k} key={k}>{({number:t('번호·문자','Number / text'),shield:t('방패','Shield'),star:t('별','Star'),chevron:t('경고 빗금','Warning stripes'),kills:t('격파 표식','Kill marks'),wings:t('날개 휘장','Winged insignia'),gear:t('기어 휘장','Gear insignia'),crosshair:t('조준 원형','Target reticle'),laurel:t('월계 휘장','Laurel wreath'),hazard:t('위험 경고','Hazard warning')})[k]}</option>)}</select></label>
      {options.kind==='number'&&<input aria-label={t('새 데칼 문자','New decal text')} maxLength={12} value={options.text} onChange={e=>onOptions({...options,text:e.target.value.replace(/[^A-Za-z0-9 -]/g,'')})}/>}
      <label>{t('새 데칼 크기','New decal size')}<input type="range" min=".04" max="1" step=".01" value={options.decalSize} onChange={e=>onOptions({...options,decalSize:Number(e.target.value)})}/></label>
      <label>{t('새 데칼 회전','New decal rotation')} · {options.rotation}°<input type="range" min="-180" max="180" step="5" value={options.rotation} onChange={e=>onOptions({...options,rotation:Number(e.target.value)})}/></label>
      {decal&&<><p>{t('선택한 3D 데칼','Selected surface decal')}</p><div className={styles.buttons}><button onClick={()=>onDecal({...decal,rotation:decal.rotation>=165?-180:decal.rotation+15})}>{t('15° 회전','Turn 15°')}</button><button onClick={()=>onDecal({...decal,size:Math.max(.2,decal.size-.1)})}>{t('축소','Smaller')}</button><button onClick={()=>onDecal({...decal,size:Math.min(1.5,decal.size+.1)})}>{t('확대','Larger')}</button><button onClick={()=>onDecal({...decal,color})}>{t('현재 색상 적용','Apply tool color')}</button></div></>}
    </>}
    {options.tool==='mask'&&<>
      <label>{t('테이프 모양','Tape shape')}<select value={options.maskShape} onChange={e=>onOptions({...options,maskShape:e.target.value as SurfaceOptions['maskShape']})}><option value="part">{t('부품 전체 감싸기','Wrap whole part')}</option><option value="strip">{t('직선 테이프 조각','Straight strip')}</option></select></label>
      {options.maskShape==='strip'&&<>
        <label>{t('테이프 폭','Tape width')} · {Math.round(options.tapeWidth*1000)}<input type="range" min=".02" max=".4" step=".01" value={options.tapeWidth} onChange={e=>onOptions({...options,tapeWidth:Number(e.target.value)})}/></label>
        <label>{t('테이프 길이','Tape length')} · {Math.round(options.tapeLength*1000)}<input type="range" min=".05" max="1" step=".05" value={options.tapeLength} onChange={e=>onOptions({...options,tapeLength:Number(e.target.value)})}/></label>
        <label>{t('테이프 각도','Tape angle')} · {options.tapeAngle}°<input type="range" min="-180" max="180" step="5" value={options.tapeAngle} onChange={e=>onOptions({...options,tapeAngle:Number(e.target.value)})}/></label>
      </>}
    </>}
    {taped>0&&<div className={styles.buttons}><span>{t(`테이프 ${taped}곳`,`${taped} taped`)}</span><button onClick={onPeel}>{t('모두 떼기','Peel all')}</button></div>}
    <p className={styles.note}>{({
      orbit:t('드래그로 시점을 돌리고 부품을 선택합니다.','Drag to orbit and click to select parts.'),
      brush:t('조립한 표면을 클릭·드래그하세요. 원 안이 칠해집니다. 한 번의 드래그는 한 번에 되돌립니다.','Click and drag assembled surfaces. The ring shows the dab. One drag is one undo.'),
      fill:t('클릭한 세부 부품의 재질을 한 색으로 칠합니다.','Click to fill that part’s material.'),
      pick:t('표면을 클릭하면 그 부품의 바탕색을 가져옵니다.','Click a surface to take its base colour.'),
      mask:t('클릭해 붙이고, 붙인 테이프를 다시 클릭해 뗍니다. 부품 감싸기는 붓과 채우기를 모두 막고, 직선 조각은 붓과 에어브러시만 테이프 선에서 잘라냅니다.','Click to tape, click tape again to peel. A wrapped part blocks brush and fill; a strip trims brush and airbrush along its edges.'),
      erase:t('붓 자국은 획 전체, 데칼은 하나를 지웁니다.','Removes a whole stroke or one decal.'),
      decal:t('표면을 클릭해 붙이고 드래그해 위치를 잡으세요. Esc로 취소합니다.','Click to place, drag to position. Esc cancels.'),
      attachment:t('선택형 장착품을 클릭·드래그로 놓습니다. Esc로 취소합니다.','Click and drag to place the selected accessory. Esc cancels.'),
    })[options.tool]}</p>
    <button onPointerDown={()=>onCompare(true)} onPointerUp={()=>onCompare(false)} onPointerLeave={()=>onCompare(false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter')onCompare(true);}} onKeyUp={()=>onCompare(false)} onBlur={()=>onCompare(false)}>{t('누르고 있으면 도색 전 모습','Hold to see it unpainted')}</button>
    <details className={styles.fine}><summary>{t('도색 레이어','Paint layers')}</summary>
      {([['strokes',t('붓 자국','Brush strokes')],['decals',t('데칼','Decals')],['weathering',t('먹선·웨더링','Weathering')]] as const).map(([key,label])=><label key={key} className={styles.check}><input type="checkbox" checked={layers[key]} onChange={e=>onLayers({...layers,[key]:e.target.checked})}/>{label} {t('보이기','visible')}</label>)}
      <ul className={styles.layers}>{strokes.slice(-8).reverse().map((s,i)=><li key={s.id}><span className={styles.chip} style={{background:s.color}} aria-hidden/><span>{strokes.length-i}. {s.brush==='soft'?t('에어브러시','Airbrush'):t('붓','Brush')} · {s.color}</span><button onClick={()=>onUndoStroke(s.id)}>{t('삭제','Delete')}</button></li>)}</ul>
      <p className={styles.note}>{t('붓 레이어','Brush layer')} {project.customization.strokes.length}/160 · {paintPointCount(project.customization.strokes)}/{MAX_PAINT_POINTS}. {t('보이기 설정은 화면에만 적용됩니다.','Visibility only affects the view.')}</p>
    </details>
  </fieldset>;
}
