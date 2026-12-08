import {Box3,CanvasTexture,Euler,Matrix3,Mesh,MeshStandardMaterial,Object3D,Quaternion,Raycaster,SRGBColorSpace,TextureLoader,Vector3,type BufferGeometry} from 'three';
import {DecalGeometry} from 'three/examples/jsm/geometries/DecalGeometry.js';
import {DECAL_TARGETS,type Decal} from './customization.ts';
import type {Kit,Snapshot} from './project.ts';
import {projectSurface} from './surface-geometry.ts';

export function decalTarget(model:Object3D,kit:Kit,id:string) {
  const target=DECAL_TARGETS.find(t=>t.id===id);if(!target)return;
  const entry=kit.details?.filter(d=>d.group===target.group&&d.label===target.label).find(d=>{
    const node=model.getObjectByName(d.node)!;
    return !target.side || Math.sign(new Box3().setFromObject(node).getCenter(new Vector3()).x)===target.side;
  });
  if(!entry)return;
  const node=model.getObjectByName(entry.node)!;return {target,node};
}
/** Projects against original source meshes, then stores geometry in part space. */
export function projectDecal(model:Object3D,kit:Kit,decal:Decal):{parent:Object3D;geometry:BufferGeometry}|undefined {
  if(decal.target==='surface'&&decal.anchor) {
    const size=(decal.surfaceSize??.3)*decal.size;
    return projectSurface(model,decal.anchor,size,size,decal.rotation,[decal.x*size,decal.y*size]);
  }
  model.updateMatrixWorld(true);
  const found=decalTarget(model,kit,decal.target);if(!found)return;
  const {node,target}=found,meshes:Mesh[]=[];
  node.traverse(o=>{if(o instanceof Mesh && !o.userData.workshopDecal&&!o.userData.workshopPaint)meshes.push(o);});
  const bounds=new Box3();for(const mesh of meshes)bounds.union(new Box3().setFromObject(mesh));
  if(bounds.isEmpty())return;
  const center=bounds.getCenter(new Vector3()),normal=new Vector3().fromArray(target.normal).transformDirection(node.matrixWorld);
  const distance=bounds.getSize(new Vector3()).length()+1;
  const ray=new Raycaster(center.clone().addScaledVector(normal,distance),normal.clone().negate());
  const hit=ray.intersectObjects(meshes,false).find(h=>h.face);
  if(!hit?.face)return;
  normal.copy(hit.face.normal).applyMatrix3(new Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
  const q=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),normal);
  q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),decal.rotation*Math.PI/180));
  const origin=hit.point.clone().add(new Vector3(decal.x*target.width,decal.y*target.height,0).applyQuaternion(q));
  const geometry=new DecalGeometry(hit.object as Mesh,origin,new Euler().setFromQuaternion(q),new Vector3(target.width*decal.size,target.height*decal.size,.055));
  // Thin armor also has a rear face inside the projection box. Paint only
  // triangles facing the projector, so artwork never bleeds through a hatch.
  const faces:number[]=[],n=new Vector3(),sum=new Vector3(),normals=geometry.attributes.normal;
  for(let i=0;i<normals.count;i+=3) {
    sum.set(0,0,0);for(let j=0;j<3;j++)sum.add(n.fromBufferAttribute(normals,i+j));
    if(sum.normalize().dot(normal)>.1)faces.push(i,i+1,i+2);
  }
  geometry.setIndex(faces);
  geometry.applyMatrix4(node.matrixWorld.clone().invert());
  if(!faces.length){geometry.dispose();return;}
  return {parent:node,geometry};
}

function texture(decal:Decal) {
  if(decal.image){const map=new TextureLoader().load(decal.image);map.colorSpace=SRGBColorSpace;return map;}
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
  const c=canvas.getContext('2d')!;c.fillStyle=decal.color;c.strokeStyle=decal.color;c.lineWidth=24;c.lineJoin='round';
  if(decal.kind==='number') {c.textAlign='center';c.textBaseline='middle';c.font=`900 ${decal.text.length>4?90:200}px monospace`;c.fillText(decal.text||'54',256,265,470);}
  if(decal.kind==='shield') {c.beginPath();c.moveTo(120,100);c.lineTo(392,100);c.lineTo(380,310);c.lineTo(256,420);c.lineTo(132,310);c.closePath();c.stroke();c.fillRect(225,155,62,190);c.fillRect(172,210,168,55);}
  if(decal.kind==='star') {c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?85:195;const x=256+Math.cos(a)*r,y=256+Math.sin(a)*r;if(!i)c.moveTo(x,y);else c.lineTo(x,y);}c.closePath();c.fill();}
  if(decal.kind==='chevron') for(let i=-2;i<4;i++){c.beginPath();c.moveTo(i*150,80);c.lineTo(i*150+70,80);c.lineTo(i*150+270,432);c.lineTo(i*150+200,432);c.closePath();c.fill();}
  if(decal.kind==='kills') {for(let i=0;i<4;i++)c.fillRect(105+i*90,115,22,280);c.beginPath();c.moveTo(75,360);c.lineTo(435,150);c.stroke();}
  if(decal.kind==='wings') {
    for(const side of [-1,1]) {
      c.save();c.translate(256,0);c.scale(side,1);
      for(let i=0;i<4;i++){c.beginPath();c.moveTo(22,245+i*18);c.lineTo(70+i*25,135+i*27);c.lineTo(205-i*8,155+i*36);c.lineTo(85,275+i*20);c.closePath();c.fill();}
      c.restore();
    }
    c.beginPath();c.moveTo(256,165);c.lineTo(310,255);c.lineTo(256,365);c.lineTo(202,255);c.closePath();c.fill();
  }
  if(decal.kind==='gear') {
    c.save();c.translate(256,256);
    for(let i=0;i<12;i++){c.save();c.rotate(i*Math.PI/6);c.fillRect(-22,-202,44,67);c.restore();}
    c.beginPath();c.arc(0,0,150,0,Math.PI*2);c.fill();
    c.globalCompositeOperation='destination-out';c.beginPath();c.arc(0,0,75,0,Math.PI*2);c.fill();c.restore();
  }
  if(decal.kind==='crosshair') {
    for(const r of [118,185]){c.beginPath();c.arc(256,256,r,0,Math.PI*2);c.stroke();}
    for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5]){c.beginPath();c.moveTo(256+140*Math.cos(a),256+140*Math.sin(a));c.lineTo(256+230*Math.cos(a),256+230*Math.sin(a));c.stroke();}
    c.beginPath();c.arc(256,256,20,0,Math.PI*2);c.fill();
  }
  if(decal.kind==='laurel') {
    for(const side of [-1,1])for(let i=0;i<6;i++){
      const y=370-i*46,x=256+side*(115+i*9);
      c.save();c.translate(x,y);c.rotate(side*(.52+i*.1));c.beginPath();c.ellipse(0,0,22,58,0,0,Math.PI*2);c.fill();c.restore();
    }
    c.beginPath();c.moveTo(214,398);c.lineTo(256,430);c.lineTo(298,398);c.stroke();
  }
  if(decal.kind==='hazard') {
    c.lineWidth=20;c.strokeRect(78,78,356,356);
    c.beginPath();c.moveTo(256,118);c.lineTo(397,380);c.lineTo(115,380);c.closePath();c.stroke();
    c.fillRect(245,205,22,100);c.beginPath();c.arc(256,340,13,0,Math.PI*2);c.fill();
  }
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;return map;
}

export function createDecalLayer(model:Object3D,kit:Kit) {
  let key='',objects:Mesh[]=[];
  const clear=()=>{for(const o of objects){o.removeFromParent();o.geometry.dispose();const m=o.material as MeshStandardMaterial;m.map?.dispose();m.dispose();}objects=[];};
  return {
    sync(project:Snapshot,draft?:Decal) {
      const all=draft?[...project.customization.decals.filter(d=>d.id!==draft.id),draft]:project.customization.decals;
      const active=all.filter(d=>d.mode===project.mode&&(d.anchor?project.assembly.installed.includes(d.anchor.detail):project.assembled.includes(DECAL_TARGETS.find(t=>t.id===d.target)?.group??'')));
      const next=JSON.stringify(active);if(next===key)return;key=next;clear();
      for(const decal of active) {
        const projected=projectDecal(model,kit,decal);if(!projected)continue;
        const material=new MeshStandardMaterial({map:texture(decal),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,roughness:.7,metalness:0});
        const mesh=new Mesh(projected.geometry,material);mesh.name=`decal_${decal.id}`;mesh.userData.workshopDecal=true;mesh.userData.decalId=decal.id;mesh.renderOrder=3;
        projected.parent.add(mesh);objects.push(mesh);
      }
    },dispose:clear,
  };
}
