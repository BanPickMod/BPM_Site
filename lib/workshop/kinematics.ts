import { Object3D, Vector3 } from "three";
import type { Kit } from "./project.ts";

const indices = new WeakMap<Object3D, Map<string, Object3D>>();
export function rigNodes(model: Object3D) {
  let nodes = indices.get(model);
  if (!nodes) { nodes = new Map(); model.traverse(n => nodes!.set(n.name, n)); indices.set(model, nodes); }
  return nodes;
}

/** Equal, fixed-length polygonal arc; endpoints and each hose segment length are exact. */
export function arcChain(a: Vector3, b: Vector3, lengths: number[], pole: Vector3) {
  const axis = b.clone().sub(a), distance = axis.length(), length = lengths.reduce((s, v) => s + v, 0);
  if (distance > length + 1e-5) throw Error(`Hose exceeds service-loop length: ${distance} > ${length}`);
  axis.normalize();
  const normal = pole.clone().addScaledVector(axis, -pole.dot(axis));
  if (normal.lengthSq() < 1e-8) normal.set(1, 0, 0).addScaledVector(axis, -axis.x);
  normal.normalize();
  let lo = 0, hi = Math.PI * 2 - 1e-5;
  const count = lengths.length;
  for (let j = 0; j < 45; j++) {
    const angle = (lo + hi) / 2;
    const chord = lengths[0] * Math.sin(angle / 2) / Math.sin(angle / (2 * count));
    if (chord > distance) lo = angle; else hi = angle;
  }
  const angle = (lo + hi) / 2, radius = lengths[0] / (2 * Math.sin(angle / (2 * count)));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = angle * (i / count - .5);
    return a.clone().addScaledVector(axis, distance / 2 + radius * Math.sin(t))
      .addScaledVector(normal, radius * (Math.cos(t) - Math.cos(angle / 2)));
  });
}

export function yokeChain(a: Vector3, b: Vector3, lengths: number[], pole: Vector3) {
  const axis = b.clone().sub(a), distance = axis.length(), [l1, l2] = lengths;
  if (distance > l1 + l2 + 1e-5 || distance < Math.abs(l1 - l2) - 1e-5) throw Error("Yoke travel exceeds reach");
  axis.normalize();
  const bend = pole.clone().addScaledVector(axis, -pole.dot(axis)).normalize();
  const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  return [a, a.clone().addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along))), b];
}

function aim(node: Object3D, start: Vector3, end: Vector3) {
  const parent = node.parent!;
  const a = parent.worldToLocal(start.clone()), b = parent.worldToLocal(end.clone());
  node.position.copy(a);
  node.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize());
  node.updateMatrixWorld(true);
}

export function solveKinematics(model: Object3D, kit: Kit) {
  const rig = kit.kinematics;
  if (!rig) return;
  const nodes = rigNodes(model), world = (name: string) => nodes.get(name)!.getWorldPosition(new Vector3());
  model.updateMatrixWorld(true);
  for (const c of rig.chains) {
    const a = world(c.start), b = world(c.end), pole = new Vector3().fromArray(c.pole);
    if(c.plane==="side-up") {
      const axis=b.clone().sub(a); pole.set(0,axis.z,-axis.y);
      if(pole.y<0)pole.negate();
      if(pole.lengthSq()<1e-12)pole.set(0,1,0);
    }
    const points = c.kind === "hose" ? arcChain(a, b, c.lengths, pole) : yokeChain(a, b, c.lengths, pole);
    c.nodes.forEach((name, i) => aim(nodes.get(name)!, points[i], points[i + 1]));
  }
  for (const c of rig.actuators) {
    const a = world(c.start), b = world(c.end), distance = a.distanceTo(b);
    if (distance > c.barrelLength + c.rodLength || distance < c.barrelLength) throw Error(`Cylinder stroke exceeds overlap: ${c.start}, ${distance}`);
    aim(nodes.get(c.barrel)!, a, b);
    // Rod geometry extends backwards from its moving eye, overlapping the barrel.
    aim(nodes.get(c.rod)!, b, b.clone().add(b.clone().sub(a)));
  }
  for(const c of rig.telescopes??[]) {
    const a=world(c.start),b=world(c.end),distance=a.distanceTo(b),axis=b.clone().sub(a).normalize();
    if(distance<c.length || distance>c.length+c.stages.length*(c.length-c.overlap)) throw Error(`Telescopic stroke exceeds overlap: ${c.start}, ${distance}`);
    aim(nodes.get(c.barrel)!,a,b);
    c.stages.forEach((name,i)=>{
      const eye=a.clone().addScaledVector(axis,c.length+(distance-c.length)*(i+1)/c.stages.length);
      aim(nodes.get(name)!,eye,eye.clone().add(axis));
    });
  }
}

type BeltSegment = { length: number; sample(t: number): number[] };
export function beltPath(circles: number[][]) {
  const tau = Math.PI * 2, segments: BeltSegment[] = [];
  const tangents = circles.map(([y, z, r], i) => {
    const [y2, z2, r2] = circles[(i + 1) % circles.length];
    const dy = y2 - y, dz = z2 - z, length = Math.hypot(dy, dz), c = (r - r2) / length, s = Math.sqrt(1 - c * c);
    const ny = c * dy / length - s * dz / length, nz = c * dz / length + s * dy / length;
    return { y1: y + r * ny, z1: z + r * nz, y2: y2 + r2 * ny, z2: z2 + r2 * nz, angle: Math.atan2(nz, ny) };
  });
  circles.forEach(([y, z, r], i) => {
    const t = tangents[i], incoming = tangents[(i + circles.length - 1) % circles.length].angle;
    const sweep = ((incoming - t.angle) % tau + tau) % tau;
    segments.push({ length: r * sweep, sample: u => {
      const a = incoming - u * sweep;
      return [y + r * Math.cos(a), z + r * Math.sin(a), Math.atan2(-Math.cos(a), Math.sin(a))];
    } });
    segments.push({ length: Math.hypot(t.y2 - t.y1, t.z2 - t.z1), sample: u =>
      [t.y1 + (t.y2 - t.y1) * u, t.z1 + (t.z2 - t.z1) * u, Math.atan2(-Math.cos(t.angle), Math.sin(t.angle))] });
  });
  const length = segments.reduce((s, v) => s + v.length, 0);
  return { length, sample(distance: number) {
    let u = ((distance % length) + length) % length;
    for (const s of segments) { if (u <= s.length && s.length > 1e-8) return s.sample(u / s.length); u -= s.length; }
    return segments[0].sample(0);
  } };
}

/** Common bogie compression review; idler travel preserves total belt length. Not terrain physics. */
export function applyRunningGear(model: Object3D, kit: Kit, distance = 0, compression = 0) {
  const nodes = rigNodes(model), travel = Math.max(0, Math.min(.045, compression));
  for (const belt of kit.kinematics?.belts ?? []) {
    const { path, circles, wheelShift, swingY } = compressedBeltPath(belt.circles, travel);
    belt.idlers.forEach((name, i) => {
      const node=nodes.get(name)!;
      node.position.set(belt.centerX??0,circles[i][1],-circles[i][0]);
    });
    belt.nodes.forEach((name, i) => {
      const node = nodes.get(name)!, [y, z, angle] = path.sample((i + .5) * path.length / belt.nodes.length + distance);
      node.position.set(belt.centerX??0, z, -y); node.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), angle);
    });
    belt.wheels.forEach((name, i) => {
      const node = nodes.get(name)!;
      node.position.y = -.24 + travel;
      node.position.z = -(belt.group.startsWith("E") ? [-.42,0,.42][i] : [-.34,0,.34][i]) - wheelShift;
      node.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -distance / belt.radius);
    });
    const leverAngle = Math.atan2(.16 - travel,-swingY) - Math.atan2(.16,.22);
    belt.arms.forEach(name => nodes.get(name)!.quaternion.setFromAxisAngle(new Vector3(1,0,0),leverAngle));
  }
}

export function compressedBeltPath(source: number[][], travel: number) {
  const original = beltPath(source), circles = source.map(c => [...c]);
  const leverLength = Math.hypot(.22,.16), swingY = -Math.sqrt(leverLength ** 2 - (-.16 + travel) ** 2);
  const wheelShift = .22 + swingY;
  circles[2][1] += travel; circles[3][1] += travel;
  circles[2][0] += wheelShift; circles[3][0] += wheelShift;
  let lo = 0, hi = .15;
  for (let i = 0; i < 25; i++) {
    const shift = (lo + hi) / 2;
    circles[0][0] = source[0][0] - shift; circles[1][0] = source[1][0] + shift;
    if (beltPath(circles).length < original.length) lo = shift; else hi = shift;
  }
  return { path: beltPath(circles), circles, wheelShift, swingY };
}
