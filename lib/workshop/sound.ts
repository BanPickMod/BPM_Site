/** Synthesised workshop sounds; there are no audio files. Every call is safe without Web Audio. */
export const SOUND_STORAGE='bpm.workshop.sound';
export type Loop='engine'|'turret'|'transform';
type Running={gain:GainNode;sources:AudioScheduledSourceNode[];rate?:AudioParam;pitch?:AudioParam;level:number;stop?:ReturnType<typeof setTimeout>};

let context:AudioContext|undefined,master:GainNode|undefined,hiss:AudioBuffer|undefined;
let enabled=true,lastSand=0;
const loops=new Map<Loop,Running>();

function audio() {
  if(!enabled||typeof window==='undefined'||!window.AudioContext)return;
  if(!context) {
    context=new AudioContext();
    const limit=context.createDynamicsCompressor();limit.connect(context.destination);
    master=context.createGain();master.gain.value=.5;master.connect(limit);
    hiss=context.createBuffer(1,context.sampleRate*2,context.sampleRate);
    const data=hiss.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    // A hidden tab stops the animation frames that would otherwise fade the loops out.
    document.addEventListener('visibilitychange',()=>{if(document.hidden)void context?.suspend();else void context?.resume();});
  }
  if(context.state==='suspended'&&!document.hidden)void context.resume();
  return context;
}
function noise(c:AudioContext) {const source=c.createBufferSource();source.buffer=hiss!;source.loop=true;return source;}
function filter(c:AudioContext,type:BiquadFilterType,frequency:number,q=.8) {
  const node=c.createBiquadFilter();node.type=type;node.frequency.value=frequency;node.Q.value=q;return node;
}
/** A short enveloped burst of filtered noise. */
function burst(type:BiquadFilterType,from:number,to:number,volume:number,length:number,delay=0) {
  const c=audio();if(!c)return;
  const at=c.currentTime+delay,source=noise(c),band=filter(c,type,from),gain=c.createGain();
  band.frequency.setValueAtTime(from,at);band.frequency.exponentialRampToValueAtTime(to,at+length);
  gain.gain.setValueAtTime(volume,at);gain.gain.exponentialRampToValueAtTime(.001,at+length);
  source.connect(band).connect(gain).connect(master!);source.start(at,Math.random());source.stop(at+length);
}
/** A falling sine: the body of a shot. */
function thump(from:number,to:number,volume:number,length:number) {
  const c=audio();if(!c)return;
  const at=c.currentTime,tone=c.createOscillator(),gain=c.createGain();
  tone.frequency.setValueAtTime(from,at);tone.frequency.exponentialRampToValueAtTime(to,at+length);
  gain.gain.setValueAtTime(volume,at);gain.gain.exponentialRampToValueAtTime(.001,at+length);
  tone.connect(gain).connect(master!);tone.start(at);tone.stop(at+length);
}
function build(c:AudioContext,name:Loop):Running {
  const gain=c.createGain();gain.gain.value=0;gain.connect(master!);
  const tone=(type:OscillatorType,frequency:number,volume:number,cut:number)=>{
    const source=c.createOscillator(),level=c.createGain();source.type=type;source.frequency.value=frequency;level.gain.value=volume;
    source.connect(filter(c,'lowpass',cut)).connect(level).connect(gain);return source;
  };
  const wind=(type:BiquadFilterType,frequency:number,volume:number,into:AudioNode=gain)=>{
    const source=noise(c),level=c.createGain();level.gain.value=volume;
    source.connect(filter(c,type,frequency)).connect(level).connect(into);return source;
  };
  if(name==='engine') {
    // Rumble plus track clatter: noise chopped at the rate the links pass.
    const low=tone('sawtooth',46,.55,260),sub=tone('square',23,.35,140);
    const chop=c.createGain();chop.gain.value=.5;chop.connect(gain);
    const rate=c.createOscillator(),depth=c.createGain();rate.type='square';rate.frequency.value=6;depth.gain.value=.5;rate.connect(depth).connect(chop.gain);
    const clatter=wind('bandpass',900,.35,chop);
    return {gain,sources:[low,sub,rate,clatter],rate:rate.frequency,pitch:low.frequency,level:0};
  }
  if(name==='turret')return {gain,sources:[tone('sawtooth',190,.22,900),tone('triangle',285,.12,1400),wind('bandpass',1800,.06)],level:0};
  return {gain,sources:[tone('sawtooth',72,.3,420),wind('highpass',2600,.07),wind('bandpass',500,.18)],level:0};
}
function stopLoop(name:Loop) {
  const running=loops.get(name);if(!running)return;
  clearTimeout(running.stop);running.sources.forEach(s=>s.stop());running.gain.disconnect();loops.delete(name);
}

export const sound={
  get enabled(){return enabled;},
  setEnabled(value:boolean) {
    enabled=value;
    if(!value)for(const name of [...loops.keys()])stopLoop(name);
  },
  /** Called every frame; level 0 fades the loop out and then releases it. */
  loop(name:Loop,level:number) {
    let running=loops.get(name);
    if(!running) {
      if(level<=0)return;
      const c=audio();if(!c)return;
      running=build(c,name);running.sources.forEach(s=>s.start());loops.set(name,running);
    }
    if(Math.abs(running.level-level)<.02&&!(level===0&&running.level>0))return;
    running.level=level;
    const now=context!.currentTime;
    running.gain.gain.setTargetAtTime(level*(name==='engine'?.55:.4),now,.08);
    running.rate?.setTargetAtTime(5+level*13,now,.1);
    running.pitch?.setTargetAtTime(38+level*22,now,.1);
    clearTimeout(running.stop);
    if(level<=0)running.stop=setTimeout(()=>stopLoop(name),500);
  },
  silence(){for(const name of [...loops.keys()])stopLoop(name);},
  fire(siege:boolean) {
    burst('lowpass',siege?3500:5200,siege?120:260,siege?1:.8,siege?1.1:.5);
    thump(siege?95:150,siege?28:55,siege?1:.7,siege?.7:.3);
  },
  impact(big:boolean){burst('lowpass',big?900:1600,90,big?.7:.3,big?.9:.35);if(big)thump(70,25,.6,.5);},
  /** A part clicking home. */
  snap(){burst('bandpass',2600,1800,.5,.05);burst('bandpass',1500,900,.4,.07,.045);},
  nip(){burst('highpass',4200,3000,.55,.04);thump(420,180,.18,.05);},
  sand() {
    const now=Date.now();if(now-lastSand<90)return;lastSand=now;
    burst('bandpass',3400,2400,.22,.12);
  },
};
