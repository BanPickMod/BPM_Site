"use client";
import {useEffect,useRef,useState} from 'react';
import {ACTIONS,keyLabel,rebind,defaultBindings,type Action,type Bindings} from '@/lib/workshop/keys';
import styles from './workshop.module.css';

export function HelpPanel({keys,lang,onKeys,onClose}:{keys:Bindings;lang:string;onKeys:(k:Bindings)=>void;onClose:()=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const dialog=useRef<HTMLDialogElement>(null),[waiting,setWaiting]=useState<Action>();
  useEffect(()=>{if(!dialog.current?.open)dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className={styles.dialog} onClose={onClose} aria-label={t('조작 도움말','Controls help')}>
    <h2>{t('조작 도움말','Controls')}</h2>
    <ul>
      <li>{t('W / A / S / D(누르고 있기): 바닥을 따라 앞·왼쪽·뒤·오른쪽으로 시점 이동. 기본 시점 버튼으로 되돌립니다.','Hold W / A / S / D to move the view forward, left, back and right over the floor. Home view brings it back.')}</li>
      <li>{t('빈 곳 끌기: 시점 회전 · 오른쪽 버튼 끌기: 화면 이동 · 휠: 확대','Drag empty space: orbit · Right-drag: pan · Wheel: zoom')}</li>
      <li>{t('주황색 부품 끌기: 이동 · 끄는 중 휠: 앞뒤 깊이 (Shift: 미세)','Drag the amber part to move · Wheel while dragging: depth (Shift: fine)')}</li>
      <li>{t('전문가는 화면 위치와 깊이가 모두 맞아야 결합됩니다.','Expert needs both screen position and depth to match.')}</li>
      <li>{t('Ctrl+Z / Ctrl+Y: 되돌리기·다시 실행','Ctrl+Z / Ctrl+Y: undo / redo')}</li>
      <li>{t('완성한 모형은 주행(전차 모드)과 발사 연출을 볼 수 있습니다. 저장되지 않는 감상용 효과입니다.','A finished model can drive (tank mode) and fire. These show effects are not saved.')}</li>
      <li>{t('포탑은 전차 모드에서 한 바퀴, 공성 모드에서 좌우 15°까지 돌아갑니다. 도색 도구를 쓰는 동안에는 정면을 향합니다.','The turret turns fully in tank mode and 15° each way in siege mode. It faces front while a paint tool is in use.')}</li>
      <li>{t('힌트는 몇 번을 써도 불이익이 없습니다.','Hints never carry a penalty.')}</li>
    </ul>
    <h3>{t('단축키 바꾸기','Key bindings')}</h3>
    <p>{t('항목을 누른 뒤 새 키를 입력하세요. 이미 쓰는 키는 서로 맞바꿉니다.','Choose an action, then press a key. A key already in use is swapped.')}</p>
    <div className={styles.keys}>{ACTIONS.map(([id,,ko,en])=><button key={id} aria-pressed={waiting===id} onClick={()=>setWaiting(id)} onBlur={()=>setWaiting(v=>v===id?undefined:v)} onKeyDown={e=>{
      if(waiting!==id||['Shift','Control','Alt','Meta','Tab'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      if(e.key!=='Escape')onKeys(rebind(keys,id,/^Key[A-Z]$/.test(e.code)?e.code.slice(3):e.key));
      setWaiting(undefined);
    }}><span>{t(ko,en)}</span><kbd>{waiting===id?t('키 입력…','Press…'):keyLabel(keys[id])}</kbd></button>)}</div>
    <div className={styles.buttons}><button onClick={()=>onKeys(defaultBindings())}>{t('기본값으로','Reset keys')}</button><form method="dialog"><button>{t('닫기','Close')}</button></form></div>
  </dialog>;
}
