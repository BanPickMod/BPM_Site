import { InstancedMesh, Matrix4, Mesh, Object3D } from "three";

/** Static-kit render optimization. Physical nodes remain available for exploded views. */
export function batchStaticParts(groups: Object3D[]) {
  const batches: { mesh: InstancedMesh; sources: Mesh[]; group: Object3D }[] = [];
  for (const group of groups) {
    const matching = new Map<string, Mesh[]>();
    group.traverse(o => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return;
      const key = `${o.geometry.uuid}:${o.material.uuid}`;
      const items = matching.get(key) ?? [];
      items.push(o); matching.set(key, items);
    });
    for (const sources of matching.values()) {
      if (sources.length < 3) continue;
      const mesh = new InstancedMesh(sources[0].geometry, sources[0].material, sources.length);
      mesh.name = `${group.name}__instances_${batches.length}`;
      sources.forEach(o => { o.visible = false; });
      group.add(mesh);
      batches.push({ mesh, sources, group });
    }
  }
  const inverse = new Matrix4(), transform = new Matrix4();
  /** `only` limits a per-frame refresh to the groups that moved; their bounds barely change. */
  function update(excluded = new Set<Mesh>(), hidden = new Set<Mesh>(), only?: Set<Object3D>) {
    for (const { mesh, sources, group } of batches) {
      if (only && !only.has(group)) continue;
      inverse.copy(group.matrixWorld).invert();
      sources.forEach((source, i) => {
        source.visible=excluded.has(source)&&!hidden.has(source);
        transform.multiplyMatrices(inverse, source.matrixWorld);
        // Mesh visibility marks batch sources; ancestor visibility marks a real
        // hidden cover. Keep those meanings distinct in inspection views.
        let parent = source.parent, visible = true;
        while (parent && parent !== group) { visible &&= parent.visible; parent = parent.parent; }
        if (!visible || excluded.has(source) || hidden.has(source)) transform.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, transform);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (!only) { mesh.computeBoundingBox(); mesh.computeBoundingSphere(); }
    }
  }
  groups.forEach(group => group.updateWorldMatrix(true, true));
  update();
  return { update, batches };
}
