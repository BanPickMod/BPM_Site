"use client";
import {useState} from 'react';
import type {Kit,Project,Snapshot} from '@/lib/workshop/project';
import {applyPreset,PRESETS,DECAL_TARGETS,DECAL_KINDS,type Decal} from '@/lib/workshop/customization';
import styles from './workshop.module.css';

export function CustomizationPanel({kit,project,disabled,lang,onChange,captureColors}:{kit:Kit;project:Project;disabled:boolean;lang:string;onChange:(p:Snapshot)=>void;captureColors:()=>Record<string,string>}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const activePreset=project.customization.presets[project.mode];
  const [preset,setPreset]=useState(()=>[...PRESETS,...project.customization.savedThemes].some(p=>p.id===activePreset)?activePreset:'dominion'),[name,setName]=useState(''),[selected,setSelected]=useState('');
  const [draft,setDraft]=useState<Omit<Decal,'id'|'mode'>>({target:'hatch',kind:'number',text:'54',color:'#ede8da',x:0,y:0,size:1,rotation:0});
  const list=project.customization.decals.filter(d=>d.mode===project.mode),existing=list.find(d=>d.id===selected);
  const canPlace=draft.target==='surface'?!!draft.anchor&&project.assembly.installed.includes(draft.anchor.detail):project.assembled.includes(DECAL_TARGETS.find(t=>t.id===draft.target)?.group??'');
  function update(decals:Decal[]) {onChange({...project,customization:{...project.customization,decals}});}
  function apply() {
    const d={...draft,id:existing?.id??crypto.randomUUID(),mode:project.mode};
    if(d.target!=='surface'){delete d.anchor;delete d.surfaceSize;}
    update(existing?project.customization.decals.map(v=>v.id===existing.id?d:v):[...project.customization.decals,d]);
    setSelected(d.id);
  }
  const kindNames={number:t('차량 번호·문자','Number / text'),shield:t('전술 방패','Tactical shield'),star:t('별 문양','Star'),chevron:t('경고 빗금','Warning stripes'),kills:t('격파 표식','Kill marks')};
  return <>
    <fieldset disabled={disabled}><legend>{t('도색 프리셋','Paint presets')}</legend>
      <label>{t('배색 테마','Color theme')}<select value={preset} onChange={e=>setPreset(e.target.value)}>{PRESETS.map(p=><option key={p.id} value={p.id}>{lang==='ko'?p.ko:p.en}</option>)}{project.customization.savedThemes.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button onClick={()=>onChange(applyPreset(project,kit,preset))}>{t('현재 모드에 테마 적용','Apply theme to this mode')}</button>
      <p className={styles.note}>{t('전체 부품군의 기본 배색을 바꿉니다. 세부 부품 도색·마감·문양은 유지됩니다.','Changes base colors across modules. Detail paint, finishes and decals are preserved.')}</p>
      <label>{t('나의 배색 이름','My theme name')}<input maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button disabled={!name.trim()||project.customization.savedThemes.length>=8} onClick={()=>{const theme={id:`user-${crypto.randomUUID()}`,name:name.trim(),colors:captureColors()};onChange({...project,customization:{...project.customization,savedThemes:[...project.customization.savedThemes,theme]}});setPreset(theme.id);setName('');}}>{t('부품군 배색 저장 (최대 8개)','Save module colors (up to 8)')}</button>
      {project.customization.savedThemes.some(p=>p.id===preset)&&<button onClick={()=>{onChange({...project,customization:{...project.customization,savedThemes:project.customization.savedThemes.filter(t=>t.id!==preset)}});setPreset('dominion');}}>{t('선택한 사용자 테마 삭제','Delete selected saved theme')}</button>}
    </fieldset>
    <fieldset disabled={disabled}><legend>{t('문양·데칼','Markings & decals')}</legend>
      <label>{t('편집할 데칼','Decal to edit')}<select value={existing?.id??''} onChange={e=>{setSelected(e.target.value);const d=list.find(d=>d.id===e.target.value);if(d)setDraft({...d});}}><option value="">{t('새 데칼','New decal')}</option>{list.map((d,i)=><option key={d.id} value={d.id}>{i+1}. {kindNames[d.kind]} · {d.anchor?t('3D \uD45C\uBA74','3D surface'):lang==='ko'?DECAL_TARGETS.find(t=>t.id===d.target)?.ko:DECAL_TARGETS.find(t=>t.id===d.target)?.en}</option>)}</select></label>
      <label>{t('부착 위치','Attachment surface')}<select value={draft.target} onChange={e=>setDraft({...draft,target:e.target.value})}>{draft.anchor&&<option value="surface">{t('3D \uD45C\uBA74','3D surface')}</option>}{DECAL_TARGETS.map(t=><option key={t.id} value={t.id}>{lang==='ko'?t.ko:t.en}</option>)}</select></label>
      <label>{t('문양 종류','Marking type')}<select value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value as Decal['kind']})}>{DECAL_KINDS.map(k=><option key={k} value={k}>{kindNames[k]}</option>)}</select></label>
      {draft.kind==='number'&&<label>{t('차량 번호·문자 (영문/숫자 12자)','Number / text (12 Latin characters)')}<input maxLength={12} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value.replace(/[^A-Za-z0-9 -]/g,'')})}/></label>}
      <label>{t('데칼 색상','Decal color')}<input type="color" value={draft.color} onChange={e=>setDraft({...draft,color:e.target.value})}/></label>
      {([['x',t('가로 위치','Horizontal position'),-.4,.4,.01],['y',t('세로 위치','Vertical position'),-.4,.4,.01],['size',t('크기','Size'),.2,1.5,.01],['rotation',t('회전','Rotation'),-180,180,1]] as const).map(([key,label,min,max,step])=><label key={key}>{label} · {key==='rotation'?`${draft[key]}°`:`${Math.round(draft[key]*100)}%`}<input type="range" min={min} max={max} step={step} value={draft[key]} onChange={e=>setDraft({...draft,[key]:Number(e.target.value)})}/></label>)}
      <button disabled={!canPlace||!existing&&project.customization.decals.length>=48} onClick={apply}>{existing?t('데칼 변경 적용','Apply decal changes'):t('데칼 추가','Add decal')}</button>
      {existing&&<><button onClick={()=>{update(project.customization.decals.filter(d=>d.id!==existing.id));setSelected('');}}>{t('데칼 삭제','Delete decal')}</button><button disabled={!existing.target.includes('left')&&!existing.target.includes('right')||project.customization.decals.length>=48} onClick={()=>{const target=existing.target.includes('left')?existing.target.replace('left','right'):existing.target.replace('right','left');update([...project.customization.decals,{...existing,id:crypto.randomUUID(),target,x:-existing.x,rotation:-existing.rotation}]);}}>{t('반대편에 복제','Copy to opposite side')}</button></>}
      <p className={styles.note}>{canPlace?t('적용 버튼을 눌러 반영합니다. 데칼은 부품과 함께 변형됩니다. 상부 번호를 추가하면 기본 54 표시는 가려집니다.','Press Apply to commit. Decals follow their parts during transformation. A custom roof number replaces the factory 54.'):t('선택한 부착 부품을 먼저 조립하세요.','Assemble the target module first.')}</p>
    </fieldset>
  </>;
}
