"use client";
import {useState} from 'react';
import type {Kit,Project,Snapshot} from '@/lib/workshop/project';
import {weatheringSelection,paintTargets} from '@/lib/workshop/customization';
import {CLEAN_WEATHERING,WEATHERING_KEYS,WEATHERING_PRESETS,weatheringContext,type Weathering,type WeatheringPreview} from '@/lib/workshop/weathering-state';
import styles from './workshop.module.css';

export function WeatheringPanel({project,kit,selected,detail,scope,slot,symmetric,disabled,lang,onChange,onPreview,previewActive}:{project:Project;kit:Kit;selected:string;detail:string;scope:string;slot:string;symmetric:boolean;disabled:boolean;lang:string;onChange:(p:Snapshot)=>void;onPreview:(p:WeatheringPreview|undefined)=>void;previewActive:boolean}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const [targetMode,setTargetMode]=useState<'all'|'selection'>('all'),[live,setLive]=useState(true);
  const effectiveScope=targetMode==='all'?'all':scope,effectiveSlot=targetMode==='all'?'all':slot;
  const d=effectiveScope==='detail'?kit.details?.find(d=>d.id===detail):undefined;
  const slots=d?.slots??kit.parts.find(p=>p.id===selected)?.slots??[];
  const target=d?.id??selected,key=effectiveSlot==='all'?(slots.includes('armor')?'armor':slots.find(s=>['steel','dark','accent'].includes(s))??slots[0]??'armor'):effectiveSlot;
  const current=project.customization.weathering[`${project.mode}:${target}:${key}`]??project.customization.weathering[`${project.mode}:${selected}:${key}`]??CLEAN_WEATHERING;
  const stamp=JSON.stringify([project.mode,target,effectiveScope,effectiveSlot,current]);
  const [draft,setDraft]=useState<{stamp:string;value:Weathering}>();
  const value=draft?.stamp===stamp?draft.value:current;
  const targets=paintTargets(kit,selected,detail,effectiveScope,symmetric);
  const eligible=targets.filter(t=>t.slots.some(s=>['armor','steel','dark','accent'].includes(s)&&(effectiveSlot==='all'||s===effectiveSlot))).length;
  const installed=new Set(project.assembly.installed);
  const mounted=targets.filter(t=>'group' in t?installed.has(t.id):project.assembled.includes(t.id)||t.detailIds?.some(id=>installed.has(id))).length;
  function preview(effects:Weathering) {
    onPreview(live&&eligible?{context:weatheringContext(project.mode,selected,detail,scope,slot,symmetric),selected,detail,scope:effectiveScope,slot:effectiveSlot,symmetric,effects}:undefined);
  }
  function edit(effects:Weathering) {setDraft({stamp,value:effects});preview(effects);}
  const labels={panel:t('먹선','Panel lining'),wear:t('모서리 까짐','Edge chipping'),dust:t('먼지','Dust'),rust:t('녹','Rust'),soot:t('그을음','Soot')};
  return <fieldset disabled={disabled}><legend>{t('먹선·웨더링','Panel lining & weathering')}</legend>
    <label>{t('웨더링 대상','Weathering target')}<select value={targetMode} onChange={e=>{setTargetMode(e.target.value as 'all'|'selection');setDraft(undefined);onPreview(undefined);}}><option value="all">{t('전체 모델 · 도장/금속 영역','Whole model · painted and metal surfaces')}</option><option value="selection">{t('현재 선택한 도색 범위·슬롯','Current paint target and material slot')}</option></select></label>
    <p className={styles.note}>{targetMode==='all'?t(`전체 모델 ${eligible}개 부품군에 적용합니다.`,`Applies to ${eligible} modules across the model.`):t(`현재 대상: ${target} · ${effectiveSlot} · ${eligible}개`,`Current target: ${target} · ${effectiveSlot} · ${eligible} items`)}</p>
    <label className={styles.check}><input type="checkbox" checked={live} onChange={e=>{setLive(e.target.checked);if(!e.target.checked)onPreview(undefined);else if(eligible)onPreview({context:weatheringContext(project.mode,selected,detail,scope,slot,symmetric),selected,detail,scope:effectiveScope,slot:effectiveSlot,symmetric,effects:{...value}});}}/>{t('실시간 미리보기 · 끄면 적용 전과 비교','Live preview · turn off to compare before applying')}</label>
    <div className={styles.buttons}>{WEATHERING_PRESETS.map(p=><button key={p.id} onClick={()=>edit({...p.value})}>{lang==='ko'?p.ko:p.en}</button>)}</div>
    {WEATHERING_KEYS.map(k=><label key={k}>{labels[k]} · {Math.round(value[k]*100)}%<input type="range" min="0" max="1" step=".01" value={value[k]} onChange={e=>edit({...value,[k]:Number(e.target.value)})}/></label>)}
    <p role="status" className={styles.note}>{previewActive?t('미리보기 중입니다. 적용을 눌러야 저장됩니다.','Previewing. Press Apply to save.'):t('프리셋이나 슬라이더로 미리 볼 수 있습니다.','Choose a preset or move a slider to preview.')}</p>
    <button disabled={!eligible} onClick={()=>{onPreview(undefined);onChange(weatheringSelection(project,kit,selected,detail,effectiveScope,symmetric,effectiveSlot,value));}}>{t('웨더링 적용·저장','Apply and save weathering')}</button>
    <button disabled={!eligible} onClick={()=>{onPreview(undefined);onChange(weatheringSelection(project,kit,selected,detail,effectiveScope,symmetric,effectiveSlot,CLEAN_WEATHERING,true));setDraft(undefined);}}>{t('대상 범위 웨더링만 지우기','Clear target weathering only')}</button>
    {!eligible&&<p role="status" className={styles.note}>{t('이 슬롯은 웨더링 보호 대상입니다. 전체 모델 또는 장갑·금속·강조색 영역을 선택하세요.','This slot is protected. Choose the whole model or armor, metal, frame or accent surfaces.')}</p>}
    {!mounted&&<p role="status" className={styles.note}>{t('효과를 볼 장착 부품이 아직 없습니다. 부품을 장착한 뒤 확인하세요. 주황색 조립 미리보기에는 웨더링을 표시하지 않습니다.','No target parts are mounted yet. Mount a part to see weathering; the amber assembly preview does not show finishes.')}</p>}
    <p className={styles.note}>{t('색상·재질·문양은 유지합니다. 발광부·내장재·기본 식별 표시는 보호합니다. 배기 부품만 그을리려면 현재 선택 범위를 사용하세요.','Keeps paint, materials and decals. Protects lights, upholstery and factory markings. Use the current selection to add soot only to exhaust parts.')}</p>
  </fieldset>;
}
