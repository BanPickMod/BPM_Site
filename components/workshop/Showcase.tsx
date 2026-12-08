"use client";
import {useState} from 'react';
import styles from './workshop.module.css';

export type Show={backdrop:'studio'|'hangar'|'desert';spin:boolean};

function savePhoto(source:string,title:string,subtitle:string,onFail:()=>void) {
  const image=new Image();
  image.onerror=onFail;
  image.onload=()=>{
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const g=canvas.getContext('2d');if(!g)return onFail();
    g.drawImage(image,0,0);
    const unit=Math.max(12,Math.round(image.width/80)),pad=unit*1.5;
    g.font=`800 ${unit*1.8}px sans-serif`;const wide=g.measureText(title).width;
    g.font=`500 ${unit}px sans-serif`;
    const width=Math.max(wide,g.measureText(subtitle).width)+pad*2,height=unit*5.4,top=image.height-height-pad;
    g.fillStyle='rgba(12,16,22,.86)';g.fillRect(pad,top,width,height);
    g.fillStyle='#fff';g.font=`800 ${unit*1.8}px sans-serif`;g.fillText(title,pad*2,top+unit*2.5);
    g.fillStyle='#c4ccd8';g.font=`500 ${unit}px sans-serif`;g.fillText(subtitle,pad*2,top+unit*4.2);
    canvas.toBlob(blob=>{
      if(!blob)return onFail();
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='crucio-showcase.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    },'image/png');
  };
  image.src=source;
}

/** Exhibition controls laid over the stage: nameplate, backdrop, turntable and photo. */
export function Showcase({show,subtitle,lang,siege,busy,onShow,onPose,capture,onExit,onFail,drive,onDrive,onFire,onTurret,audible,onSound}:{onTurret:(direction:number)=>void;audible:boolean;onSound:()=>void;drive:boolean;onDrive:()=>void;onFire:()=>void;show:Show;subtitle:string;lang:string;siege:boolean;busy:boolean;onShow:(s:Show)=>void;onPose:()=>void;capture:()=>string|undefined;onExit:()=>void;onFail:()=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const fallback=t('나의 크루시오','My Crucio');
  const [title,setTitle]=useState(()=>{try { return localStorage.getItem('bpm.workshop.title')??''; } catch { return ''; }});
  const backdrops=[['studio',t('스튜디오','Studio')],['hangar',t('격납고','Hangar')],['desert',t('황야','Desert')]] as const;
  return <>
    <div className={styles.plate}>
      <input aria-label={t('작품 이름','Work title')} placeholder={fallback} maxLength={30} value={title} onChange={e=>{setTitle(e.target.value);try { localStorage.setItem('bpm.workshop.title',e.target.value); } catch { /* The title is optional. */ }}}/>
      <span>{subtitle}</span>
    </div>
    <div className={styles.showbar}>
      <div className={styles.group} role="group" aria-label={t('배경','Backdrop')}>{backdrops.map(([id,label])=><button key={id} aria-pressed={show.backdrop===id} onClick={()=>onShow({...show,backdrop:id})}>{label}</button>)}</div>
      <div className={styles.group}>
        <button aria-pressed={show.spin} onClick={()=>onShow({...show,spin:!show.spin})}>{t('자동 회전','Turntable')}</button>
        <button disabled={busy} onClick={onPose}>{siege?t('전차 모드','Tank mode'):t('공성 모드','Siege mode')}</button>
        <button disabled={busy||siege} aria-pressed={drive} onClick={onDrive}>{drive?t('주행 정지','Stop'):t('주행','Drive')}</button>
        <button disabled={busy} onClick={onFire}>{t('발사','Fire')}</button>
        <button disabled={busy} aria-label={t('포탑 왼쪽으로','Turret left')} onClick={()=>onTurret(1)}>{t('포탑 ◀','Turret ◀')}</button>
        <button disabled={busy} aria-label={t('포탑 오른쪽으로','Turret right')} onClick={()=>onTurret(-1)}>{t('포탑 ▶','Turret ▶')}</button>
        <button aria-pressed={audible} onClick={onSound}>{audible?t('소리 켬','Sound on'):t('소리 끔','Sound off')}</button>
      </div>
      <div className={styles.group}>
        <button className={styles.primary} onClick={()=>{const source=capture();if(source)savePhoto(source,title.trim()||fallback,subtitle,onFail);else onFail();}}>{t('사진 저장','Save photo')}</button>
        <button onClick={onExit}>{t('전시 끝내기','Leave showcase')}</button>
      </div>
    </div>
  </>;
}
