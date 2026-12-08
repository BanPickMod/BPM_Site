import { Object3D, Vector3 } from "three";
import type { Kit } from "./project.ts";
import { rigNodes } from "./kinematics.ts";

/** Closest points on two finite segments, including parallel/degenerate cases. */
export function segmentDistance(a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
  const u=b.clone().sub(a),v=d.clone().sub(c),w=a.clone().sub(c);
  const aa=u.dot(u),bb=u.dot(v),cc=v.dot(v),dd=u.dot(w),ee=v.dot(w),den=aa*cc-bb*bb;
  if(aa<1e-12&&cc<1e-12)return a.distanceTo(c);
  if(aa<1e-12)return a.distanceTo(c.clone().addScaledVector(v,Math.max(0,Math.min(1,ee/cc))));
  let s=den>1e-12?Math.max(0,Math.min(1,(bb*ee-cc*dd)/den)):0;
  let t=cc>1e-12?(bb*s+ee)/cc:0;
  if(t<0){t=0;s=Math.max(0,Math.min(1,-dd/aa));}
  else if(t>1){t=1;s=Math.max(0,Math.min(1,(bb-dd)/aa));}
  return a.clone().addScaledVector(u,s).distanceTo(c.clone().addScaledVector(v,t));
}

export function measureHoseClearance(model: Object3D, kit: Kit) {
  const nodes=rigNodes(model); model.updateMatrixWorld(true);
  return (kit.kinematics?.chains??[]).filter(c=>c.kind==="hose").map(c=>{
    const points=c.nodes.map(n=>nodes.get(n)!.getWorldPosition(new Vector3()));
    points.push(nodes.get(c.end)!.getWorldPosition(new Vector3()));
    let bend=Infinity,gap=Infinity;
    for(let i=1;i<points.length-1;i++) {
      const a=points[i-1],b=points[i],d=points[i+1];
      const cross=b.clone().sub(a).cross(d.clone().sub(a)).length();
      if(cross>1e-10)bend=Math.min(bend,a.distanceTo(b)*b.distanceTo(d)*d.distanceTo(a)/(2*cross));
    }
    // Nearby sections belong to the same continuous elbow, not separate hoses.
    for(let i=0;i<points.length-1;i++)for(let j=i+4;j<points.length-1;j++)
      gap=Math.min(gap,segmentDistance(points[i],points[i+1],points[j],points[j+1])-2*c.radius);
    return {name:c.start,radius:c.radius,bend,gap};
  });
}
