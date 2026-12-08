import { Object3D, Quaternion, Box3 } from "three";
import type { Kit, NodeTransform, Pose } from "./project";
import { rigNodes, solveKinematics, applyRunningGear } from "./kinematics.ts";

function setTransform(node: Object3D, transform: NodeTransform) {
  node.position.fromArray(transform.position);
  node.quaternion.fromArray(transform.quaternion);
  node.scale.fromArray(transform.scale);
}

/** Endpoint or manually sampled rigid review. Automatic phase timing is deliberately separate. */
export function applyKitPose(model: Object3D, kit: Kit, pose: Pose, hatchesOpen = false, cutaway = false, progress?: number, trackDistance = 0, compression = 0) {
  const nodes = rigNodes(model);
  if (kit.kinematics?.profile === "split-v6") {
    const u = Math.max(0, Math.min(1, progress ?? (pose === "siege" ? 1 : 0)));
    for (const [name, frames] of Object.entries(kit.kinematics.tracks ?? {})) {
      const node = nodes.get(name);
      if (!node) continue;
      let lo=0, hi=frames.length-1;
      while(hi-lo>1) { const mid=(lo+hi)>>1; if(frames[mid].at<u)lo=mid;else hi=mid; }
      const i=lo;
      const a = frames[i], b = frames[i + 1], t = Math.max(0, Math.min(1, (u - a.at) / (b.at - a.at)));
      node.position.fromArray(a.position).lerp({ x: b.position[0], y: b.position[1], z: b.position[2] }, t);
      node.quaternion.fromArray(a.quaternion).slerp(new Quaternion().fromArray(b.quaternion), t);
      node.scale.set(1, 1, 1);
    }
  }
  if (kit.kinematics?.profile !== "split-v6") {
  for (const [name, transform] of Object.entries(kit.poses?.[pose] ?? {})) {
    const node = nodes.get(name);
    if (node) {
      const tank = kit.poses?.tank?.[name], siege = kit.poses?.siege?.[name];
      setTransform(node, transform);
      if (progress !== undefined && tank && siege) {
        const range = kit.kinematics?.motionRanges?.[name] ?? [0,1];
        const t = Math.max(0, Math.min(1, (progress - range[0]) / (range[1] - range[0])));
        const u = kit.kinematics?.motionRanges ? t*t*(3-2*t) : t;
        node.position.fromArray(tank.position).lerp({ x: siege.position[0], y: siege.position[1], z: siege.position[2] }, u);
        for(const [axis,bounds] of Object.entries(kit.kinematics?.positionRanges?.[name]??{})) {
          const t=Math.max(0,Math.min(1,(progress-bounds[0])/(bounds[1]-bounds[0]))),v=t*t*(3-2*t),i=Number(axis);
          node.position.setComponent(i,tank.position[i]+(siege.position[i]-tank.position[i])*v);
        }
        if(name.includes("middle_guard"))node.position.x-=(kit.kinematics?.guardSwing??0)*Math.sin(Math.PI*u);
        node.quaternion.fromArray(tank.quaternion).slerp(new Quaternion().fromArray(siege.quaternion), u);
        node.scale.set(1, 1, 1);
      }
    }
  }
  if(progress!==undefined&&kit.kinematics&&kit.poses?.tank&&kit.poses?.siege) {
    const t=Math.max(0,Math.min(1,(progress-.25)/(.50-.25))),u=t*t*(3-2*t);
    for(const gid of ["E01","E02"]) {
      const names=[`pose_support_arm_${gid}`,`pose_support_elbow_${gid}`,`pose_support_wrist_${gid}`];
      const orientation=(pose:Pose)=>names.reduce((q,name)=>q.multiply(new Quaternion().fromArray(kit.poses![pose]![name].quaternion)),new Quaternion());
      const desired=orientation("tank").slerp(orientation("siege"),u);
      const parent=nodes.get(names[0])!.quaternion.clone().multiply(nodes.get(names[1])!.quaternion);
      nodes.get(names[2])!.quaternion.copy(parent.invert().multiply(desired));
    }
  }
  applyRunningGear(model, kit, trackDistance, compression);
  if (progress !== undefined && progress > 0 && progress < 1 && kit.kinematics) {
    model.updateMatrixWorld(true);
    for (let i = 1; i <= 4; i++) {
      const root = nodes.get(`pose_track_${i}`)!, track = nodes.get(`B0${i}`)!;
      // Belt carriers alone determine ground clearance; service loops are not contact surfaces.
      const bounds = new Box3();
      for (const name of kit.kinematics.belts[i - 1].nodes) bounds.union(new Box3().setFromObject(nodes.get(name)!));
      if (bounds.min.y < 0) { root.position.y -= bounds.min.y; track.updateWorldMatrix(true, true); }
    }
    for (const gid of ["E01", "E02"]) {
      const shoulder = nodes.get(`pose_support_arm_${gid}`)!;
      const swing=kit.kinematics.supportSwing;
      const t=swing?Math.max(0,Math.min(1,(progress-swing.start)/(swing.end-swing.start))):progress;
      shoulder.position.y += (swing?.lift??.30) * Math.sin(Math.PI * t);
      shoulder.position.x -= (swing?.outward??0) * Math.sin(Math.PI * t);
      shoulder.updateWorldMatrix(true, true);
      const bounds = new Box3();
      for (const d of kit.details ?? []) if (d.group === gid && /ground shoe center|ground claw fork toe|ground heel pad/.test(d.label)) bounds.union(new Box3().setFromObject(nodes.get(d.node)!));
      const ceiling=kit.kinematics.footCeiling;
      if(ceiling!==undefined&&progress>.16&&bounds.max.y>ceiling) {
        const shift=bounds.max.y-ceiling; shoulder.position.y-=shift;
        bounds.min.y-=shift; bounds.max.y-=shift;
      }
      if (bounds.min.y < 0) shoulder.position.y -= bounds.min.y;
    }
  }
  }
  solveKinematics(model, kit);
  for (const hatch of kit.inspection?.hatches ?? []) {
    const node = model.getObjectByName(hatch.node);
    if (node) {
      const lift=kit.kinematics?.profile === "split-v6" ? node.position.y-hatch.closed.position[1] : 0;
      setTransform(node, hatchesOpen ? hatch.open : hatch.closed);
      node.position.y+=lift;
    }
  }
  for (const name of kit.inspection?.coverDetails ?? []) {
    const node = model.getObjectByName(name);
    if (node) node.visible = !cutaway;
  }
  // Assembly visibility is assigned by the caller before applying inspection.
  if (cutaway) for (const name of kit.inspection?.coverGroups ?? []) {
    const node = model.getObjectByName(name);
    if (node) node.visible = false;
  }
}
