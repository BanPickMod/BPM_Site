"use client";
import {useState,type ReactNode} from 'react';
import type {Kit,Project,Snapshot} from '@/lib/workshop/project';
import {applyPreset,PRESETS,DECAL_TARGETS,DECAL_KINDS,type Decal} from '@/lib/workshop/customization';
import {ATTACHMENTS} from '@/lib/workshop/attachment-catalog';
import type {AttachmentId} from '@/lib/workshop/attachment-catalog';
import styles from './workshop.module.css';

/** An unapplied change the workbench shows on the model. */
export type Trial={kind:'paint'|'finish'|'theme'|'decal';key:string;change:(p:Project)=>Snapshot};

export function CustomizationPanel({kit,project,disabled,lang,onChange,onPreview,previewControls,captureColors,placing,onPlace3D,placingAttachment,onPlaceAttachment}:{kit:Kit;project:Project;disabled:boolean;lang:string;onChange:(p:Snapshot)=>void;onPreview:(kind:Trial['kind'],change?:Trial['change'])=>void;previewControls:(...kinds:Trial['kind'][])=>ReactNode;captureColors:()=>Record<string,string>;placing:boolean;onPlace3D:(draft:Omit<Decal,'id'|'mode'>)=>void;placingAttachment:string;onPlaceAttachment:(id:AttachmentId)=>void}) {
  const t=(ko:string,en:string)=>lang==='ko'?ko:en;
  const activePreset=project.customization.presets[project.mode];
  const [preset,setPreset]=useState(()=>[...PRESETS,...project.customization.savedThemes].some(p=>p.id===activePreset)?activePreset:'dominion'),[name,setName]=useState(''),[selected,setSelected]=useState('');
  const [draft,setDraft]=useState<Omit<Decal,'id'|'mode'>>({target:'hatch',kind:'number',text:'54',color:'#ede8da',x:0,y:0,size:1,rotation:0});
  const list=project.customization.decals.filter(d=>d.mode===project.mode),existing=list.find(d=>d.id===selected);
  const placeable=(v:typeof draft)=>v.target==='surface'?!!v.anchor&&project.assembly.installed.includes(v.anchor.detail):project.assembled.includes(DECAL_TARGETS.find(t=>t.id===v.target)?.group??'');
  const canPlace=placeable(draft);
  /** The project's decals with the form's values added or replacing the one being edited. */
  function withDraft(from:Project,value:typeof draft,id:string):Decal[] {
    const d={...value,id,mode:from.mode};
    if(d.target!=='surface'){delete d.anchor;delete d.surfaceSize;}
    const decals=from.customization.decals;
    return decals.some(v=>v.id===id)?decals.map(v=>v.id===id?d:v):[...decals,d];
  }
  function edit(value:typeof draft) {
    setDraft(value);
    const id=existing?.id??'preview';
    onPreview('decal',placeable(value)?p=>({...p,customization:{...p.customization,decals:withDraft(p,value,id)}}):undefined);
  }
  function update(decals:Decal[]) {onChange({...project,customization:{...project.customization,decals}});}
  function apply() {
    const id=existing?.id??crypto.randomUUID();
    update(withDraft(project,draft,id));
    setSelected(id);
  }
  const kindNames={number:t('차량 번호·문자','Number / text'),shield:t('전술 방패','Tactical shield'),star:t('별 문양','Star'),chevron:t('경고 빗금','Warning stripes'),kills:t('격파 표식','Kill marks'),wings:t('날개 휘장','Winged insignia'),gear:t('기어 휘장','Gear insignia'),crosshair:t('조준 원형','Target reticle'),laurel:t('월계 휘장','Laurel wreath'),hazard:t('위험 경고','Hazard warning')};
  return <>
    <fieldset disabled={disabled}><legend>{t('도색 프리셋','Paint presets')}</legend>
      <label>{t('배색 테마','Color theme')}<select value={preset} onChange={e=>{const id=e.target.value;setPreset(id);onPreview('theme',p=>applyPreset(p,kit,id));}}>{PRESETS.map(p=><option key={p.id} value={p.id}>{lang==='ko'?p.ko:p.en}</option>)}{project.customization.savedThemes.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {previewControls('theme')}
      <button onClick={()=>onChange(applyPreset(project,kit,preset))}>{t('현재 모드에 테마 적용','Apply theme to this mode')}</button>
      <p className={styles.note}>{t('전체 부품군의 기본 배색을 바꿉니다. 세부 부품 도색·마감·문양은 유지됩니다.','Changes base colors across modules. Detail paint, finishes and decals are preserved.')}</p>
      <label>{t('나의 배색 이름','My theme name')}<input maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button disabled={!name.trim()||project.customization.savedThemes.length>=8} onClick={()=>{const theme={id:`user-${crypto.randomUUID()}`,name:name.trim(),colors:captureColors()};onChange({...project,customization:{...project.customization,savedThemes:[...project.customization.savedThemes,theme]}});setPreset(theme.id);setName('');}}>{t('부품군 배색 저장 (최대 8개)','Save module colors (up to 8)')}</button>
      {project.customization.savedThemes.some(p=>p.id===preset)&&<button onClick={()=>{onChange({...project,customization:{...project.customization,savedThemes:project.customization.savedThemes.filter(t=>t.id!==preset)}});setPreset('dominion');}}>{t('선택한 사용자 테마 삭제','Delete selected saved theme')}</button>}
    </fieldset>
    <fieldset disabled={disabled}><legend>{t('문양·데칼','Markings & decals')}</legend>
      <label>{t('편집할 데칼','Decal to edit')}<select value={existing?.id??''} onChange={e=>{onPreview('decal');setSelected(e.target.value);const d=list.find(d=>d.id===e.target.value);if(d)setDraft({...d});}}><option value="">{t('새 데칼','New decal')}</option>{list.map((d,i)=><option key={d.id} value={d.id}>{i+1}. {kindNames[d.kind]} · {d.anchor?t('3D \uD45C\uBA74','3D surface'):lang==='ko'?DECAL_TARGETS.find(t=>t.id===d.target)?.ko:DECAL_TARGETS.find(t=>t.id===d.target)?.en}</option>)}</select></label>
      <label>{t('부착 위치','Attachment surface')}<select value={draft.target} onChange={e=>edit({...draft,target:e.target.value})}>{draft.anchor&&<option value="surface">{t('3D \uD45C\uBA74','3D surface')}</option>}{DECAL_TARGETS.map(t=><option key={t.id} value={t.id}>{lang==='ko'?t.ko:t.en}</option>)}</select></label>
      <label>{t('문양 종류','Marking type')}<select value={draft.kind} onChange={e=>edit({...draft,kind:e.target.value as Decal['kind']})}>{DECAL_KINDS.map(k=><option key={k} value={k}>{kindNames[k]}</option>)}</select></label>
      {draft.kind==='number'&&<label>{t('차량 번호·문자 (영문/숫자 12자)','Number / text (12 Latin characters)')}<input maxLength={12} value={draft.text} onChange={e=>edit({...draft,text:e.target.value.replace(/[^A-Za-z0-9 -]/g,'')})}/></label>}
      <label>{t('데칼 색상','Decal color')}<input type="color" value={draft.color} onChange={e=>edit({...draft,color:e.target.value})}/></label>
      {([['x',t('가로 위치','Horizontal position'),-.4,.4,.01],['y',t('세로 위치','Vertical position'),-.4,.4,.01],['size',t('크기','Size'),.2,1.5,.01],['rotation',t('회전','Rotation'),-180,180,1]] as const).map(([key,label,min,max,step])=><label key={key}>{label} · {key==='rotation'?`${draft[key]}°`:`${Math.round(draft[key]*100)}%`}<input type="range" min={min} max={max} step={step} value={draft[key]} onChange={e=>edit({...draft,[key]:Number(e.target.value)})}/></label>)}
      {previewControls('decal')}
      <button disabled={!canPlace||!existing&&project.customization.decals.length>=48} onClick={apply}>{existing?t('데칼 변경 적용','Apply decal changes'):t('데칼 추가','Add decal')}</button>
      <button aria-pressed={placing} onClick={()=>{onPreview('decal');onPlace3D(draft);}}>{placing?t('3D 부착 종료','Stop 3D placement'):t('3D 표면에 자유 부착','Place anywhere on 3D surface')}</button>
      {existing&&<><button onClick={()=>{update(project.customization.decals.filter(d=>d.id!==existing.id));setSelected('');}}>{t('데칼 삭제','Delete decal')}</button><button disabled={!existing.target.includes('left')&&!existing.target.includes('right')||project.customization.decals.length>=48} onClick={()=>{const target=existing.target.includes('left')?existing.target.replace('left','right'):existing.target.replace('right','left');update([...project.customization.decals,{...existing,id:crypto.randomUUID(),target,x:-existing.x,rotation:-existing.rotation}]);}}>{t('반대편에 복제','Copy to opposite side')}</button></>}
      <p className={styles.note}>{canPlace?t('적용 버튼을 눌러 반영합니다. 데칼은 부품과 함께 변형됩니다. 상부 번호를 추가하면 기본 54 표시는 가려집니다.','Press Apply to commit. Decals follow their parts during transformation. A custom roof number replaces the factory 54.'):t('선택한 부착 부품을 먼저 조립하세요.','Assemble the target module first.')}</p>
    </fieldset>
    <fieldset disabled={disabled}><legend>{t('선택형 장착품','Optional attachments')}</legend>
      {ATTACHMENTS.map((a,index)=>{const placement=project.customization.attachmentPositions[a.id];return <div key={a.id}>
        {index===4&&<p className={styles.note}>{t('스킨 외장 부품 · 특수부대 / 미라의 약탈단 (1차 형상)','Skin exterior parts · Special Forces / Mira’s Marauders (first pass)')}</p>}
        <label className={styles.check}><input type="checkbox" checked={project.customization.attachments.includes(a.id)} disabled={!project.assembled.includes(a.group)&&!placement} onChange={e=>onChange({...project,customization:{...project.customization,attachments:e.target.checked?[...project.customization.attachments,a.id]:project.customization.attachments.filter(id=>id!==a.id)}})}/>{lang==='ko'?a.ko:a.en}</label>
        <div className={styles.buttons}><button aria-pressed={placingAttachment===a.id} onClick={()=>onPlaceAttachment(a.id)}>{placingAttachment===a.id?t('위치 지정 종료','Stop placing'):t('3D 위치 지정·이동','Place or move on 3D')}</button>{placement&&<button onClick={()=>{const positions={...project.customization.attachmentPositions};delete positions[a.id];onChange({...project,customization:{...project.customization,attachmentPositions:positions}});}}>{t('기본 위치','Default position')}</button>}</div>
        {placement&&<><label>{t('장착품 회전','Accessory rotation')} · {placement.rotation}°<input type="range" min="-180" max="180" step="5" value={placement.rotation} onChange={e=>onChange({...project,customization:{...project.customization,attachmentPositions:{...project.customization.attachmentPositions,[a.id]:{...placement,rotation:Number(e.target.value)}}}})}/></label><label>{t('장착품 크기','Accessory size')} · {Math.round(placement.size*100)}%<input type="range" min=".5" max="1.5" step=".05" value={placement.size} onChange={e=>onChange({...project,customization:{...project.customization,attachmentPositions:{...project.customization.attachmentPositions,[a.id]:{...placement,size:Number(e.target.value)}}}})}/></label></>}
      </div>})}
      <p className={styles.note}>{t('기본형 외장과 별도로 부착합니다. 해당 부품군을 조립하면 선택할 수 있고, 전차·공성 변형과 저장·복원에 함께 적용됩니다.','Accessories are separate from the base model. Assemble their host module first; they follow transformation and saved projects.')}</p>
    </fieldset>
  </>;
}
