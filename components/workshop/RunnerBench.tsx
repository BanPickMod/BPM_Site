"use client";
import {useRef,useState} from 'react';
import styles from './workshop.module.css';
import {sound} from '@/lib/workshop/sound';

const SAND_DISTANCE=420;

/** Nipper and sanding stick: cut each gate on the runner, then rub the stubs smooth. */
export function RunnerBench({gates,bits,expert,sanded,disabled,lang,onCut,onSand}:{gates:number;bits:number;expert:boolean;sanded:boolean;disabled:boolean;lang:string;onCut:(gate:number)=>void;onSand:()=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const [progress,setProgress]=useState(0),rubbed=useRef(0),last=useRef<number|null>(null);
  const cut=bits===(1<<gates)-1,done=sanded?100:progress;
  function rub(distance:number) {
    if(disabled||sanded||rubbed.current>=SAND_DISTANCE)return;
    if(distance>0)sound.sand();
    rubbed.current=Math.min(SAND_DISTANCE,rubbed.current+distance);
    setProgress(Math.round(rubbed.current/SAND_DISTANCE*100));
    if(rubbed.current>=SAND_DISTANCE){last.current=null;onSand();}
  }
  const x=(i:number)=>gates===1?120:50+i*140/(gates-1);
  return <div className={styles.bench}>
    <svg viewBox="0 0 240 96" role="group" aria-label={t('러너 게이트','Runner gates')}>
      <path d="M10 14H230" stroke="currentColor" strokeWidth="7"/>
      <rect x="30" y="54" width="180" height="34" fill="#9aa4a1"/>
      {Array.from({length:gates},(_,i)=>{const free=!!(bits&(1<<i));return <g key={i}>
        <line x1={x(i)} y1="17" x2={x(i)} y2={free?28:54} stroke="#9aa4a1" strokeWidth="6"/>
        {free&&expert&&done<100&&<rect x={x(i)-5} y={54-8*(1-done/100)} width="10" height={8*(1-done/100)} fill="#e9b365"/>}
        {!free&&<g role="button" tabIndex={disabled?-1:0} aria-label={t(`게이트 ${i+1} 자르기`,`Cut gate ${i+1}`)} aria-disabled={disabled} className={styles.gate} onClick={()=>{if(!disabled){sound.nip();onCut(i);}}} onKeyDown={e=>{if(!disabled&&(e.key==='Enter'||e.key===' ')){e.preventDefault();sound.nip();onCut(i);}}}>
          <circle cx={x(i)} cy="36" r="13"/><text x={x(i)} y="41" textAnchor="middle">✂</text></g>}
      </g>;})}
    </svg>
    {!cut&&<p>{t('니퍼: ✂ 표시를 눌러 게이트를 자르세요.','Nipper: click each ✂ to cut the gate.')}</p>}
    {expert&&cut&&<>
      <div className={styles.sander} data-done={done>=100} role="button" tabIndex={disabled||sanded?-1:0} aria-label={t(`샌딩 ${done}% · 문지르거나 Enter를 눌러 진행`,`Sanding ${done}% · rub or press Enter`)}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);last.current=e.clientX;}}
        onPointerMove={e=>{if(last.current===null)return;const moved=Math.abs(e.clientX-last.current);last.current=e.clientX;rub(moved);}}
        onPointerUp={()=>{last.current=null;}} onPointerCancel={()=>{last.current=null;}}
        onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();rub(SAND_DISTANCE/4);}}}>
        {sanded?t('✓ 표면이 매끈합니다','✓ Surface is smooth'):t('사포: 좌우로 문지르기 ⇆','Sanding stick: rub left and right ⇆')}
      </div>
      <progress value={done} max={100} aria-label={t('샌딩 진행률','Sanding progress')}/>
    </>}
  </div>;
}
