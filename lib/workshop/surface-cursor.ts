import {Group,Matrix3,Mesh,MeshBasicMaterial,Object3D,Vector3} from 'three';
import {Line2} from 'three/examples/jsm/lines/Line2.js';
import {LineGeometry} from 'three/examples/jsm/lines/LineGeometry.js';
import {LineMaterial} from 'three/examples/jsm/lines/LineMaterial.js';
import {resolveSurface,projectSurface,surfaceRotation} from './surface-geometry.ts';
import type {SurfaceAnchor,SurfaceTool,TapePiece} from './surface-state.ts';

function ring(segments:number,radius:number,turn=0) {
  return Array.from({length:segments+1},(_,i)=>{
    const a=i/segments*Math.PI*2+turn;return [Math.cos(a)*radius,Math.sin(a)*radius,0];
  }).flat();
}

/** A brush outline lying on the surface, sized to the dab that will land there. */
export function createSurfaceCursor(scene:Object3D) {
  const group=new Group();group.visible=false;scene.add(group);
  // Widths are in screen pixels: ordinary WebGL lines stay one pixel wide and vanish on light plastic.
  const pen=(color:number,linewidth:number)=>new LineMaterial({color,linewidth,depthTest:false,transparent:true});
  const halo=pen(0x000000,6),light=pen(0xffffff,3),tint=pen(0xffffff,3),danger=pen(0xff4d5e,3);
  const stroke=(points:number[],material:LineMaterial,order:number)=>{
    const line=new Line2(new LineGeometry().setPositions(points),material);line.renderOrder=order;group.add(line);return line;
  };
  const circle=ring(48,1),box=ring(4,1.2,Math.PI/4),diagonals=[-.5,-.5,0,.5,.5,0,0,0,0,-.5,.5,0,.5,-.5,0];
  const outer=stroke(circle,halo,20),rim=stroke(circle,light,21),inner=stroke(ring(48,.72),tint,22);
  const core=stroke(ring(32,.4),light,22),shade=stroke(box,halo,20),square=stroke(box,light,21),cross=stroke(diagonals,light,22);
  const parts=[outer,rim,inner,core,shade,square,cross];
  const normal=new Vector3(),matrix=new Matrix3();
  return {
    update(model:Object3D,anchor:SurfaceAnchor|undefined,tool:SurfaceTool,radius:number,color:string,soft:boolean,strip?:{width:number;length:number;rotation:number}) {
      const surface=anchor&&resolveSurface(model,anchor);
      group.visible=!!surface&&tool!=='orbit';
      if(!surface||!anchor||!group.visible)return;
      surface.mesh.updateWorldMatrix(true,false);
      group.position.fromArray(anchor.point);surface.mesh.localToWorld(group.position);
      normal.fromArray(anchor.normal).applyMatrix3(matrix.getNormalMatrix(surface.mesh.matrixWorld)).normalize();
      group.lookAt(group.position.clone().add(normal));
      group.position.addScaledVector(normal,.004);
      group.scale.setScalar(tool==='brush'?radius:tool==='decal'?Math.max(.05,radius):.06);
      const erase=tool==='erase';
      rim.material=erase?danger:light;tint.color.set(erase?'#ff4d5e':color);
      rim.visible=outer.visible=tool!=='decal';inner.visible=tool==='brush'||tool==='pick'||tool==='fill';
      core.visible=tool==='brush'&&soft;shade.visible=square.visible=tool==='decal';cross.visible=erase||tool==='fill'||tool==='mask';
      if(tool==='mask'&&strip) {
        // Outline the strip exactly as it will be laid: same frame as the projection.
        surface.mesh.getWorldQuaternion(group.quaternion).multiply(surfaceRotation(anchor.normal,strip.rotation));
        const half=1.2*Math.SQRT1_2;group.scale.set(strip.width/2/half,strip.length/2/half,1);
        rim.visible=outer.visible=cross.visible=false;shade.visible=square.visible=true;
      }
    },
    hide(){group.visible=false;},
    dispose(){group.removeFromParent();for(const p of parts)p.geometry.dispose();for(const m of [halo,light,tint,danger])m.dispose();},
  };
}

/** Masking tape: a translucent skin over protected parts plus the straight strips. */
export function createMaskingTape(model:Object3D) {
  const material=new MeshBasicMaterial({color:0xf2d268,transparent:true,opacity:.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6});
  const tapes=new Map<string,Mesh[]>(),strips=new Map<string,Mesh>();
  const clear=(id:string)=>{for(const m of tapes.get(id)??[])m.removeFromParent();tapes.delete(id);};
  const peel=(id:string)=>{const m=strips.get(id);if(m){m.removeFromParent();m.geometry.dispose();}strips.delete(id);};
  const skin=(mesh:Mesh)=>{mesh.userData.workshopPaint=true;mesh.userData.workshopTape=true;mesh.renderOrder=3;return mesh;};
  return {
    sync(ids:string[],pieces:TapePiece[]) {
      for(const id of [...tapes.keys()])if(!ids.includes(id))clear(id);
      for(const id of ids) {
        if(tapes.has(id))continue;
        const sources:Mesh[]=[];
        model.getObjectByName(id)?.traverse(o=>{if(o instanceof Mesh&&!o.userData.workshopPaint&&!o.userData.workshopDecal)sources.push(o);});
        tapes.set(id,sources.map(source=>{
          // The geometry stays owned by the source part.
          const tape=skin(new Mesh(source.geometry,material));
          tape.position.copy(source.position);tape.quaternion.copy(source.quaternion);tape.scale.copy(source.scale);
          source.parent!.add(tape);return tape;
        }));
      }
      const wanted=new Set(pieces.map(p=>p.id));
      for(const id of [...strips.keys()])if(!wanted.has(id))peel(id);
      for(const piece of pieces) {
        if(strips.has(piece.id))continue;
        const projected=projectSurface(model,piece.anchor,piece.width,piece.length,piece.rotation);if(!projected)continue;
        const mesh=skin(new Mesh(projected.geometry,material));mesh.userData.tapeId=piece.id;
        projected.parent.add(mesh);strips.set(piece.id,mesh);
      }
    },
    dispose(){for(const id of [...tapes.keys()])clear(id);for(const id of [...strips.keys()])peel(id);material.dispose();},
  };
}

const arrow="<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><path d='M12 1v8M12 15v8M1 12h8M15 12h8' stroke='black' stroke-width='5'/><path d='M12 2v6M12 16v6M2 12h6M16 12h6' stroke='white' stroke-width='2'/></svg>";
/** Pointer used while a surface tool is active; visible on dark and light stages. */
export const PAINT_POINTER=`url("data:image/svg+xml,${encodeURIComponent(arrow)}") 12 12, crosshair`;
