import {BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,CanvasTexture,SRGBColorSpace,Color,Vector3,type Object3D} from 'three';
import {projectSurface,tapeFrame} from './surface-geometry.ts';
import {clipOutside} from './tape.ts';
import {decodePatch,type LiveStroke,type PaintStroke,type SurfaceAnchor,type TapePiece} from './surface-state.ts';
import type {Snapshot} from './project.ts';

function brushTexture(soft:boolean) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const c=canvas.getContext('2d')!,gradient=c.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'rgba(255,255,255,1)');gradient.addColorStop(soft?.1:.85,'rgba(255,255,255,1)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=gradient;c.fillRect(0,0,128,128);const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;return map;
}
export function paintProjection(model:Object3D,anchor:SurfaceAnchor,radius:number) {
  const projected=projectSurface(model,anchor,radius*2);if(!projected)return;
  const geometry=projected.geometry.toNonIndexed();projected.geometry.dispose();
  return {parent:projected.parent,position:geometry.attributes.position,normal:geometry.attributes.normal,uv:geometry.attributes.uv};
}
/** Triangles of one dab as [position, normal, uv] vertices, minus whatever tape covered. */
function maskedTriangles(model:Object3D,data:NonNullable<ReturnType<typeof paintProjection>>,masks:TapePiece[]) {
  const {position:p,normal:n,uv}=data,point=new Vector3();
  let triangles=Array.from({length:p.count/3},(_,t)=>[0,1,2].map(j=>{const i=t*3+j;return [p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),uv.getX(i),uv.getY(i)];}));
  for(const mask of masks) {
    const frame=tapeFrame(model,mask.anchor,mask.rotation);if(!frame)continue;
    const half=[mask.width/2,mask.length/2,.05];
    triangles=triangles.flatMap(triangle=>clipOutside(triangle,v=>point.set(v[0],v[1],v[2]).applyMatrix4(frame).toArray(),half));
  }
  return triangles;
}
/** One merged overlay per painted detail and brush type, not one draw per dab. */
export function createSurfacePaint(model:Object3D) {
  const materials={round:new MeshStandardMaterial({map:brushTexture(false),vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,roughness:.65}),soft:new MeshStandardMaterial({map:brushTexture(true),vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,roughness:.65})};
  const cache=new Map<string,ReturnType<typeof paintProjection>>(),live:Mesh[]=[];
  const saved=new Map<string,{signature:string;mesh:Mesh}>();
  function projected(anchor:SurfaceAnchor,radius:number) {
    const key=JSON.stringify([anchor,radius]);if(cache.has(key))return cache.get(key);
    const result=paintProjection(model,anchor,radius);cache.set(key,result);if(cache.size>12000)cache.delete(cache.keys().next().value!);return result;
  }
  function build(items:{stroke:Omit<PaintStroke,'patches'>;point:SurfaceAnchor}[],brush:'round'|'soft') {
    const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],triangles:string[]=[];let parent:Object3D|undefined;
    for(const {stroke,point} of items) {
      const data=projected(point,stroke.radius);if(!data)continue;parent=data.parent;
      const color=new Color(stroke.color),masks=stroke.masks?.filter(m=>m.anchor.detail===point.detail)??[];
      for(const triangle of maskedTriangles(model,data,masks)) {
        for(const v of triangle){positions.push(v[0],v[1],v[2]);normals.push(v[3],v[4],v[5]);uvs.push(v[6],v[7]);colors.push(color.r,color.g,color.b,stroke.opacity);}
        triangles.push(stroke.id);
      }
    }
    if(!parent||!positions.length)return;
    const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));geometry.setAttribute('color',new Float32BufferAttribute(colors,4));
    const mesh=new Mesh(geometry,materials[brush]);mesh.renderOrder=2;mesh.receiveShadow=true;mesh.userData.workshopPaint=true;mesh.userData.paintTriangles=triangles;parent.add(mesh);return mesh;
  }
  const remove=(mesh:Mesh)=>{mesh.removeFromParent();mesh.geometry.dispose();};
  function preview(stroke?:LiveStroke) {
    for(const mesh of live)remove(mesh);live.length=0;if(!stroke)return;
    const groups=new Map<string,SurfaceAnchor[]>();for(const point of stroke.points){const points=groups.get(point.detail)??[];points.push(point);groups.set(point.detail,points);}
    for(const points of groups.values()){const mesh=build(points.map(point=>({stroke,point})),stroke.brush);if(mesh)live.push(mesh);}
  }
  return {
    preview,
    sync(p:Snapshot) {
      const groups=new Map<string,{stroke:PaintStroke;points:SurfaceAnchor[]}[]>();
      for(const stroke of p.customization.strokes)if(stroke.mode===p.mode)for(const patch of stroke.patches) {
        const key=`${patch.detail}:${stroke.brush}`,items=groups.get(key)??[];items.push({stroke,points:decodePatch(patch)});groups.set(key,items);
      }
      for(const [key,entry] of saved)if(!groups.has(key)){remove(entry.mesh);saved.delete(key);}
      for(const [key,items] of groups) {
        const signature=JSON.stringify(items);if(saved.get(key)?.signature===signature)continue;
        const old=saved.get(key);if(old)remove(old.mesh);saved.delete(key);
        const mesh=build(items.flatMap(({stroke,points})=>points.map(point=>({stroke,point}))),items[0].stroke.brush);
        if(mesh)saved.set(key,{signature,mesh});
      }
    },
    dispose(){preview();for(const entry of saved.values())remove(entry.mesh);saved.clear();cache.clear();for(const m of Object.values(materials)){m.map?.dispose();m.dispose();}},
  };
}
