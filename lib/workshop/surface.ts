import { MeshStandardMaterial } from "three";
import type { Snapshot } from "./project.ts";
import { PLASTIC_FINISH } from "./project.ts";
import {modeColors} from './customization.ts';
import {applyWeathering} from './weathering.ts';
import {CLEAN_WEATHERING} from './weathering-state.ts';

/** Shared by the viewer and GLB contract tests; source stays immutable. */
export function applySurface(material: MeshStandardMaterial, source: MeshStandardMaterial, project: Snapshot, part: string, slot: string, detail?:string) {
  const flags = () => [!!material.map,!!material.normalMap,!!material.roughnessMap,!!material.emissiveMap,material.vertexColors,material.transparent].join(":");
  const before = flags();
  material.copy(source);
  const expert = project.mode === "expert";
  const finish = (detail ? project.finishes[`${project.mode}:${detail}:${slot}`] : undefined) ?? project.finishes[`${project.mode}:${part}:${slot}`] ?? (expert ? PLASTIC_FINISH : project.mode==='hard' ? {...PLASTIC_FINISH,roughness:.72,texture:true,normal:.18} : undefined);
  if (project.mode!=='normal') {
    material.color.set(expert ? "#b6b5af" : "#9b9fa2"); material.emissive.set(0); material.emissiveIntensity=0; material.emissiveMap=null;
    if (["marking","warning"].includes(slot) && finish?.decals) material.color.copy(source.color);
  }
  if (finish) {
    material.roughness=finish.roughness; material.metalness=finish.metalness;
    material.map=finish.texture ? source.map : null;
    material.roughnessMap=finish.texture ? source.roughnessMap : null;
    material.metalnessMap=finish.texture ? source.metalnessMap : null;
    material.aoMap=finish.texture ? source.aoMap : null;
    material.normalMap=finish.texture && finish.normal>0 ? source.normalMap : null;
    material.normalScale.setScalar(finish.normal);
    material.vertexColors=finish.weathering && source.vertexColors;
  }
  const override = (detail ? project.customization.detailColors[`${project.mode}:${detail}:${slot}`] : undefined) ?? modeColors(project)[`${part}:${slot}`];
  if (override) material.color.set(override);
  const effects=(detail ? project.customization.weathering[`${project.mode}:${detail}:${slot}`] : undefined)??project.customization.weathering[`${project.mode}:${part}:${slot}`];
  applyWeathering(material,['light','indicator','marking','warning','upholstery'].includes(slot)?CLEAN_WEATHERING:effects);
  if (finish?.emissive !== undefined) {
    if (finish.emissive > 0) { material.emissive.copy(material.color); material.emissiveMap=null; }
    material.emissiveIntensity=finish.emissive;
  }
  if (finish?.clear) { material.transparent=true; material.opacity=.38; material.depthWrite=false; }
  if (flags()!==before) material.needsUpdate=true;
  return !["marking","warning"].includes(slot) || (finish?.decals ?? true);
}
