"use client";
import {useEffect,useRef,useState} from 'react';
import type {Snapshot} from '@/lib/workshop/project';
import {emptyRecords,observe,parseRecords,type Records} from '@/lib/workshop/record';

const KEY='bpm.workshop.record';
/** Counts build time only while the page is visible and the builder was active in the last minute. */
export function useRecord(running:()=>boolean) {
  const [records,setRecords]=useState<Records>(emptyRecords);
  const current=useRef(records),active=useRef(0),runningRef=useRef(running);
  function write(next:Records) {
    current.current=next;setRecords(next);
    try { localStorage.setItem(KEY,JSON.stringify(next)); } catch { /* Timing is optional. */ }
  }
  useEffect(()=>{runningRef.current=running;});
  useEffect(()=>{
    const touch=()=>{active.current=Date.now();};
    window.addEventListener('pointerdown',touch,true);window.addEventListener('keydown',touch,true);
    const timer=setInterval(()=>{
      const {run,best}=current.current;
      if(document.hidden||run.done||Date.now()-active.current>60_000||!runningRef.current())return;
      write({best,run:{...run,seconds:run.seconds+1}});
    },1000);
    return ()=>{clearInterval(timer);window.removeEventListener('pointerdown',touch,true);window.removeEventListener('keydown',touch,true);};
  },[]);
  return {
    records,
    load() {try { current.current=parseRecords(localStorage.getItem(KEY));setRecords(current.current); } catch { /* Storage may be blocked. */ }},
    observe(p:Snapshot,finished:boolean) {write(observe(current.current,p,finished));},
    hint() {const {run,best}=current.current;if(!run.done)write({best,run:{...run,hints:run.hints+1}});},
    spoil() {const {run,best}=current.current;write({best,run:{...run,mixed:true}});},
  };
}
