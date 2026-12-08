import {BufferGeometry,Float32BufferAttribute,MeshStandardMaterial,Vector3,Vector2} from 'three';

import {CLEAN_WEATHERING,WEATHERING_KEYS,weatheringResponse,type Weathering} from './weathering-state.ts';
/** GLB corner-color wear remains immutable and available even in plastic mode. */
export function prepareWeatheringGeometry(geometry:BufferGeometry) {
  if(geometry.hasAttribute('workshopEdge'))return;
  const color=geometry.attributes.color,position=geometry.attributes.position;
  const data=new Float32Array(position.count);
  if(color)for(let i=0;i<data.length;i++)data[i]=Math.max(0,Math.min(1,(color.getX(i)-.66)/.30));
  geometry.setAttribute('workshopEdge',new Float32BufferAttribute(data,1));
}

const masks=`
varying vec3 vWorkshopSurface;
uniform vec3 workshopAmounts;
uniform vec2 workshopAging;
float workshopNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);f=f*f*(3.0-2.0*f);
  float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453);
  float b=fract(sin(dot(i+vec2(1.0,0.0),vec2(127.1,311.7)))*43758.5453);
  float c=fract(sin(dot(i+vec2(0.0,1.0),vec2(127.1,311.7)))*43758.5453);
  float d=fract(sin(dot(i+vec2(1.0),vec2(127.1,311.7)))*43758.5453);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
`;
const colorLayer=`
vec2 workshopUv=fract(vWorkshopSurface.xy);
vec2 workshopBorder=min(workshopUv,1.0-workshopUv);
float workshopDistance=min(workshopBorder.x,workshopBorder.y);
float workshopAA=max(fwidth(workshopDistance),.0005);
float workshopLine=(1.0-smoothstep(.008-workshopAA,.028+workshopAA,workshopDistance))*workshopAmounts.x;
float workshopGrain=workshopNoise(vWorkshopSurface.xy*37.0+vec2(4.0,7.0));
float workshopCloud=workshopNoise(vWorkshopSurface.xy*7.0+vec2(13.0,3.0))*.72+workshopNoise(vWorkshopSurface.xy*vec2(27.0,9.0))*.28;
float workshopChip=clamp(vWorkshopSurface.z,0.0,1.0)*smoothstep(.30,.66,workshopGrain)*workshopAmounts.y;
float workshopDust=smoothstep(.15,.72,workshopCloud)*workshopAmounts.z*.92;
float workshopRust=smoothstep(.28,.70,workshopCloud)*clamp(vWorkshopSurface.z*.65+workshopLine*.30+.28,0.0,1.0)*workshopAging.x;
float workshopSoot=smoothstep(.18,.72,workshopCloud)*workshopAging.y*.96;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.029,.032),workshopLine*.75);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.58,.60),workshopChip*.92);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.29,.13),workshopDust);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.075,.018),workshopRust);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006,.008,.010),workshopSoot);
`;
type Shader=Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
type Hook=MeshStandardMaterial['onBeforeCompile'];
const states=new WeakMap<MeshStandardMaterial,{amounts:{value:Vector3};aging:{value:Vector2};base:Hook;key:()=>string;enabled:boolean}>();

/** Reuses one shader variant; slider values never enter its program cache key. */
export function applyWeathering(material:MeshStandardMaterial,values:Weathering=CLEAN_WEATHERING) {
  let state=states.get(material);
  if(!state) {state={amounts:{value:new Vector3()},aging:{value:new Vector2()},base:material.onBeforeCompile,key:material.customProgramCacheKey,enabled:false};states.set(material,state);}
  const response=weatheringResponse(values);
  state.amounts.value.set(response.panel,response.wear,response.dust);state.aging.value.set(response.rust,response.soot);
  const enabled=WEATHERING_KEYS.some(k=>values[k]>0);
  if(enabled===state.enabled)return;
  state.enabled=enabled;material.needsUpdate=true;
  if(!enabled){material.onBeforeCompile=state.base;material.customProgramCacheKey=state.key;return;}
  const live=state;
  material.onBeforeCompile=(shader:Shader,renderer)=>{
    live.base.call(material,shader,renderer);
    shader.uniforms.workshopAmounts=live.amounts;shader.uniforms.workshopAging=live.aging;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float workshopEdge;\nvarying vec3 vWorkshopSurface;').replace('#include <begin_vertex>','#include <begin_vertex>\nvWorkshopSurface=vec3(uv,workshopEdge);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+masks).replace('#include <color_fragment>','#include <color_fragment>\n'+colorLayer).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.94,clamp(workshopDust+workshopRust+workshopSoot,0.0,1.0));\nroughnessFactor=mix(roughnessFactor,.38,workshopChip*.45);').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.72,workshopChip*.65);\nmetalnessFactor*=1.0-clamp(workshopDust+workshopRust+workshopSoot,0.0,.96);');
  };
  material.customProgramCacheKey=()=>live.key.call(material)+'|workshop-weathering-2';
}
