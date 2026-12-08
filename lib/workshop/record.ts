import type {FinishMode,Snapshot} from './project.ts';

/** One build from bare runners. A run that mixes difficulties or uses auto assembly keeps no best time. */
export type Run={mode:FinishMode;seconds:number;hints:number;mixed:boolean;done:boolean};
export type Best={seconds:number;hints:number};
export type Records={run:Run;best:Partial<Record<FinishMode,Best>>};

export function freshRun(mode:FinishMode):Run {return {mode,seconds:0,hints:0,mixed:false,done:false};}
export function emptyRecords():Records {return {run:{...freshRun('normal'),mixed:true},best:{}};}
export function observe(records:Records,p:Snapshot,finished:boolean):Records {
  let {run,best}=records;
  const untouched=!p.assembly.installed.length&&!p.assembled.length&&!Object.keys(p.assembly.gates).length;
  if(untouched)return {best,run:freshRun(p.mode)};
  if(run.mode!==p.mode&&!run.done)run={...run,mixed:true};
  if(finished&&!run.done) {
    run={...run,done:true};
    const old=best[run.mode];
    if(!run.mixed&&(!old||run.seconds<old.seconds))best={...best,[run.mode]:{seconds:run.seconds,hints:run.hints}};
  }
  return {run,best};
}
export function parseRecords(text:string|null):Records {
  try {
    const value=JSON.parse(text??'') as Records;
    if(Number.isFinite(value.run.seconds)&&Number.isFinite(value.run.hints)&&typeof value.best==='object'&&value.best)return value;
  } catch { /* A damaged record only loses timing, never the project. */ }
  return emptyRecords();
}
export function clock(seconds:number) {
  const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60,two=(v:number)=>String(v).padStart(2,'0');
  return h?`${h}:${two(m)}:${two(s)}`:`${two(m)}:${two(s)}`;
}
