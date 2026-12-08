"use client";
/* eslint-disable @next/next/no-img-element -- generated data URLs, nothing to optimise */
import {useEffect,useRef,useState,type RefObject} from 'react';
import type {FinishMode,Kit} from '@/lib/workshop/project';
import {assemblyPlan,type AssemblyStep} from '@/lib/workshop/assembly';
import type {SceneApi} from './scene';
import styles from './workshop.module.css';

const SHEET_LIMIT=48;
type Sheet={key:string;pictures:[string,string][];listed:string[];start:number;total:number};

/** The printed-manual pictures for one step: where it goes, which runner, and (normal) the colour example. */
export function BuildSheet({open,onOpen,api,ready,kit,step,mode,lang}:{open:boolean;onOpen:(v:boolean)=>void;api:RefObject<SceneApi|null>;ready:boolean;kit:Kit;step:AssemblyStep;mode:FinishMode;lang:string}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const [sheet,setSheet]=useState<Sheet>();
  const [zoom,setZoom]=useState<[string,string]>(),dialog=useRef<HTMLDialogElement>(null);
  const key=`${mode}:${step.id}:${lang}`;
  useEffect(()=>{
    if(!ready||!open)return;
    const ko=lang==='ko',frame=requestAnimationFrame(()=>{
      const scene=api.current;if(!scene)return;
      const part=kit.parts.find(p=>p.id===step.group)!,all=kit.details??[];
      const mates=all.filter(d=>d.group===step.group||part.dependsOn.includes(d.group)).map(d=>d.id);
      // Expert runners hold one part per step; hard and normal runners hold the step's own parts.
      const members=mode==='expert'?assemblyPlan(kit,mode).filter(s=>s.runner===step.runner).map(s=>s.details[0]):step.details;
      const start=mode==='expert'?Math.floor(Math.max(0,members.indexOf(step.details[0]))/SHEET_LIMIT)*SHEET_LIMIT:0;
      const listed=members.slice(start,start+SHEET_LIMIT);
      const pictures:[string,string][]=[
        [ko?'결합 도면':'Assembly diagram',scene.stepDrawing(step.details,mates)],
        [`${ko?'러너':'Runner'} ${step.runner}`,scene.runnerDrawing(listed.map((id,i)=>({id,label:String(start+i+1),current:mode==='expert'&&id===step.details[0]})))],
      ];
      if(mode==='normal')pictures.push([ko?'기본 배색 예시':'Factory colour example',scene.exampleDrawing(step.details)]);
      setSheet({key,pictures:pictures.filter(p=>p[1]),listed,start,total:members.length});
    });
    return ()=>cancelAnimationFrame(frame);
  },[open,api,ready,kit,step,mode,lang,key]);
  useEffect(()=>{if(zoom)dialog.current?.showModal();},[zoom]);
  const toggle=<button className={styles.fold} aria-expanded={open} onClick={()=>onOpen(!open)}><span aria-hidden>{open?'▼':'▶'}</span> {t('도면','Drawings')}</button>;
  if(!open)return toggle;
  if(!sheet||sheet.key!==key)return <>{toggle}<p className={styles.note}>{t('도면 그리는 중…','Drawing…')}</p></>;
  return <div className={styles.sheet}>
    {toggle}
    {sheet.pictures.map(([name,src])=><figure key={name}><button aria-label={t(`${name} 크게 보기`,`Enlarge ${name}`)} onClick={()=>setZoom([name,src])}><img src={src} alt={name}/></button><figcaption>{name}</figcaption></figure>)}
    <details className={styles.fine}><summary>{t(`러너 부품표 (${sheet.total}개)`,`Runner parts (${sheet.total})`)}</summary>
      <ol start={sheet.start+1}>{sheet.listed.map(id=><li key={id} aria-current={mode==='expert'&&id===step.details[0]?'step':undefined}>{kit.details?.find(d=>d.id===id)?.label}</li>)}</ol>
      {sheet.total>sheet.listed.length&&<p>{t(`한 장에 ${SHEET_LIMIT}개까지 표시합니다.`,`Each sheet shows up to ${SHEET_LIMIT}.`)}</p>}
    </details>
    {zoom&&<dialog ref={dialog} className={styles.dialog} onClose={()=>setZoom(undefined)} aria-label={zoom[0]}><img src={zoom[1]} alt={zoom[0]}/><form method="dialog"><button>{t('닫기','Close')}</button></form></dialog>}
  </div>;
}
