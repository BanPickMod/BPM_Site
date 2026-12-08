"use client";
import {useState} from 'react';
import type {Kit,Project,Snapshot} from '@/lib/workshop/project';
import {assemblyPlan,stepDone,assemblyReason,prepared,prepareStep,installStep,emptyAssembly,placementError,EMPTY_PLACEMENT,gateCount,type Placement} from '@/lib/workshop/assembly';
import styles from './workshop.module.css';

export function AssemblyPanel({kit,project,group,selected,placement,hint,disabled,lang,onSelect,onGroup,onPlacement,onHint,onAssist,onFocus,onChange}:{kit:Kit;project:Project;group:string;selected:string;placement:Placement;hint:number;disabled:boolean;lang:string;onSelect:(id:string)=>void;onGroup:(id:string)=>void;onPlacement:(p:Placement)=>void;onHint:(n:number)=>void;onAssist:()=>void;onFocus:()=>void;onChange:(p:Snapshot)=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en,plan=assemblyPlan(kit,project.mode),step=plan.find(s=>s.id===selected&&s.group===group);
  const [search,setSearch]=useState(''),[all,setAll]=useState(false),[limit,setLimit]=useState(40),[message,setMessage]=useState(''),[reset,setReset]=useState(false),[assist,setAssist]=useState(false);
  const items=plan.filter(s=>(all||s.group===group)&&`${s.id} ${s.name.ko} ${s.name.en} ${s.runner}`.toLowerCase().includes(search.toLowerCase()));
  const count=plan.filter(s=>stepDone(project,s)).length;
  const reason=step?assemblyReason(project,kit,step):undefined;
  const reasons={done:t('장착 완료','Mounted'),pose:t('전차 모드로 복귀하세요.','Return to tank mode.'),prerequisite:t('설명서의 선행 부품군을 먼저 완성하세요.','Complete the prerequisite modules.'),earlier:t('같은 부품군의 기초 구조 → 기계 기구 → 외장 순서를 확인하세요.','Follow structure → mechanisms → armor within the module.')};
  const bits=step?(project.assembly.gates[step.details[0]]??0):0;
  const cut=!!step&&(project.mode==='hard'?step.details.every(id=>project.assembly.gates[id]===((1<<gateCount(kit.details!.find(d=>d.id===id)!.label))-1)):bits===(1<<step.gates)-1);
  const error=placementError(placement);
  function mount() {
    if(!step)return;
    if(reason){setMessage(reasons[reason]);return;}
    if(!prepared(project,kit,step)){setMessage(project.mode==='expert'?t('모든 게이트를 자른 뒤 샌딩하세요.','Cut every gate, then sand the part.'):t('러너에서 먼저 분리하세요.','Release the part from its runner.'));return;}
    const next=installStep(project,kit,step,placement);
    if(next===project){setMessage(t('위치 또는 방향이 맞지 않습니다. 이동·회전하거나 힌트를 사용하세요.','Position or orientation does not fit. Adjust placement or request a hint.'));return;}
    onChange(next);setMessage('');
  }
  return <>
    <h2>{project.mode==='expert'?t('전문가 정밀 조립','Expert precision assembly'):t('하드 조립 설명서','Hard assembly manual')}</h2>
    <p>{project.mode==='expert'?t('세부 부품을 하나씩 찾아 게이트 절단 → 샌딩 → 직접 정렬 → 장착합니다.','Find each individual part, cut its gates, sand, align and mount it.'):t('소조립 부품을 직접 선택·분리하고 위치와 방향을 맞춥니다.','Select and release each subassembly, then align its position and orientation.')}</p>
    <progress value={count} max={plan.length} aria-label={t('난이도별 조립 진행률','Difficulty assembly progress')}/><div className={styles.counter}>{count} / {plan.length} {t('개별 단계','steps')}</div>
    {count>0&&<p className={styles.note}>{t('다른 난이도에서 조립한 부품도 그대로 이어받습니다. 처음부터 체험하려면 조립 상태만 초기화하세요.','Parts assembled in another difficulty are preserved. Reset assembly progress to start from scratch.')}</p>}
    <button disabled={disabled} onClick={()=>setReset(!reset)}>{t('도색을 보존하고 조립만 다시 시작','Restart assembly, keep paint')}</button>
    {reset&&<div className={styles.guide}><p>{t('모든 난이도가 공유하는 조립·절단·샌딩 상태만 비웁니다. 도색·마감·문양은 유지합니다.','Clears shared assembly, cutting and sanding progress. Keeps all paint, finishes and decals.')}</p><button disabled={disabled} onClick={()=>{onChange({...project,pose:'tank',assembled:[],assembly:emptyAssembly()});onSelect('');setReset(false);}}>{t('조립 상태 초기화','Reset assembly progress')}</button></div>}
    <label>{t('부품군','Module')}<select value={group} disabled={disabled} onChange={e=>onGroup(e.target.value)}>{kit.parts.map(p=><option key={p.id} value={p.id}>{p.id} · {p.name[lang as 'ko'|'en']}</option>)}</select></label>
    <label>{t('부품 번호·이름·러너 검색','Find part ID, name or runner')}<input value={search} onChange={e=>{setSearch(e.target.value);setLimit(40);}}/></label>
    <label className={styles.check}><input type="checkbox" checked={all} onChange={e=>{setAll(e.target.checked);setLimit(40);}}/>{t('전체 부품군에서 찾기','Search all modules')}</label>
    <div className={styles.parts}>{items.slice(0,limit).map(s=><button key={s.id} disabled={disabled} aria-pressed={s.id===step?.id} onClick={()=>{onSelect(s.id);setMessage('');}}><span>{stepDone(project,s)?'✓':s.id}</span><span>{s.name[lang as 'ko'|'en']}<small className={styles.detailCount}> · {s.details.length}{t('개',' parts')}</small></span></button>)}</div>
    {items.length>limit&&<button onClick={()=>setLimit(limit+40)}>{t('40개 더 보기','Show 40 more')}</button>}
    {step&&<div className={styles.guide}>
      <strong>{step.id} · {step.name[lang as 'ko'|'en']}</strong><p>{t('러너','Runner')} {step.runner} · {t('선행 부품군','Prerequisites')}: {kit.parts.find(p=>p.id===step.group)!.dependsOn.join(', ')||t('없음','None')}</p>
      <p>{reason?reasons[reason]:t('결합 가능한 단계입니다.','This assembly stage is available.')}</p>
      {!stepDone(project,step)&&<>
        <svg className={styles.runner} viewBox="0 0 240 78" role="img" aria-label={t('가상 러너 게이트 상태','Virtual runner gate state')}><path d="M10 10H230" stroke="currentColor" strokeWidth="6"/><rect x="55" y="45" width="130" height="28" fill="none" stroke="currentColor"/>{Array.from({length:step.gates},(_,i)=><line key={i} x1={70+i*50} y1="10" x2={70+i*50} y2={(bits&(1<<i))?25:45} stroke={(bits&(1<<i))?'#80bb9a':'#e9b365'} strokeWidth="4"/>)}</svg>
        <div className={styles.buttons}>{project.mode==='expert'?Array.from({length:step.gates},(_,i)=><button key={i} disabled={disabled||!!(bits&(1<<i))} onClick={()=>onChange(prepareStep(project,kit,step,'cut',i))}>{t(`게이트 ${i+1} 자르기`,`Cut gate ${i+1}`)}</button>):<button disabled={disabled||cut} onClick={()=>onChange(prepareStep(project,kit,step,'cut'))}>{t('러너에서 분리','Release from runner')}</button>}
          {project.mode==='expert'&&<button disabled={disabled||!cut||project.assembly.sanded.includes(step.id)} onClick={()=>onChange(prepareStep(project,kit,step,'sand'))}>{project.assembly.sanded.includes(step.id)?t('샌딩 완료','Sanded'):t('게이트 자국 샌딩','Sand gate remnants')}</button>}
        </div>
        <p>{t('화면의 주황색 부품을 마우스로 끌어 맞추고, 화면 위 버튼으로 돌립니다.','Drag the amber part into place and turn it with the buttons over the view.')}</p>
        <button disabled={disabled} onClick={onFocus}>{t('선택 부품 확대 보기','Focus selected part')}</button>
        <details className={styles.fine}><summary>{t('숫자로 미세 조정','Fine-tune with numbers')}</summary>
        {(['offset','rotation'] as const).map(key=><div key={key} className={styles.placement}>{['X','Y','Z'].map((axis,i)=><label key={axis}>{axis} {key==='offset'?t('이동','offset'):t('회전 °','rotation °')}<input type="number" min={key==='offset'?-2:-360} max={key==='offset'?2:360} step={key==='offset'?.01:1} disabled={disabled} value={placement[key][i]} onChange={e=>{const value=Number(e.target.value);if(!Number.isFinite(value))return;const next={offset:[...placement.offset],rotation:[...placement.rotation]};next[key][i]=Math.max(key==='offset'?-2:-360,Math.min(key==='offset'?2:360,value));onPlacement(next);}}/></label>)}</div>)}
        <p>{t('이동 오차','Position error')} {error.distance.toFixed(3)} · {t('각도 오차','Angle error')} {error.angle.toFixed(1)}°</p>
        </details>
        <button disabled={disabled} onClick={mount}>{t('이 부품 장착','Mount this part')}</button>
        <button disabled={disabled||hint>=4} onClick={()=>onHint(hint+1)}>{t(`힌트 ${hint}/4 · 더 보기`,`Hint ${hint}/4 · more`)}</button>
        {hint>=1&&<p>{t('공정: 기초 구조 → 기계 기구 → 외장·마감. 선행 부품과 맞닿는 결합점을 살펴보세요.','Order: structure → mechanisms → armor. Inspect the mating points on prerequisite parts.')}</p>}
        {hint>=2&&<p>{t('화면의 결합 영역 테두리를 참고하세요.','Use the target-area outline.')}</p>}
        {hint>=3&&<p>{t('하늘색 Ghost가 정확한 장착 위치와 방향입니다.','The cyan ghost shows the exact mount position and orientation.')}</p>}
        {hint>=4&&<button disabled={disabled} onClick={()=>{onAssist();onPlacement(structuredClone(EMPTY_PLACEMENT));}}>{t('정확한 위치로 자동 정렬','Align to the exact mount')}</button>}
        <label className={styles.check}><input type="checkbox" checked={assist} onChange={e=>setAssist(e.target.checked)}/>{t('선택 부품 공정 보조','Assist preparation for selected part')}</label>
        {assist&&<button disabled={disabled} onClick={()=>{onAssist();let p:Snapshot=project;for(let i=0;i<step.gates;i++)p=prepareStep(p,kit,step,'cut',i);p=prepareStep(p,kit,step,'sand');onChange(p);onPlacement(structuredClone(EMPTY_PLACEMENT));}}>{t('이 부품만 준비·정렬','Prepare and align only this part')}</button>}
      </>}
    </div>}
    {message&&<p role="alert" className={styles.note}>{message}</p>}
  </>;
}
