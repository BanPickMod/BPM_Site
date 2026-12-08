import { InstancedMesh, type Intersection, type Object3D, type Mesh } from 'three';
import type {Kit} from './project.ts';

export function pickPart(hit:Pick<Intersection,'object'|'instanceId'>,kit:Kit,batches:{mesh:InstancedMesh;sources:Mesh[]}[]=[]) {
  let node:Object3D|null=hit.object;
  if(node instanceof InstancedMesh && hit.instanceId!==undefined)node=batches.find(b=>b.mesh===hit.object)?.sources[hit.instanceId]??node;
  let detail:string|undefined;
  while(node) {
    if(!detail&&kit.details?.some(d=>d.node===node!.name))detail=kit.details.find(d=>d.node===node!.name)!.id;
    const part=kit.parts.find(p=>p.node===node!.name);
    if(part)return {part:part.id,detail};
    node=node.parent;
  }
  return undefined;
}
