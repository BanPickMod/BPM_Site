import {Box3,Matrix4,Object3D,Quaternion,Vector3} from 'three';
import type {Kit} from './project.ts';

const BELT=/^tread shoe|^tread hinge pin|^track center guide|^rubber bushed track end connector/;
const HUB=/paired road wheel rim|^drive sprocket|^compensating idler|^upper return roller|brake rotor twin/;
const SPINS=/road wheel rubber tire|road wheel rim|wheel hub dust cover|wheel captive hub nut|^drive sprocket|sprocket replaceable tooth|^compensating idler|^upper return roller|brake rotor/;
const X=new Vector3(1,0,0);
type Point={y:number;z:number};

/** Closed loop through the shoe centres, sampled by arc length in the side (y-z) plane. */
function loop(points:Point[]) {
  const lengths=points.map((p,i)=>{const q=points[(i+1)%points.length];return Math.hypot(q.y-p.y,q.z-p.z);});
  const starts=lengths.map((_,i)=>lengths.slice(0,i).reduce((a,b)=>a+b,0)),total=lengths.reduce((a,b)=>a+b,0);
  const heading=(i:number)=>{const p=points[(i+points.length-1)%points.length],q=points[(i+1)%points.length];return Math.atan2(q.y-p.y,q.z-p.z);};
  return {
    total,
    at(s:number) {
      const u=((s%total)+total)%total;let i=0;while(i<points.length-1&&starts[i+1]<=u)i++;
      const t=lengths[i]?(u-starts[i])/lengths[i]:0,p=points[i],q=points[(i+1)%points.length];
      const a=heading(i),b=heading((i+1)%points.length),turn=Math.atan2(Math.sin(b-a),Math.cos(b-a));
      return {y:p.y+(q.y-p.y)*t,z:p.z+(q.z-p.z)*t,angle:a+turn*t};
    },
    nearest(point:Point) {
      let best=0,gap=Infinity;
      points.forEach((p,i)=>{
        const q=points[(i+1)%points.length],dy=q.y-p.y,dz=q.z-p.z,l=dy*dy+dz*dz||1;
        const t=Math.max(0,Math.min(1,((point.y-p.y)*dy+(point.z-p.z)*dz)/l));
        const d=Math.hypot(point.y-p.y-dy*t,point.z-p.z-dz*t);
        if(d<gap){gap=d;best=starts[i]+t*lengths[i];}
      });
      return best;
    },
  };
}

/**
 * Drives the named track parts of the kit: links travel round their loop and wheels spin.
 * Offsets are layered over the current pose and removed again before the next pose is applied.
 */
export function createRunningGear(model:Object3D,kit:Kit) {
  type Link={node:Object3D;path:ReturnType<typeof loop>;s:number;direction:number;home:ReturnType<ReturnType<typeof loop>['at']>};
  type Wheel={node:Object3D;centre:Vector3;radius:number};
  let links:Link[]=[],wheels:Wheel[]=[],built=false;
  const saved=new Map<Object3D,{position:Vector3;quaternion:Quaternion}>();
  const centreOf=(node:Object3D)=>node.parent!.worldToLocal(new Box3().setFromObject(node).getCenter(new Vector3()));

  /** Reads the geometry once, from the assembled tank pose. `forward` is the sign of z the tank drives towards. */
  function build(forward:number) {
    built=true;model.updateMatrixWorld(true);
    for(const part of kit.parts) {
      const details=(kit.details??[]).filter(d=>d.group===part.id);
      const node=(id:string)=>model.getObjectByName(id);
      const shoes=details.filter(d=>/^tread shoe/.test(d.label)).sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true}));
      if(shoes.length<3)continue;
      const points=shoes.map(d=>centreOf(node(d.node)!)),path=loop(points);
      // The lowest link must move backwards relative to the hull when the tank moves forwards.
      const low=path.nearest(points.reduce((a,b)=>a.y<=b.y?a:b));
      const direction=(path.at(low+.02).z-path.at(low).z)*forward<0?1:-1;
      for(const d of details.filter(d=>BELT.test(d.label))) {
        const n=node(d.node)!,s=path.nearest(centreOf(n));links.push({node:n,path,s,direction,home:path.at(s)});
      }
      const hubs=details.filter(d=>HUB.test(d.label)).map(d=>{
        const n=node(d.node)!,box=new Box3().setFromObject(n);
        return {centre:centreOf(n),radius:Math.max(.02,(box.max.y-box.min.y)/2)};
      });
      if(!hubs.length)continue;
      for(const d of details.filter(d=>SPINS.test(d.label))) {
        const n=node(d.node)!,c=centreOf(n);
        const hub=hubs.reduce((a,b)=>Math.hypot(a.centre.y-c.y,a.centre.z-c.z)<=Math.hypot(b.centre.y-c.y,b.centre.z-c.z)?a:b);
        wheels.push({node:n,centre:hub.centre,radius:hub.radius});
      }
    }
  }

  function release() {
    for(const [node,t] of saved){node.position.copy(t.position);node.quaternion.copy(t.quaternion);}
    saved.clear();
  }
  function shift(node:Object3D,delta:Matrix4) {
    saved.set(node,{position:node.position.clone(),quaternion:node.quaternion.clone()});
    node.updateMatrix();
    delta.multiply(node.matrix).decompose(node.position,node.quaternion,node.scale);
  }
  const turn=new Matrix4(),back=new Matrix4(),spin=new Quaternion();
  function around(from:{y:number;z:number},to:{y:number;z:number},angle:number) {
    turn.makeRotationFromQuaternion(spin.setFromAxisAngle(X,angle)).setPosition(0,to.y,to.z);
    return turn.multiply(back.makeTranslation(0,-from.y,-from.z)).clone();
  }
  return {
    release,
    /** `distance` is how far the tank has driven. */
    apply(distance:number,forward:number) {
      release();
      if(!built)build(forward);
      for(const link of links) {
        const now=link.path.at(link.s+distance*link.direction);
        // atan2(y,z) grows towards +y, which is a negative turn about +x.
        shift(link.node,around(link.home,now,link.home.angle-now.angle));
      }
      for(const wheel of wheels)shift(wheel.node,around(wheel.centre,wheel.centre,distance/wheel.radius*forward));
    },
    get counts(){return {links:links.length,wheels:wheels.length};},
    reset(){release();links=[];wheels=[];built=false;},
  };
}
