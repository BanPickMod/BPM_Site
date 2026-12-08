import {Mesh,InstancedMesh,Object3D,Vector3,Quaternion,Euler,Matrix4,type Intersection,type BufferGeometry} from 'three';
import {DecalGeometry} from 'three/examples/jsm/geometries/DecalGeometry.js';
import {pickPart} from './selection.ts';
import type {Kit} from './project.ts';
import type {SurfaceAnchor} from './surface-state.ts';

export function surfaceAnchor(model:Object3D,kit:Kit,hit:Intersection,batches:{mesh:InstancedMesh;sources:Mesh[]}[]=[]):SurfaceAnchor|undefined {
  const source=hit.object instanceof InstancedMesh?batches.find(b=>b.mesh===hit.object)?.sources[hit.instanceId??-1]:hit.object;
  if(!(source instanceof Mesh)||!hit.face||source.userData.workshopPaint||source.userData.workshopDecal)return;
  const selected=pickPart({object:source},kit);if(!selected?.detail)return;
  source.updateWorldMatrix(true,false);
  return {detail:selected.detail,mesh:source.name,point:source.worldToLocal(hit.point.clone()).toArray(),normal:hit.face.normal.clone().normalize().toArray()};
}
export function resolveSurface(model:Object3D,anchor:SurfaceAnchor) {
  const parent=model.getObjectByName(anchor.detail),mesh=model.getObjectByName(anchor.mesh);
  if(!parent||!(mesh instanceof Mesh))return;
  let ancestor:Object3D|null=mesh.parent;while(ancestor&&ancestor!==parent)ancestor=ancestor.parent;
  if(!ancestor)return;return {parent,mesh};
}
/** Maps a point in the painted part's space into the tape's own frame. */
export function tapeFrame(model:Object3D,anchor:SurfaceAnchor,rotation:number) {
  const surface=resolveSurface(model,anchor);if(!surface)return;
  const {parent,mesh}=surface;mesh.updateWorldMatrix(true,false);parent.updateWorldMatrix(true,false);
  const place=new Matrix4().compose(new Vector3().fromArray(anchor.point),surfaceRotation(anchor.normal,rotation),new Vector3(1,1,1));
  const toParent=new Matrix4().multiplyMatrices(parent.matrixWorld.clone().invert(),mesh.matrixWorld);
  return toParent.multiply(place).invert();
}
export function surfaceRotation(normal:number[],rotation:number) {
  const q=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),new Vector3().fromArray(normal).normalize());
  return q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),rotation*Math.PI/180));
}
/** Unique source mesh projection avoids overlapping UVs and back-face bleed. */
export function projectSurface(model:Object3D,anchor:SurfaceAnchor,width:number,height=width,rotation=0,offset=[0,0]):{parent:Object3D;geometry:BufferGeometry}|undefined {
  const surface=resolveSurface(model,anchor);if(!surface)return;
  const {parent,mesh}=surface;mesh.updateWorldMatrix(true,false);
  const normal=new Vector3().fromArray(anchor.normal).normalize(),q=surfaceRotation(anchor.normal,rotation);
  const center=new Vector3().fromArray(anchor.point).add(new Vector3(offset[0],offset[1],0).applyQuaternion(q));
  const proxy=new Mesh(mesh.geometry,mesh.material);proxy.matrixWorld.identity();
  const geometry=new DecalGeometry(proxy,center,new Euler().setFromQuaternion(q),new Vector3(width,height,Math.min(.06,width*.5)));
  const indices:number[]=[],normals=geometry.attributes.normal,v=new Vector3(),sum=new Vector3();
  for(let i=0;i<normals.count;i+=3){sum.set(0,0,0);for(let j=0;j<3;j++)sum.add(v.fromBufferAttribute(normals,i+j));if(sum.normalize().dot(normal)>.1)indices.push(i,i+1,i+2);}
  if(!indices.length){geometry.dispose();return;}
  geometry.setIndex(indices);geometry.applyMatrix4(new Matrix4().multiplyMatrices(parent.matrixWorld.clone().invert(),mesh.matrixWorld));
  return {parent,geometry};
}
