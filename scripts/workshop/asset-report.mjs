// Static geometry budget, not an FPS benchmark. Usage: node ... [baseline.glb]
import { readFileSync } from "node:fs";
const kit = JSON.parse(readFileSync(new URL("../../public/workshop/crucio/kit.json", import.meta.url), "utf8"));
function report(path) {
  const bytes = readFileSync(path);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8"));
  const primitives = json.meshes.flatMap(m => m.primitives);
  const meshNodes = json.nodes.filter(n => n.mesh !== undefined);
  const triangles = mesh => mesh.primitives.reduce((n, p) => n + json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  return {
    bytes: bytes.length,
    textures: json.textures?.length ?? 0,
    imageBytes: (json.images ?? []).reduce((n,image) => n + (json.bufferViews[image.bufferView]?.byteLength ?? 0),0),
    vertices: primitives.reduce((n,p) => n + json.accessors[p.attributes.POSITION].count,0),
    meshes: json.meshes.length,
    primitives: primitives.length,
    triangles: primitives.reduce((n, p) => n + json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0),
    meshInstances: meshNodes.length,
    instancePrimitives: meshNodes.reduce((n, node) => n + json.meshes[node.mesh].primitives.length, 0),
    instanceTriangles: meshNodes.reduce((n, node) => n + triangles(json.meshes[node.mesh]), 0),
    animations: json.animations?.map(a => ({ name: a.name, channels: a.channels.length })),
  };
}
console.log(JSON.stringify({ current: report(new URL(`../../public${kit.asset}`, import.meta.url)),
  ...(process.argv[2] ? { baseline: report(process.argv[2]) } : {}),
  normalSteps: kit.parts.length, expertParts: kit.details.length }, null, 2));
