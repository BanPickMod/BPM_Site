"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/i18n/config";
import { available, commit, complete, fresh, mount, parseProject, snapshot, travel, validateKit, PLASTIC_FINISH, PAINTED_FINISH, type SurfaceFinish, type FinishMode, type Kit, type Project, type Pose } from "@/lib/workshop/project";
import { loadProject, saveProject } from "@/lib/workshop/storage";
import { canAnimateKit, mechanismForKit } from "@/lib/workshop/motion";
import type { SceneApi, SceneView } from "./scene";
import {modeColors,paintSelection,previewWeathering,emptyCustomization} from '@/lib/workshop/customization';
import {weatheringContext,type WeatheringPreview} from '@/lib/workshop/weathering-state';
import {CustomizationPanel,type Trial} from './CustomizationPanel';
import {WeatheringPanel} from './WeatheringPanel';
import {AssemblyPanel} from './AssemblyPanel';
import {sound,SOUND_STORAGE} from '@/lib/workshop/sound';
import {clampTurret,SIEGE_TURRET_LIMIT} from '@/lib/workshop/turret';
import {assemblyPlan,assemblyReason,autoAssembly,emptyAssembly,gateCount,initialPlacement,installStep,EMPTY_PLACEMENT,prepared,prepareStep,type Placement} from '@/lib/workshop/assembly';
import {rotatePlacement,rotationFits,stagedPlacement} from '@/lib/workshop/placement';
import {useRecord} from './useRecord';
import {Showcase,type Show} from './Showcase';
import {clock} from '@/lib/workshop/record';
import {SurfaceTools,type Layers,type Coat} from './SurfaceTools';
import {BuildSheet} from './BuildSheet';
import {HelpPanel} from './HelpPanel';
import {actionFor,defaultBindings,moveVector,parseBindings,keyLabel,KEY_STORAGE,type Action,type Bindings} from '@/lib/workshop/keys';
import {DEFAULT_SURFACE,type SurfaceOptions,type SurfaceAction} from '@/lib/workshop/surface-state';
import {applySurfaceAction} from '@/lib/workshop/surface-actions';
import styles from "./workshop.module.css";

const palettes = ["#405f70", "#963b32", "#315d88", "#b7a077", "#c9ccc5", "#4a5155"];
const slotNames: Record<string, [string, string]> = { armor: ["장갑", "Armor"], steel: ["금속", "Steel"], dark: ["프레임", "Frame"], light: ["발광부", "Lights"], accent: ["강조색", "Accent"], marking: ["식별 도색", "Markings"], warning: ["경고 도색", "Warning paint"], upholstery: ["좌석 내장", "Upholstery"], indicator: ["청색 표시등", "Cyan indicators"] };
function HexInput({ color, onColor }: { color: string; onColor: (s: string) => void }) {
  const [draft, setDraft] = useState(color);
  return <input aria-label="HEX" value={draft} maxLength={7} onChange={e => { setDraft(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onColor(e.target.value); }} onBlur={() => { if (!/^#[0-9a-f]{6}$/i.test(draft)) setDraft(color); }} onFocus={e => e.target.select()} />;
}
function channels(hex: string) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
function toHex(values: number[]) { return "#" + values.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
function hsv(hex: string) {
  const [r, g, b] = channels(hex).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return [Math.round(h), Math.round(max ? d / max * 100 : 0), Math.round(max * 100)];
}
function fromHsv(values: number[]) {
  const [h, s, v] = [values[0] / 60, values[1] / 100, values[2] / 100], c = v * s, x = c * (1 - Math.abs(h % 2 - 1)), m = v - c;
  const rgb = h < 1 ? [c,x,0] : h < 2 ? [x,c,0] : h < 3 ? [0,c,x] : h < 4 ? [0,x,c] : h < 5 ? [x,0,c] : [c,0,x];
  return toHex(rgb.map(n => (n + m) * 255));
}

export function Workbench({ lang }: { lang: Lang }) {
  const t = (ko: string, en: string) => lang === "ko" ? ko : en;
  const host = useRef<HTMLDivElement>(null), api = useRef<SceneApi | null>(null);
  const kitRef = useRef<Kit | null>(null), projectRef = useRef<Project | null>(null);
  const busyRef = useRef(false), selectedRef = useRef("");
  const [kit, setKit] = useState<Kit | null>(null), [project, setProject] = useState<Project | null>(null);
  const [selected, setSelected] = useState("");
  const [selectedDetail,setSelectedDetail]=useState(''),[detailSearch,setDetailSearch]=useState('');
  const [assemblyStep,setAssemblyStep]=useState(''),[placement,setPlacement]=useState<Placement>(()=>initialPlacement('normal')),[hint,setHint]=useState(0);
  const [exploded, setExploded] = useState(false), [reduced, setReduced] = useState(false), [quality, setQuality] = useState(false);
  const [cutaway, setCutaway] = useState(false), [hatchesOpen, setHatchesOpen] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<number | undefined>();
  const [trackDistance, setTrackDistance] = useState(0), [compression, setCompression] = useState(0);
  const [speed, setSpeed] = useState(2), [motionProgress, setMotionProgress] = useState(0);
  const [busy, setBusy] = useState(false), [paused, setPaused] = useState(false), [cancelling, setCancelling] = useState(false);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [storage, setStorage] = useState("loading"), [storageEnabled, setStorageEnabled] = useState(false);
  const [retry, setRetry] = useState(0), [color, setColor] = useState("#405f70"), [scope, setScope] = useState("part"), [slot, setSlot] = useState("armor"), [symmetric, setSymmetric] = useState(true);
  const [customPalette, setCustomPalette] = useState<string[]>([]);
  const [finishDraft, setFinishDraft] = useState<SurfaceFinish>({...PAINTED_FINISH});
  const [weatheringPreview,setWeatheringPreview]=useState<WeatheringPreview>();
  // An unapplied choice shown on the model; never saved or added to history.
  const [trial,setTrial]=useState<Trial>(),[live,setLive]=useState(true);
  const [surface,setSurface]=useState<SurfaceOptions>(DEFAULT_SURFACE),[surfaceDecal,setSurfaceDecal]=useState('');
  const [recent,setRecent]=useState<string[]>([]),[layers,setLayers]=useState<Layers>({strokes:true,decals:true,weathering:true}),[compare,setCompare]=useState(false);
  const [sheetOpen,setSheetOpen]=useState(true);
  const [keys,setKeys]=useState<Bindings>(defaultBindings),[help,setHelp]=useState(false),[xray,setXray]=useState(false),[drive,setDrive]=useState(false),[tries,setTries]=useState(0);
  const [turret,setTurret]=useState(0),[audible,setAudible]=useState(true);
  const [resetPending, setResetPending] = useState(false), [replacePending, setReplacePending] = useState<Project | null>(null);
  const [rotating, setRotating] = useState(false), [notice, setNotice] = useState("");
  const [tab, setTab] = useState("paint"), [manualOpen, setManualOpen] = useState(true), [panelOpen, setPanelOpen] = useState(true), [fullscreen, setFullscreen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const [show, setShow] = useState<Show | undefined>();
  const record = useRecord(() => { const k = kitRef.current, p = projectRef.current; return !!k && !!p && !complete(p, k); });
  const currentView = useRef<SceneView | null>(null);
  const saveQueue = useRef(Promise.resolve());
  function finishFor(mode: FinishMode, id: string, key: string) {
    const group=kitRef.current?.details?.find(d=>d.id===id)?.group??id;
    return {...(projectRef.current?.finishes[`${mode}:${id}:${key}`] ?? projectRef.current?.finishes[`${mode}:${group}:${key}`] ?? (mode === "expert" ? PLASTIC_FINISH : mode==='hard' ? {...PLASTIC_FINISH,roughness:.72,texture:true,normal:.18} : PAINTED_FINISH))};
  }
  function choose(id: string,detail?:string) {
    if(selectedRef.current!==id)setAssemblyStep('');
    selectedRef.current = id; setSelected(id);
    const did=detail??kitRef.current?.details?.find(d=>d.group===id)?.id??'';
    setSelectedDetail(did);setDetailSearch('');
    if(projectRef.current?.mode==='expert')setScope('detail');
    if(projectRef.current?.mode==='normal')setPlacement(stagedPlacement(id));
    const slots = projectRef.current?.mode==='expert' ? kitRef.current?.details?.find(d=>d.id===did)?.slots : kitRef.current?.parts.find(p => p.id === id)?.slots;
    if (slots?.length) { const key=slots.includes("armor") ? "armor" : slots[0]; setSlot(key); setFinishDraft(finishFor(projectRef.current?.mode ?? "normal",projectRef.current?.mode==='expert'?did:id,key)); }
  }
  function chooseAssembly(id:string) {
    setSurface(v=>({...v,tool:'orbit'}));
    const k=kitRef.current,p=projectRef.current;if(!k||!p)return;
    setTries(0);
    if(!id){setAssemblyStep('');return;}
    const step=assemblyPlan(k,p.mode).find(s=>s.id===id);if(!step)return;
    choose(step.group,step.details[0]);setAssemblyStep(id);setPlacement(initialPlacement(p.mode,step.group));setHint(p.mode==='hard'?2:0);setExploded(false);
  }
  /** Hard/expert keep one loose part ready: the first step that can be mounted now. */
  function advance(group?:string) {
    const k=kitRef.current,p=projectRef.current;if(!k||!p||p.mode==='normal')return;
    const open=assemblyPlan(k,p.mode).filter(s=>!assemblyReason(p,k,s));
    const step=open.find(s=>s.group===group)??open[0];
    if(step)chooseAssembly(step.id);else setAssemblyStep('');
  }
  function pick(id:string,detail?:string) {
    const changed=selectedRef.current!==id;choose(id,detail);setNotice('');
    if(changed)advance(id);
  }
  function selectDetail(id:string) {
    setSelectedDetail(id);
    const slots=kitRef.current?.details?.find(d=>d.id===id)?.slots??[];
    const key=slot==='all'||slots.includes(slot)?slot:slots[0]??'all';setSlot(key);
    setFinishDraft(finishFor(projectRef.current?.mode??'normal',id,key));
  }
  function put(p: Project) { setTrial(undefined); const old = projectRef.current; if (old && (old.pose !== p.pose || old.mode !== p.mode || old.assembled.length !== p.assembled.length)) setDrive(false); if (old && (old.mode !== p.mode || old.assembled.length !== p.assembled.length)) setTurret(0); else if (old && old.pose !== p.pose) setTurret(v => clampTurret(v, p.pose)); if (old && old.mode === p.mode && (p.assembled.length > old.assembled.length || p.assembly.installed.length > old.assembly.installed.length)) sound.snap(); projectRef.current = p; setProject(p); if (kitRef.current) record.observe(p, complete(p, kitRef.current));setWeatheringPreview(undefined); setReviewProgress(undefined); setTrackDistance(0); setCompression(0); }
  function assemble(id: string) {
    const k = kitRef.current, p = projectRef.current;
    if (!k || !p || busyRef.current) return;
    const next = mount(p, k, id);
    if (next === p) { setError(t("선행 부품과 전차 모드를 확인하세요.", "Check prerequisites and tank mode.")); return; }
    put(next); choose(k.parts.find(part => available(next, part))?.id ?? id); setError("");
  }
  function changeMode(mode: FinishMode) {
    const p = projectRef.current;
    if (!p || p.mode === mode || busyRef.current) return;
    put(commit(p, { ...snapshot(p), mode }));
    setAssemblyStep(''); setRotating(false); setNotice('');
    setPlacement(mode === 'normal' ? stagedPlacement(selectedRef.current) : initialPlacement(mode));
    setHint(mode === 'hard' ? 2 : 0);
    setScope(mode === 'expert' ? 'detail' : 'part');
    if (mode === 'expert') selectDetail(selectedDetail); else setFinishDraft(finishFor(mode, selectedRef.current, slot));
    advance(selectedRef.current);
  }
  function applyAssembly(value: Parameters<typeof commit>[1]) {
    const k = kitRef.current, p = projectRef.current;
    if (!k || !p) return;
    put(commit(p, value));
    const step = assemblyPlan(k, p.mode).find(s => s.id === assemblyStep);
    if (step && assemblyReason(projectRef.current!, k, step) === 'done') advance(step.group);
  }
  function tryMount(value: Placement) {
    const k = kitRef.current, p = projectRef.current;
    if (!k || !p || p.mode === 'normal') return;
    const step = assemblyPlan(k, p.mode).find(s => s.id === assemblyStep);
    if (!step) return;
    if (assemblyReason(p, k, step)) return setNotice(t("선행 부품을 먼저 장착하세요.", "Mount the prerequisite parts first."));
    if (!prepared(p, k, step)) return setNotice(p.mode === 'expert' ? t("게이트 절단과 샌딩을 먼저 끝내세요.", "Cut the gates and sand first.") : t("러너에서 먼저 분리하세요.", "Release it from the runner first."));
    if (!rotationFits(p.mode, value)) return setNotice(t("위치는 맞았습니다. 방향을 돌려 맞추세요.", "Position fits. Now turn it into place."));
    const next = installStep(p, k, step, value);
    if (next === p) return setNotice(t("위치를 조금 더 맞추세요.", "Nudge it closer."));
    applyAssembly(next); setNotice(t(`${step.name.ko} 장착 완료`, `Mounted ${step.name.en}`));
  }
  function settle(value: Placement, snapped: boolean, depthOff?: boolean) {
    setPlacement(value); setNotice('');
    const p = projectRef.current;
    if (!p) return;
    // Only a drag reports depthOff; turning with buttons is not a failed attempt.
    if (depthOff !== undefined && !snapped) setTries(n => n + 1);
    if (depthOff) return setNotice(t("화면 위치는 맞았습니다. 끄는 중 휠로 앞뒤 깊이를 맞추세요.", "Lined up on screen. Use the wheel while dragging to fix the depth."));
    if (p.mode === 'normal') { if (snapped) assemble(selectedRef.current); return; }
    if (snapped || Math.hypot(...value.offset) < .001 && rotationFits(p.mode, value)) tryMount(value);
  }
  function turn(axis: 0 | 1 | 2) { settle(rotatePlacement(placement, axis, 90), false); }
  function reveal(level: number) { if (level > hint) record.hint(); setHint(level); setTries(0); }
  function nextHint() {
    if (hint < 4) { reveal(hint + 1); setNotice(''); return; }
    record.hint(); settle(structuredClone(EMPTY_PLACEMENT), false);
  }
  function openShow() {
    const k = kitRef.current, p = projectRef.current;
    if (!k || !p || busyRef.current) return;
    if (!complete(p, k)) return setError(t("조립을 끝낸 작품만 전시할 수 있습니다.", "Finish the assembly to open the showcase."));
    setExploded(false); setCutaway(false); setHatchesOpen(false); setReviewProgress(undefined); setWeatheringPreview(undefined); setError("");
    setShow({ backdrop: "studio", spin: !reduced });
  }
  function restartAssembly() {
    const k = kitRef.current, p = projectRef.current;
    if (!k || !p) return;
    put(commit(p, { ...snapshot(p), pose: 'tank', assembled: [], assembly: emptyAssembly() }));
    setExploded(false); setNotice(''); setAssemblyStep('');
    choose(k.parts[0].id); advance(k.parts[0].id);
  }
  function directPaint(action:SurfaceAction) {
    const p=projectRef.current,k=kitRef.current;if(!p||!k||busyRef.current)return;
    if(action.type==='selectDecal'){setSurfaceDecal(action.id);return;}
    if(action.type==='pick'){setColor(action.color);return;}
    try {
      const next=applySurfaceAction(p,k,action);
      if(next!==p){put(commit(p,next));setReviewProgress(reviewProgress);setTrackDistance(trackDistance);setCompression(compression);setError('');}
      if(action.type==='decal')setSurfaceDecal(action.decal.id);
      const used=action.type==='stroke'?action.stroke.color:action.type==='fill'?action.color:undefined;
      if(used&&next!==p){const list=[used,...recent.filter(c=>c!==used)].slice(0,8);setRecent(list);try{localStorage.setItem('bpm.workshop.recent',JSON.stringify(list));}catch{/* Recent colours are a convenience. */}}
    } catch {setError(t('도색을 저장하지 못했습니다. 붓 레이어 한도(160획·8192점), 데칼 한도(48개)와 조립 상태를 확인하세요.','Could not save paint. Check the layer limits (160 strokes / 8192 samples, 48 decals) and assembled parts.'));}
  }
  function surfacer() {
    if(!project||!kit||busy)return;
    const next=paintSelection(project,kit,kit.parts[0].id,'','all',false,'all','#8d9296');
    const detailColors=Object.fromEntries(Object.entries(next.customization.detailColors).filter(([key])=>!key.startsWith(`${project.mode}:`)));
    put(commit(project,{...next,customization:{...next.customization,detailColors}}));
  }
  function coat(kind:Coat) {
    if(!project||!kit||busy)return;
    const roughness={matte:.9,semi:.55,gloss:.15}[kind],finishes={...project.finishes};
    for(const [key,value] of Object.entries(finishes))if(key.startsWith(`${project.mode}:`))finishes[key]={...value,roughness};
    for(const part of kit.parts)for(const key of part.slots)finishes[`${project.mode}:${part.id}:${key}`]={...finishFor(project.mode,part.id,key),roughness};
    put(commit(project,{...snapshot(project),finishes}));
  }
  const calm=()=>setError(t('모션 감소가 켜져 있습니다. 보기 탭에서 끄면 주행·발사 효과를 볼 수 있습니다.','Reduced motion is on. Turn it off in the View tab to see driving and firing.'));
  function toggleDrive() {
    const k=kitRef.current,p=projectRef.current;if(!k||!p||busyRef.current)return;
    if(drive)return setDrive(false);
    if(reduced)return calm();
    if(!complete(p,k)||p.pose!=='tank')return setError(t('조립을 끝내고 전차 모드에서 주행할 수 있습니다.','Finish the assembly and use tank mode to drive.'));
    setExploded(false);setCutaway(false);setDrive(true);
  }
  function shoot() {
    if(busyRef.current)return;
    if(reduced)return calm();
    api.current?.fire();
  }
  function turnTurret(direction:number) {
    const k=kitRef.current,p=projectRef.current;if(!k||!p||busyRef.current)return;
    if(!complete(p,k))return setError(t('조립을 끝내면 포탑을 돌릴 수 있습니다.','Finish the assembly to turn the turret.'));
    setExploded(false);setCutaway(false);setSurface(v=>({...v,tool:'orbit'}));
    setTurret(v=>clampTurret(v+direction*(p.pose==='siege'?5:15),p.pose));
  }
  function toggleSound() {
    const next=!audible;setAudible(next);sound.setEnabled(next);
    try{localStorage.setItem(SOUND_STORAGE,next?'on':'off');}catch{/* The choice still applies to this visit. */}
    if(next)sound.snap();
  }
  useEffect(()=>()=>sound.silence(),[]);
  function saveKeys(next:Bindings) {setKeys(next);try{localStorage.setItem(KEY_STORAGE,JSON.stringify(next));}catch{/* Bindings still apply to this visit. */}}
  const surfaceRef=useRef(directPaint);
  const mountRef = useRef(assemble), pickRef = useRef(pick), settleRef = useRef(settle);
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  // Held movement keys, by physical key so Shift or an input method cannot leave one stuck.
  const heldRef = useRef(new Map<string, Action>());
  useEffect(() => {
    mountRef.current = assemble; pickRef.current = pick; settleRef.current = settle;
    surfaceRef.current=directPaint;
    keyRef.current = e => {
      const p = projectRef.current;
      if (!p || (e.target instanceof Element && e.target.closest('input:not([type=range]),select,textarea'))) return;
      const key = e.key.toLowerCase();
      // A Korean input method reports Hangul in e.key, so fall back to the physical key.
      const action = actionFor(keys, /^Key[A-Z]$/.test(e.code) && !/^[a-z]$/.test(key) ? e.code.slice(3) : key);
      // Moving the view also works during a transform and in the exhibition.
      if ((action === 'moveForward' || action === 'moveLeft' || action === 'moveBack' || action === 'moveRight')
        && !e.ctrlKey && !e.metaKey && !e.altKey && !help && !(e.target instanceof Element && e.target.closest('dialog'))) {
        e.preventDefault(); heldRef.current.set(e.code, action);
        api.current?.move(...moveVector(heldRef.current.values()));
        return;
      }
      if (busyRef.current) return;
      if (show) { if (key === 'escape') setShow(undefined); return; }
      if (e.ctrlKey || e.metaKey) {
        const direction = key === 'y' || key === 'z' && e.shiftKey ? 'redo' : key === 'z' ? 'undo' : undefined;
        if (direction) { e.preventDefault(); put(travel(p, direction)); }
        return;
      }
      if (e.altKey || help || (e.target instanceof Element && e.target.closest('dialog'))) return;
      if (!action) return;
      if (action === 'help') return setHelp(true);
      if (action === 'xray') return setXray(v => !v);
      if (action === 'drive') return toggleDrive();
      if (action === 'fire') return shoot();
      if (action === 'turretLeft' || action === 'turretRight') return turnTurret(action === 'turretLeft' ? 1 : -1);
      if (p.mode === 'normal') return;
      if (action === 'smaller' || action === 'larger') return setSurface(v => ({ ...v, radius: Math.max(.01, Math.min(.25, v.radius + (action === 'larger' ? .01 : -.01))) }));
      if (action === 'orbit' || action === 'brush' || action === 'fill' || action === 'pick' || action === 'mask' || action === 'erase' || action === 'decal') {
        if (action !== 'orbit') { setPanelOpen(true); setTab(action === 'decal' ? 'decal' : 'paint'); }
        return setSurface(v => ({ ...v, tool: action }));
      }
      if (!assemblyStep) return;
      if (action === 'rings') setRotating(v => !v);
      else if (action === 'hint') nextHint();
      else turn(action === 'turnX' ? 0 : action === 'turnY' ? 1 : 2);
    };
  });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => keyRef.current(e);
    const changed = () => setFullscreen(document.fullscreenElement === root.current);
    const release = (e: KeyboardEvent) => { if (heldRef.current.delete(e.code)) api.current?.move(...moveVector(heldRef.current.values())); };
    // A key released while the window is away never reports keyup.
    const stop = () => { heldRef.current.clear(); api.current?.move(0, 0); };
    window.addEventListener('keydown', keys); document.addEventListener('fullscreenchange', changed);
    window.addEventListener('keyup', release); window.addEventListener('blur', stop);
    return () => { window.removeEventListener('keydown', keys); document.removeEventListener('fullscreenchange', changed); window.removeEventListener('keyup', release); window.removeEventListener('blur', stop); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function init() {
      try {
        const response = await fetch("/workshop/crucio/kit.json", { signal: controller.signal });
        if (!response.ok) throw Error("Kit unavailable");
        const k = await response.json() as Kit; validateKit(k);
        let p = fresh(k), canSave = true;
        try {
          const stored = await loadProject();
          if (stored) p = parseProject(stored, k);
        } catch { canSave = false; }
        if (cancelled) return;
        record.load();
        kitRef.current = k; setKit(k); put(p);
        const first = k.parts.find(part => available(p, part))?.id ?? k.parts[0].id;
        choose(first); advance(first);
        setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        setStorageEnabled(canSave); setStorage(canSave ? "saved" : "error");
        try { const on = localStorage.getItem(SOUND_STORAGE) !== 'off'; sound.setEnabled(on); setAudible(on); setKeys(parseBindings(localStorage.getItem(KEY_STORAGE))); const used = JSON.parse(localStorage.getItem("bpm.workshop.recent") || "[]"); if (Array.isArray(used)) setRecent(used.filter(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8)); } catch { /* Preferences are optional. */ }
        try { const colors = JSON.parse(localStorage.getItem("bpm.workshop.palette") || "[]"); if (Array.isArray(colors)) setCustomPalette(colors.filter(c => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 12)); } catch { /* Project saving is independent of palette storage. */ }
      } catch { if (!cancelled) setError(t("키트를 불러오지 못했습니다. 새로고침 후 다시 시도하세요.", "Could not load the kit. Refresh to retry.")); }
    }
    void init();
    return () => { cancelled = true; controller.abort(); };
    // The kit and saved project are loaded once; language switches remount the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!kit || !host.current) return;
    let cancelled = false;
    import("./scene").then(({ mountScene }) => mountScene(host.current!, kit, id => mountRef.current(id), (id, detail) => pickRef.current(id, detail), () => {
      busyRef.current = false; setBusy(false); setPaused(false); setCancelling(false); setReviewProgress(undefined);
      setReady(false); setError(t("3D 화면이 중단되었습니다. 다시 불러오기를 눌러주세요.", "3D context lost. Reload the view."));
    }, setMotionProgress, (value, snapped, depthOff) => settleRef.current(value, snapped, depthOff),action=>surfaceRef.current(action))).then(scene => {
      if (cancelled) { scene.dispose(); return; }
      api.current = scene; if (currentView.current) scene.update(currentView.current);
      setReady(true);
    }).catch(() => { if (!cancelled) { setReady(false); setError(t("3D 로딩 실패. WebGL 지원과 연결을 확인하세요.", "3D load failed. Check WebGL and your connection.")); } });
    return () => { cancelled = true; api.current?.dispose(); api.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit, retry]);
  // A preview lasts while its tab and, for paint and finish, its target stay the same.
  const targetKey = `${tab}:${weatheringContext(project?.mode ?? 'normal', selected, selectedDetail, scope, slot, symmetric)}`, formKey = `${tab}:${project?.mode}`;
  const trialKey = (kind: Trial['kind']) => kind === 'paint' || kind === 'finish' ? targetKey : formKey;
  const activeStep = !kit || !project ? '' : project.mode !== 'normal' ? assemblyStep : kit.parts.some(p => p.id === selected && available(project, p)) ? selected : '';
  useEffect(() => {
    if (!project) return;
    const tried=trial&&live&&!show&&!busy&&trial.key===(trial.kind==='paint'||trial.kind==='finish'?targetKey:formKey)&&(project.mode==='normal'||tab==='finish'||surface.tool==='orbit')?{...project,...trial.change(project)}:project;
    const rendered=kit?previewWeathering(tried,kit,weatheringPreview,weatheringContext(project.mode,selected,selectedDetail,scope,slot,symmetric)):tried;
    // Compare and layer visibility change the picture only; the saved project stays as it is.
    const c=rendered.customization;
    const seen=compare?{...rendered,colors:{},expertColors:{},finishes:{},customization:emptyCustomization()}
      :layers.strokes&&layers.decals&&layers.weathering?rendered:{...rendered,customization:{...c,strokes:layers.strokes?c.strokes:[],decals:layers.decals?c.decals:[],weathering:layers.weathering?c.weathering:{}}};
    const tool=busy||show||exploded||drive||(project.mode==='normal'&&!['decal','attachment'].includes(surface.tool))||!['paint','decal'].includes(tab)?'orbit':surface.tool;
    // Painting and decals are placed with the gun to the front.
    currentView.current = { turret:tool==='orbit'?turret:0, surface:{...surface,tool,color,symmetric}, xray:xray&&!show, drive:drive&&!reduced&&!busy, lang, project:seen, selected, selectedDetail:scope==='detail'&&!show?selectedDetail:undefined, assemblyStep:show?'':activeStep,placement,hint,rotating:rotating&&project.mode!=='normal'&&!show, show, exploded, reduced, quality, speed, cutaway, hatchesOpen, reviewProgress, trackDistance, compression };
    api.current?.update(currentView.current);
  }, [project, kit, weatheringPreview, symmetric, selected, selectedDetail, scope, slot, activeStep,placement,hint,rotating,show, exploded, reduced, quality, speed, cutaway, hatchesOpen, reviewProgress, trackDistance, compression,surface,color,tab,busy,compare,layers,xray,lang,drive,turret,trial,live,targetKey,formKey]);
  useEffect(() => {
    if (!project || !storageEnabled) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setStorage("saving");
      // Serialize transactions so an older checkpoint cannot overwrite a newer one.
      saveQueue.current = saveQueue.current.catch(() => {}).then(() => saveProject(project)).then(() => { if (!cancelled) setStorage("saved"); }).catch(() => { if (!cancelled) setStorage("error"); });
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [project, storageEnabled]);
  function transform() {
    if (!kit || !(canAnimateKit(kit) || kit.poses?.siege) || !project || !ready || !api.current || busyRef.current || !complete(project, kit)) return;
    const target: Pose = project.pose === "tank" ? "siege" : "tank";
    if (!canAnimateKit(kit)) {
      setExploded(false); put(commit(project, { ...snapshot(project), pose: target })); return;
    }
    setDrive(false); setMotionProgress(reviewProgress ?? (project.pose === "siege" ? 1 : 0));
    setReviewProgress(undefined); setTrackDistance(0); setCompression(0);
    setExploded(false); busyRef.current = true; setBusy(true); setPaused(false);
    api.current?.animate(target, () => {
      const current = projectRef.current!;
      put(commit(current, { ...snapshot(current), pose: target }));
      busyRef.current = false; setBusy(false); setPaused(false);
    });
  }
  function seekMotion(progress: number) {
    if (!Number.isFinite(progress) || cancelling || reduced) return;
    const value = Math.max(0, Math.min(1, progress));
    if (busyRef.current) { api.current?.seek(value); setPaused(true); }
    else setReviewProgress(value);
    setMotionProgress(value);
  }
  function cancel() {
    if (!busy || cancelling) return;
    setCancelling(true); setPaused(false);
    api.current?.cancel(() => { busyRef.current = false; setBusy(false); setCancelling(false); });
  }
  function tryOut(kind: Trial['kind'], change?: Trial['change']) {
    setTrial(change && { kind, key: trialKey(kind), change });
    // The decal tab shares its drag with the paint tools, so previews put the tool down.
    if (change && (kind === 'theme' || kind === 'decal')) setSurface(v => v.tool === 'orbit' ? v : { ...v, tool: 'orbit' });
  }
  function pickColor(next: string) {
    setColor(next);
    if (kit) tryOut('paint', p => paintSelection(p, kit, selected, selectedDetail, scope, symmetric, slot, next));
  }
  function editFinish(next: SurfaceFinish) {
    setFinishDraft(next);
    if (kit) tryOut('finish', p => paintSelection(p, kit, selected, selectedDetail, scope, symmetric, slot, undefined, next));
  }
  const trialControls = (...kinds: Trial['kind'][]) => <>
    <label className={styles.check}><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />{t("실시간 미리보기 · 끄면 적용 전과 비교", "Live preview · turn off to compare before applying")}</label>
    {live && trial && kinds.includes(trial.kind) && trial.key === trialKey(trial.kind) && <p role="status" className={styles.note}>{t("미리보기 중입니다. 적용을 눌러야 저장됩니다.", "Previewing. Press Apply to save.")}</p>}
  </>;
  function paint() {
    if (!project || !kit || busy) return;
    put(commit(project,paintSelection(project,kit,selected,selectedDetail,scope,symmetric,slot,color)));
  }
  function applyFinish(reset = false) {
    if (!project || !kit || busy) return;
    put(commit(project,paintSelection(project,kit,selected,selectedDetail,scope,symmetric,slot,undefined,finishDraft,reset)));
  }
  async function importFile(file: File | undefined) {
    if (!file || !kit || busy) return;
    try {
      if (file.size > 32_000_000) throw Error("Too large");
      const imported = parseProject(JSON.parse(await file.text()), kit);
      setReplacePending(imported);
    } catch { setError(t("가져오기 실패: 파일 형식·버전·부품 상태를 확인하세요. 현재 작업은 보존됩니다.", "Import rejected: check format, version and parts. Current work is preserved.")); }
  }
  function exportProject() {
    if (!project) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "crucio-project.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const part = kit?.parts.find(p => p.id === selected);
  const next = kit && project ? kit.parts.find(p => available(project, p)) : undefined;
  const disabled = busy || !project;
  const rgb = channels(color), hsvValues = hsv(color);
  const mechanism = kit ? mechanismForKit(kit) : undefined;
  const phase = mechanism?.phases.filter(p => p.at <= motionProgress).at(-1);
  const canTransform = kit ? canAnimateKit(kit) : false;
  const displayedProgress = busy ? motionProgress : reviewProgress ?? (project?.pose === "siege" ? 1 : 0);
  const canReviewPose = !!kit?.poses?.siege;
  const step = kit && project ? assemblyPlan(kit, project.mode).find(s => s.id === activeStep) : undefined;
  const finished = !!kit && !!project && complete(project, kit);
  const isPrepared = !!kit && !!project && !!step && prepared(project, kit, step);
  const cutMask = step && project ? project.assembly.gates[step.details[0]] ?? 0 : 0;
  const nextGate = step && project?.mode === 'expert' ? Array.from({ length: gateCount(kit!.details!.find(d => d.id === step.details[0])!.label) }, (_, i) => i).find(i => !(cutMask & (1 << i))) : undefined;
  const modes: [FinishMode, string, string][] = [["normal", t("노말", "Normal"), t("목표를 보며 부품군 22개 끌어 놓기", "Drag 22 modules onto visible targets")], ["hard", t("하드", "Hard"), t("목표 영역만 보고 방향 맞추기", "Orient parts into an outlined area")], ["expert", t("전문가", "Expert"), t("목표 표시 없이 절단 · 샌딩 · 정밀 장착", "No target shown: cut, sand and fit")]];
  const { run, best: bests } = record.records, best = project ? bests[project.mode] : undefined;
  const timed = run.done && !run.mixed && run.mode === project?.mode ? clock(run.seconds) : "";
  const hintText = !step || !kit ? '' : hint === 1 ? t("순서: 기초 구조 → 기계 기구 → 외장. 선행 부품군: ", "Order: structure → mechanisms → armor. Needs: ") + (kit.parts.find(p => p.id === step.group)!.dependsOn.join(', ') || t("없음", "none"))
    : hint === 2 ? t("테두리 안, 반짝이는 점이 결합점입니다.", "The outline and the pulsing dot mark the joint.") : hint === 3 ? t("하늘색 모형이 정확한 위치와 방향입니다.", "The cyan ghost is the exact position and orientation.") : hint >= 4 ? t("한 번 더 누르면 자동으로 맞춥니다.", "Press once more to align automatically.") : '';
  const plate = [t("크루시오 공성 전차", "Crucio Siege Tank"), modes.find(m => m[0] === (project?.mode ?? "normal"))![1], timed, t("팬 제작 모형", "Fan-made model")].filter(Boolean).join(" · ");
  const tabs = [["paint", t("도색", "Paint")], ["finish", t("마감", "Finish")], ["decal", t("문양", "Markings")], ["view", t("보기", "View")], ["file", t("파일", "File")]];
  return <section ref={root} className={styles.workshop} data-show={!!show} aria-label={t("병기창 작업대", "Armory workbench")}>
    <div className={styles.heading}>
      <div className={styles.title}><h1>{t("병기창", "Armory")}</h1><p>{t("크루시오 공성 전차", "Crucio Siege Tank")} · {modes.find(m => m[0] === (project?.mode ?? "normal"))![2]}</p><span className={styles.badge}>{t("팬 제작", "Fan-made")}</span></div>
      <div className={styles.status} role="status">{storage === "saved" ? t("이 브라우저에 자동 저장됨", "Saved in this browser") : storage === "saving" ? t("저장 중…", "Saving…") : storage === "error" ? t("저장/복원 실패 — JSON으로 보관하세요. 저장 재시도는 현재 작업으로 저장본을 교체합니다.", "Save/restore failed — export JSON. Retry replaces the saved checkpoint with this project.") : t("작업 불러오는 중…", "Loading project…")}{storage === "error" && <button onClick={() => { setStorageEnabled(true); if (project) void saveProject(project).then(() => setStorage("saved")).catch(() => setStorage("error")); }}>{t("저장 재시도", "Retry saving")}</button>}</div>
      <div className={styles.modes} role="group" aria-label={t("제작 난이도", "Difficulty")}>{modes.map(([id, label, about]) => <button key={id} title={about} disabled={disabled} aria-pressed={project?.mode === id} onClick={() => changeMode(id)}>{label}</button>)}</div>
      <div className={styles.view}>
        <button className={styles.primary} disabled={disabled || !ready} onClick={openShow}>{t("전시", "Showcase")}</button>
        <button aria-pressed={manualOpen} onClick={() => setManualOpen(v => !v)}>{t("설명서", "Manual")}</button>
        <button aria-pressed={panelOpen} onClick={() => setPanelOpen(v => !v)}>{t("꾸미기", "Customize")}</button>
        <button aria-haspopup="dialog" title={`${t("도움말", "Help")} (${keyLabel(keys.help)})`} onClick={() => setHelp(true)}>{t("도움말", "Help")}</button>
        <button aria-pressed={fullscreen} onClick={() => { void (fullscreen ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => setError(t("전체 화면을 열 수 없습니다.", "Fullscreen is unavailable."))); }}>{fullscreen ? t("전체 화면 끝내기", "Exit fullscreen") : t("전체 화면", "Fullscreen")}</button>
      </div>
    </div>
    {error && <div className={styles.error} role="alert">{error}<button onClick={() => setError("")}>{t("닫기", "Dismiss")}</button></div>}
    <div className={styles.layout} data-manual={manualOpen} data-panel={panelOpen}>
      <aside className={styles.instructions} hidden={!manualOpen}>{kit&&project&&project.mode!=='normal'?<AssemblyPanel key={project.mode} kit={kit} project={project} group={selected} selected={assemblyStep} placement={placement} hint={hint} disabled={disabled||!ready} lang={lang} onSelect={chooseAssembly} onGroup={pick} onPlacement={setPlacement} onHint={reveal} onAssist={record.hint} onFocus={()=>api.current?.focusAssembly()} onChange={applyAssembly} sheet={manualOpen&&step?<BuildSheet open={sheetOpen} onOpen={setSheetOpen} api={api} ready={ready} kit={kit} step={step} mode={project.mode} lang={lang}/>:null}/>:<><h2>{t("조립 설명서", "Assembly manual")}</h2><p>{t("주황색 부품을 마우스로 끌어 하늘색 위치에 놓으면 장착됩니다. 빈 곳을 끌면 시점이 돌아갑니다.", "Drag the amber part onto the cyan guide to mount it. Drag empty space to orbit.")}</p><progress value={project?.assembled.length ?? 0} max={kit?.parts.length ?? 1} aria-label={t("조립 진행률", "Assembly progress")} /><div className={styles.counter}>{project?.assembled.length ?? 0} / {kit?.parts.length ?? "—"} {t("부품군", "modules")}</div>
        {kit?.details && <p className={styles.note}>{t(`전문가 세부 부품 ${kit.details.length}개 · 노말 조립 ${kit.parts.length}단계`, `${kit.details.length} expert parts · ${kit.parts.length} normal steps`)}</p>}
        {kit && part && manualOpen && project?.mode === "normal" && <BuildSheet open={sheetOpen} onOpen={setSheetOpen} api={api} ready={ready} kit={kit} step={assemblyPlan(kit, "normal").find(s => s.id === part.id)!} mode="normal" lang={lang} />}
        <div className={styles.parts}>{kit?.parts.map(p => <button key={p.id} disabled={busy} onClick={() => { choose(p.id); setResetPending(false); }} aria-pressed={selected === p.id} className={selected === p.id ? styles.selected : ""}><span>{project?.assembled.includes(p.id) ? "✓" : p.id}</span><span>{p.name[lang]}{p.detailIds && <small className={styles.detailCount}> · {p.detailIds.length}</small>}</span></button>)}</div>
        <div className={styles.guide}><strong>{part?.id} {part?.name[lang]}</strong><p>{part?.dependsOn.length ? t("선행 부품: ", "Prerequisites: ") + part.dependsOn.join(", ") : t("첫 부품입니다. 하부 섀시부터 시작하세요.", "Start with the lower chassis.")}</p><p>{project?.pose === "siege" ? t("조립하려면 전차 모드로 복귀하세요.", "Return to tank mode to assemble.") : part && project?.assembled.includes(part.id) ? t("장착 완료. 오른쪽에서 도색할 수 있습니다.", "Mounted. Paint it using the panel on the right.") : t("하늘색이 정확한 결합 위치입니다. 방향은 자동 보정됩니다.", "Cyan marks the exact mount. Orientation is corrected automatically.")}</p></div>
      </>}</aside>
      <div className={styles.stage}>
        <div ref={host} className={styles.canvas} aria-label={t("3D 전차. 설명서와 장착 버튼으로도 조작할 수 있습니다.", "3D tank. Assembly is also available through the manual and mount button.")} />
        <div className={styles.hud}><span>{busy ? t("기믹 동작", "Mechanism") : t("조립 단계", "Assembly step")}</span><strong>{busy ? paused ? "PAUSED" : cancelling ? "RETURNING" : "TRANSFORMING" : project && kit && complete(project, kit) ? "READY" : part?.id ?? "…"}</strong><span>{busy && phase ? phase[lang] : project?.pose === "siege" ? t("공성 모드", "Siege mode") : t("전차 모드", "Tank mode")}</span>{busy && <progress value={motionProgress} max={1} aria-label={t("기믹 전개율", "Deployment progress")} />}
          {project && <span className={styles.record}>{run.mixed ? t("연습 (기록 제외)", "Practice (no record)") : <>{clock(run.seconds)}</>}{best && <><br />{t("최고", "Best")} {clock(best.seconds)}</>}</span>}</div>
        {show && <Showcase show={show} subtitle={plate} lang={lang} siege={project?.pose === "siege"} busy={busy} onShow={setShow} onPose={transform} drive={drive} onDrive={toggleDrive} onFire={shoot} onTurret={turnTurret} audible={audible} onSound={toggleSound} capture={() => api.current?.photo()} onExit={() => setShow(undefined)} onFail={() => setError(t("사진을 저장하지 못했습니다.", "Could not save the photo."))} />}
        {!ready && <div className={styles.loading}><p>{t("3D 작업대 불러오는 중 / WebGL 필요", "Loading 3D workbench / WebGL required")}</p><button onClick={() => { setReady(false); setError(""); busyRef.current = false; setBusy(false); setPaused(false); setCancelling(false); setRetry(v => v + 1); }}>{t("3D 다시 불러오기", "Reload 3D")}</button></div>}
        {ready && kit && project && !busy && <div className={styles.partbar} role="status">
          {finished ? <><span>{t("조립이 끝났습니다. 도색하거나 다시 조립해 보세요.", "Assembly complete. Paint it or build it again.")}</span><button onClick={restartAssembly}>{t("처음부터 조립 (도색 유지)", "Rebuild, keep paint")}</button></>
          : exploded || project.pose !== "tank" ? <span>{t("분해도와 공성 모드를 끄면 부품을 옮길 수 있습니다.", "Leave exploded view and siege mode to move parts.")}</span>
          : !step ? <><span>{t("옮길 부품이 없습니다.", "No loose part selected.")}</span><button onClick={() => { if (project.mode === "normal") { if (next) { choose(next.id); setNotice(""); } } else advance(selected); }}>{t("다음 부품 꺼내기", "Take the next part")}</button></>
          : <>
            <span><strong>{step.name[lang]}</strong>{notice || (isPrepared || project.mode === "normal" ? t("끌어서 제자리에 놓기", "Drag it into place") : t("부품을 먼저 준비하세요", "Prepare the part first"))}{project.mode !== "normal" && (tries >= 3 && hint < 4 ? <em>{t("막혔다면 힌트를 눌러 보세요. 불이익은 없습니다.", "Stuck? Try a hint. There is no penalty.")}</em> : hintText && <em>{hintText}</em>)}</span>
            {project.mode !== "normal" && <>
              {!isPrepared && <button className={styles.primary} onClick={() => { setNotice(""); applyAssembly(prepareStep(project, kit, step, project.mode === "expert" && nextGate === undefined ? "sand" : "cut", nextGate)); }}>{project.mode === "hard" ? t("러너에서 분리", "Release") : nextGate === undefined ? t("샌딩", "Sand") : t(`게이트 ${nextGate + 1} 자르기`, `Cut gate ${nextGate + 1}`)}</button>}
              {([0, 1, 2] as const).map(axis => <button key={axis} aria-label={t(`${"XYZ"[axis]}축 90도 회전`, `Turn 90° about ${"XYZ"[axis]}`)} onClick={() => turn(axis)}>↻ {"XYZ"[axis]}</button>)}
              <button aria-pressed={rotating} onClick={() => setRotating(v => !v)}>{t("회전 고리", "Rings")}</button>
              <button onClick={() => api.current?.focusAssembly()}>{t("확대", "Focus")}</button>
              <button className={tries >= 3 && hint < 4 ? styles.nudge : undefined} title={keyLabel(keys.hint)} onClick={nextHint}>{hint >= 4 ? t("자동 정렬", "Auto align") : t(`힌트 ${hint}/4`, `Hint ${hint}/4`)}</button>
              <button disabled={!isPrepared} onClick={() => tryMount(placement)}>{t("장착", "Mount")}</button>
            </>}
          </>}
        </div>}
        <div className={styles.toolbar}>
          <div className={styles.group}>
          <button disabled={disabled || !project?.checkpoint.past.length} onClick={() => project && put(travel(project, "undo"))}>{t("되돌리기", "Undo")}</button>
          <button disabled={disabled || !project?.checkpoint.future.length} onClick={() => project && put(travel(project, "redo"))}>{t("다시 실행", "Redo")}</button>
          </div>
          {project?.mode==='normal'&&<div className={styles.group}>
          <button className={styles.primary} disabled={disabled || !part || !project || !available(project, part) || project.pose !== "tank"} onClick={() => assemble(selected)}>{t("부품 장착", "Mount part")}</button>
          <button disabled={disabled || !next || project?.pose !== "tank"} onClick={() => { if (next) { record.spoil(); assemble(next.id); } }}>{t("다음 단계 자동 완성", "Complete next step")}</button>
          <button disabled={disabled} onClick={() => { if (kit && project) { record.spoil(); put(commit(project, autoAssembly(project,kit))); } }}>{t("자동 조립", "Auto assemble")}</button>
          </div>}
          <div className={styles.group}>
          <button disabled={disabled} aria-pressed={exploded} onClick={() => setExploded(v => !v)}>{t("세부 분해도", "Detail exploded view")}</button>
          <button disabled={disabled} aria-pressed={xray} title={keyLabel(keys.xray)} onClick={() => setXray(v => !v)}>{t("투시 보기", "X-ray")}</button>
          <button disabled={disabled || !ready || !(canTransform || canReviewPose) || !kit || !project || !complete(project, kit)} onClick={transform}>{canTransform ? project?.pose === "siege" ? t("전차로 복귀", "Retract") : t("공성 모드", "Deploy") : canReviewPose ? project?.pose === "siege" ? t("전차 자세", "Tank pose") : t("공성 자세", "Siege pose") : t("변형 준비 중", "Transformation pending")}</button>
          <button disabled={disabled || !ready || !finished || project?.pose !== "tank"} aria-pressed={drive} title={keyLabel(keys.drive)} onClick={toggleDrive}>{drive ? t("주행 정지", "Stop") : t("주행", "Drive")}</button>
          <button disabled={disabled || !ready || !finished || exploded || cutaway} title={keyLabel(keys.fire)} onClick={shoot}>{t("발사", "Fire")}</button>
          {!!kit?.inspection && <><button disabled={disabled || !project || !complete(project, kit)} aria-pressed={hatchesOpen} onClick={() => setHatchesOpen(v => !v)}>{hatchesOpen ? t("해치 닫기", "Close hatch") : t("해치 열기", "Open hatch")}</button><button disabled={disabled || !project || !complete(project, kit)} aria-pressed={cutaway} onClick={() => setCutaway(v => !v)}>{cutaway ? t("외장 복원", "Restore covers") : t("내부 보기", "View interior")}</button></>}
          {busy && <><button disabled={cancelling} onClick={() => { setPaused(v => !v); api.current?.pause(!paused); }}>{paused ? t("계속", "Resume") : t("일시정지", "Pause")}</button><button disabled={cancelling} onClick={cancel}>{t("변형 취소", "Cancel transform")}</button></>}
          </div>
          <div className={styles.group}>
          <span className={styles.turret}>
            <label>{t("포탑", "Turret")}<input type="range" min={project?.pose === "siege" ? -SIEGE_TURRET_LIMIT : -180} max={project?.pose === "siege" ? SIEGE_TURRET_LIMIT : 180} step={project?.pose === "siege" ? 1 : 5} value={turret} disabled={disabled || !ready || !finished || exploded || cutaway} aria-valuetext={`${turret}°`} title={`${keyLabel(keys.turretLeft)} / ${keyLabel(keys.turretRight)}`} onChange={e => { setSurface(v => ({ ...v, tool: 'orbit' })); setTurret(Number(e.target.value)); }}/></label>
            <button disabled={disabled || !turret} onClick={() => setTurret(0)}>{turret}° · {t("정면", "Centre")}</button>
          </span>
          <button aria-pressed={audible} onClick={toggleSound}>{audible ? t("소리 켬", "Sound on") : t("소리 끔", "Sound off")}</button>
          </div>
        </div>
      </div>
      <aside className={styles.tools} hidden={!panelOpen}>
        <div className={styles.tabs} role="group" aria-label={t("꾸미기 메뉴", "Customize menu")}>{tabs.map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => {setWeatheringPreview(undefined);setTrial(undefined);setTab(id);}}>{label}</button>)}</div>
        {project&&project.mode!=='normal'&&['paint','decal'].includes(tab)&&<SurfaceTools options={surface} onOptions={setSurface} color={color} onColor={setColor} project={project} disabled={disabled||!ready||exploded||!!show} lang={lang} selected={surfaceDecal} onDecal={decal=>directPaint({type:'decal',decal})} recent={recent} keys={keys} layers={layers} onLayers={setLayers} onCompare={setCompare} onSurfacer={surfacer} onCoat={coat} onWeathering={()=>setTab('finish')} onUndoStroke={id=>directPaint({type:'erase',stroke:id})} onPeel={()=>directPaint({type:'peel'})}/>}
        <div hidden={tab !== "paint"}>
        <fieldset disabled={disabled}><legend>{t("색상과 적용 영역", "Color and target")}</legend>
          <div className={styles.colorRow}><input type="color" value={color} onChange={e => pickColor(e.target.value)} aria-label={t("색상 피커", "Color picker")} /><HexInput key={color} color={color} onColor={pickColor} /></div>
          {[["RGB", rgb], ["HSV", hsvValues]].map(([label, values]) => <div key={label as string} className={styles.channels}><span>{label as string}</span>{(values as number[]).map((n, i) => <input key={i} type="number" aria-label={`${label} ${String(label)[i]}`} min={0} max={label === "RGB" ? 255 : i === 0 ? 359 : 100} value={n} onChange={e => { const value = Number(e.target.value), max = label === "RGB" ? 255 : i === 0 ? 359 : 100; if (!Number.isFinite(value)) return; const updated = [...values as number[]]; updated[i] = Math.max(0, Math.min(max, value)); pickColor(label === "RGB" ? toHex(updated) : fromHsv(updated)); }} />)}</div>)}
          <div className={styles.swatches}>{[...palettes, ...customPalette].map((c, i) => <button key={i} title={c} aria-label={c} aria-pressed={color === c} style={{ background: c }} onClick={() => pickColor(c)} />)}</div>
          <button onClick={() => { const list = [...new Set([color, ...customPalette])].slice(0, 12); setCustomPalette(list); try { localStorage.setItem("bpm.workshop.palette", JSON.stringify(list)); } catch { setError(t("팔레트 저장 실패. 프로젝트는 JSON으로 내보낼 수 있습니다.", "Palette storage failed. Export your project as JSON.")); } }}>{t("팔레트에 저장", "Save to palette")}</button>
        </fieldset>
        </div>
        <fieldset className={styles.target} disabled={disabled} hidden={tab !== "paint" && tab !== "finish"}><legend>{t("어디에 칠할까", "Where to apply")}</legend>
          <label>{t("적용 범위", "Target")}<select value={scope} onChange={e => {setScope(e.target.value);if(e.target.value==='detail')selectDetail(selectedDetail);else setFinishDraft(finishFor(project?.mode??'normal',selected,slot));}}><option value="part">{t("선택 부품군", "Selected module")}</option><option value="detail">{t('세부 부품 하나','Individual detail part')}</option><option value="group">{t("동일 부품군 (A–F)", "Same group (A–F)")}</option><option value="all">{t("전체 모델", "Whole model")}</option></select></label>
          {scope==='detail'&&<><label>{t('세부 부품 검색','Find detail part')}<input value={detailSearch} onChange={e=>setDetailSearch(e.target.value)} placeholder={t('부품 번호 또는 이름','Part ID or name')}/></label><label>{t('세부 부품','Detail part')}<select value={selectedDetail} onChange={e=>selectDetail(e.target.value)}>{kit?.details?.filter(d=>d.group===selected&&(d.id===selectedDetail||`${d.id} ${d.label}`.toLowerCase().includes(detailSearch.toLowerCase()))).map(d=><option key={d.id} value={d.id}>{d.id} · {d.label}</option>)}</select></label><p className={styles.note}>{t('선택 부품에 테두리가 표시됩니다. 세부 도색은 부품군 배색보다 우선하며, 초기화하면 부품군 색상으로 돌아갑니다.','The selected part is outlined. Detail paint overrides module colors; resetting it restores module paint.')}</p></>}
          <label>{t("재질 슬롯", "Material slot")}<select value={slot} onChange={e => {setSlot(e.target.value); setFinishDraft(finishFor(project?.mode ?? "normal",scope==='detail'?selectedDetail:selected,e.target.value));}}><option value="all">{t("모든 슬롯", "All slots")}</option>{Object.entries(slotNames).filter(([key])=>(scope==='detail'?kit?.details?.find(d=>d.id===selectedDetail)?.slots:part?.slots)?.includes(key)).map(([key, names]) => <option key={key} value={key}>{names[lang === "ko" ? 0 : 1]}</option>)}</select></label>
          <label className={styles.check}><input type="checkbox" checked={symmetric} onChange={e => setSymmetric(e.target.checked)} />{t("좌우 대칭 도색", "Paint symmetric pair")}</label>
          {tab === "paint" && <>{trialControls('paint')}<button className={styles.primary} onClick={paint}>{t("색상 적용", "Apply paint")}</button><button disabled={!part} onClick={() => {if(!project)return;const key=slot==='all'?'armor':slot; const value = (scope==='detail'?project.customization.detailColors[`${project.mode}:${selectedDetail}:${key}`]:undefined)??modeColors(project)[`${selected}:${key}`]; if (value) setColor(value); }}>{t("선택 부품 색상 복사", "Copy applied color")}</button></>}
        </fieldset>
        <div hidden={tab !== "finish"}>
        <fieldset disabled={disabled}><legend>{t("표면 마감", "Surface finish")}</legend>
          <div className={styles.buttons}><button onClick={()=>editFinish({...PLASTIC_FINISH})}>{t("플라스틱", "Plastic")}</button><button onClick={()=>editFinish({...PAINTED_FINISH})}>{t("도장", "Painted")}</button><button onClick={()=>editFinish({...finishDraft,clear:false,roughness:.9,metalness:.05})}>{t("무광", "Matte")}</button><button onClick={()=>editFinish({...finishDraft,clear:false,roughness:.55})}>{t("반광", "Satin")}</button><button onClick={()=>editFinish({...finishDraft,clear:false,roughness:.15})}>{t("유광", "Gloss")}</button><button onClick={()=>editFinish({...PAINTED_FINISH,roughness:.35,metalness:.85})}>{t("금속", "Metal")}</button><button onClick={()=>editFinish({...finishDraft,clear:true,roughness:.06,metalness:0,texture:false})}>{t("클리어 부품", "Clear part")}</button></div>
          <label className={styles.check}><input type="checkbox" checked={!!finishDraft.clear} onChange={e=>editFinish({...finishDraft,clear:e.target.checked})}/>{t("투명(클리어) 플라스틱", "Clear plastic")}</label>
          <label>{t("발광 (현재 색으로 빛남)", "Glow (in the current colour)")} · {finishDraft.emissive===undefined?t("원본", "Factory"):finishDraft.emissive.toFixed(1)}<input type="range" min="0" max="3" step="0.1" value={finishDraft.emissive??0} onChange={e=>editFinish({...finishDraft,emissive:Number(e.target.value)})}/></label>
          {([['roughness',t("거칠기", "Roughness")],['metalness',t("금속성", "Metalness")],['normal',t("미세 요철", "Micro relief")]] as const).map(([key,label])=><label key={key}>{label} · {Math.round(finishDraft[key]*100)}%<input type="range" min="0" max="1" step="0.01" value={finishDraft[key]} onChange={e=>editFinish({...finishDraft,[key]:Number(e.target.value)})}/></label>)}
          {([['texture',t("표면 질감 맵", "Surface texture maps")],['weathering',t("모서리 마모·명암", "Edge wear & shading")],['decals',t("기본 식별·경고 표시", "Factory identification & warnings")]] as const).map(([key,label])=><label className={styles.check} key={key}><input type="checkbox" checked={finishDraft[key]} onChange={e=>editFinish({...finishDraft,[key]:e.target.checked})}/>{label}</label>)}
          {trialControls('finish')}
          <button className={styles.primary} onClick={()=>applyFinish()}>{t("마감 적용", "Apply finish")}</button><button onClick={()=>applyFinish(true)}>{t("범위 내 도색·마감 초기화", "Reset target paint & finish")}</button>
          <p className={styles.note}>{t('‘어디에 칠할까’의 범위·재질 슬롯·대칭 설정을 사용합니다. 기본 표시는 식별·경고 슬롯에서 조절하고, 추가 문양은 문양·데칼에서 관리하세요.','Uses the target, material slot and symmetry settings above. Adjust factory markings in their material slots; manage added artwork in Markings & decals.')}</p>
        </fieldset>
        {kit&&project&&<WeatheringPanel project={project} kit={kit} selected={selected} detail={selectedDetail} scope={scope} slot={slot} symmetric={symmetric} disabled={disabled||!ready} lang={lang} onChange={p=>put(commit(project,p))} onPreview={setWeatheringPreview} previewActive={weatheringPreview?.context===weatheringContext(project.mode,selected,selectedDetail,scope,slot,symmetric)}/>}
        </div>
        <div hidden={tab !== "decal"}>
        {kit&&project&&<CustomizationPanel key={project.mode} kit={kit} project={project} disabled={disabled||!ready} lang={lang} onChange={p=>put(commit(project,p))} onPreview={tryOut} previewControls={trialControls} captureColors={()=>api.current?.capturePaint(project)??{...modeColors(project)}} placing={surface.tool==='decal'} onPlace3D={draft=>{setTrial(undefined);setColor(draft.color);setSurface(v=>({...v,tool:v.tool==='decal'?'orbit':'decal',kind:draft.kind,text:draft.text,image:draft.image,decalSize:Math.min(1,Math.max(.04,draft.size*.3)),rotation:draft.rotation}));}} placingAttachment={surface.tool==='attachment'?surface.attachmentId:''} onPlaceAttachment={id=>{setTrial(undefined);setSurface(v=>({...v,tool:v.tool==='attachment'&&v.attachmentId===id?'orbit':'attachment',attachmentId:id}));}}/>}
        </div>
        <div hidden={tab !== "view"}>
        <h3>{t("시점·접근성", "View & accessibility")}</h3><div className={styles.buttons}><button onClick={() => api.current?.view(false)}>{t("기본 시점", "Home view")}</button><button onClick={() => api.current?.view(true)}>{t("상부", "Top")}</button></div>
        <p className={styles.note}>{t("W/A/S/D: 시점 이동 · 빈 곳 끌기: 회전 · 오른쪽 버튼 끌기: 화면 이동 · 휠: 커서 위치로 확대 · Ctrl+Z/Y: 되돌리기·다시 실행. 하드·전문가: X/Y/Z 90° 회전, R 회전 고리.", "W/A/S/D: move the view · Drag empty space: orbit · Right-drag: pan · Wheel: zoom to cursor · Ctrl+Z/Y: undo/redo. Hard/expert: X/Y/Z turn 90°, R rings.")}</p><button aria-haspopup="dialog" onClick={() => setHelp(true)}>{t("도움말·단축키 바꾸기", "Help and key bindings")}</button>
        {!!kit?.kinematics?.belts.length && <fieldset disabled={disabled || !ready || !project || !complete(project, kit) || exploded}>
          <legend>{t("기구 검토", "Mechanism review")}</legend>
          <label>{t("궤도 이동", "Belt travel")}<input type="range" min="0" max="5" step="0.01" value={trackDistance} onChange={e => setTrackDistance(Number(e.target.value))} /></label>
          <label>{t("공통 현가 눌림", "Common bogie compression")}<input type="range" min="0" max="0.045" step="0.001" value={compression} onChange={e => setCompression(Number(e.target.value))} /></label>
          <button onClick={() => { setReviewProgress(undefined); setTrackDistance(0); setCompression(0); }}>{t("검토 초기화", "Reset review")}</button>
          <p className={styles.note}>{t("검토 값은 저장되지 않습니다. 지형에 따른 개별 현가 반응은 후속 작업입니다.", "Review values are temporary. Terrain-dependent suspension will follow.")}</p>
        </fieldset>}
        {!canTransform && !kit?.kinematics && <p className={styles.note}>{canReviewPose ? t("전차·공성 자세와 내부를 검토할 수 있습니다. 자세는 즉시 전환되며 변형 애니메이션은 후속 작업입니다.", "Review tank/siege endpoints and interior. Poses switch instantly; animation will follow.") : t("전차 모드 모델링 검토 중입니다. 변형 애니메이션은 후속 단계에서 추가합니다.", "Tank mode model review. Transformation animation will follow.")}</p>}
        {canTransform && <><h3>{t("기믹 재생", "Mechanism playback")}</h3>
        <label>{t("변형 속도", "Playback speed")}<select value={speed} disabled={reduced} onChange={e => setSpeed(Number(e.target.value))}>{[.25,.5,.75,1,1.25,1.5,2].map(s => <option key={s} value={s}>{s}× · {Math.round((mechanism?.duration ?? 12) / s * 10) / 10}{t("초", " s")}</option>)}</select></label>
        <label>{t("전개 위치", "Deployment position")} · {Math.round(displayedProgress * 100)}%
          <input type="range" min="0" max="1" step="0.005" value={displayedProgress} disabled={!ready || !kit || !project || !complete(project, kit) || exploded || cancelling || reduced} onChange={e => seekMotion(Number(e.target.value))} /></label>
        <p className={styles.note}>{t("슬라이더를 움직이면 일시정지합니다. 계속 버튼으로 이어서 재생하며, 취소하면 시작 모드로 돌아갑니다.", "Seeking pauses playback. Resume to continue; cancel returns to the starting mode.")}</p>
        <label className={styles.check}><input type="checkbox" checked={reduced} disabled={busy} onChange={e => setReduced(e.target.checked)} />{t("모션 감소 (즉시 자세 전환)", "Reduced motion (instant pose)")}</label>
        {reduced && <p className={styles.note}>{t("동작을 보려면 모션 감소를 끄세요.", "Disable reduced motion to watch the mechanism.")}</p>}</>}
        <label className={styles.check}><input type="checkbox" checked={quality} onChange={e => setQuality(e.target.checked)} />{t("저사양 모드", "Low graphics")}</label>
        </div>
        <div hidden={tab !== "file"}>
        <h3>{t("프로젝트", "Project")}</h3><div className={styles.buttons}><button disabled={!project} onClick={exportProject}>{t("JSON 내보내기", "Export JSON")}</button><label className={styles.file}>{t("JSON 가져오기", "Import JSON")}<input type="file" accept=".json,application/json" disabled={disabled} onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
        {replacePending && <div className={styles.guide}><p>{t("가져온 파일로 현재 작업을 교체할까요?", "Replace current work with this file?")}</p><button disabled={busy} onClick={() => { put(replacePending); choose(kit!.parts[0].id); setReplacePending(null); setExploded(false); }}>{t("교체", "Replace")}</button><button onClick={() => setReplacePending(null)}>{t("취소", "Cancel")}</button></div>}
        <button disabled={disabled} onClick={() => setResetPending(true)}>{t("새로 시작", "New project")}</button>{resetPending && <div className={styles.guide}><p>{t("현재 작업을 비울까요? JSON으로 먼저 보관할 수 있습니다.", "Clear this project? Export JSON first to keep a copy.")}</p><button disabled={busy} onClick={() => { if (kit && project) put(commit(project, snapshot({...fresh(kit),mode:project.mode}))); choose(kit!.parts[0].id); setExploded(false); setResetPending(false); }}>{t("초기화", "Reset")}</button><button onClick={() => setResetPending(false)}>{t("취소", "Cancel")}</button></div>}
        <p className={styles.note}>{t("저장은 현재 브라우저에만 유지됩니다.", "Saves stay in this browser.")}</p>
        <p className={styles.note}>{t("독립 제작 팬 모델입니다. 내부 구조와 변형은 팬 디자인이며, 공식 게임 에셋을 포함하지 않습니다. StarCraft는 Blizzard Entertainment의 상표입니다.", "An independently made fan model. Internal structures and transformation are fan designs; no official game assets are included. StarCraft is a trademark of Blizzard Entertainment.")}</p>
        </div>
      </aside>
    </div>
    {help && <HelpPanel keys={keys} lang={lang} onKeys={saveKeys} onClose={() => setHelp(false)} />}
  </section>;
}
