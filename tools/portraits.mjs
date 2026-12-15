// Adapt only the heads and hands from the CC0 MakeHuman hm08 mesh.
// The target format lists sparse XYZ deltas per vertex, in decimetres.
import * as T from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const lines = async (name) =>
  (await readFile(join(process.argv[2], name), "utf8")).split(/\r?\n/);
const base = [],
  faces = [];
let body = false;
for (const line of await lines("base.obj")) {
  const [op, ...values] = line.trim().split(/\s+/);
  if (op === "v") base.push(new T.Vector3(...values.map(Number)));
  if (op === "g") body = values[0] === "body";
  if (op === "f" && body) faces.push(values.map((v) => parseInt(v) - 1));
}
const root = new T.Group();
const material = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.73,
});
function region(take, transform, shade) {
  const pos = [],
    rgb = [],
    idx = [],
    used = new Map();
  for (const face of faces) {
    if (!face.every((i) => take(base[i]))) continue;
    const ids = face.map((i) => {
      if (!used.has(i)) {
        used.set(i, pos.length / 3);
        pos.push(...transform(i));
        rgb.push(...shade(base[i]));
      }
      return used.get(i);
    });
    for (let i = 2; i < ids.length; i++) idx.push(ids[0], ids[i - 1], ids[i]);
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  return geo;
}
function store(name, geo) {
  const mesh = new T.Mesh(geo, material);
  mesh.name = name;
  root.add(mesh);
}
for (const [name, target] of [
  ["adult", "male-young"],
  ["older", "male-old"],
  ["woman", "female-young"],
]) {
  const v = base.map((p) => p.clone());
  for (const line of await lines("caucasian-" + target + ".target")) {
    if (!/^\d/.test(line)) continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    v[i].add(new T.Vector3(x, y, z));
  }
  const eye = v
    .slice(13606, 13614)
    .reduce((a, p) => a.add(p), new T.Vector3())
    .multiplyScalar(1 / 8);
  const female = name === "woman";
  const height = female ? 0.087 : 0.074;
  const scale = female ? 0.093 : 0.096;
  const loc = (p) =>
    new T.Vector3(
      p.x * scale,
      (p.y - eye.y) * scale + height,
      (p.z - eye.z) * scale * (p.z < eye.z ? 0.915 : 1) + 0.065,
    );
  const head = region(
    (p) => p.y > 6.04 && Math.abs(p.x) < 0.92,
    (i) => loc(v[i]),
    (p) => {
      const col = new T.Color("#d19775"),
        x = Math.abs(p.x),
        y = p.y;
      if (p.z > 1.3) {
        const lips = ((y - 6.586) / 0.081) ** 2 + (x / 0.272) ** 2;
        if (lips < 1.1) col.lerp(new T.Color("#a24942"), 0.74);
        if (
          Math.abs(y - 7.427 + 0.67 * (x - 0.31) ** 2) < 0.056 &&
          x < 0.525 &&
          x > 0.115
        )
          col.multiplyScalar(0.23);
        if (y < 7.38 && y > 7.16 && x > 0.137 && x < 0.5)
          col.multiplyScalar(0.72);
        if (y < 6.73 && !female)
          col.multiplyScalar(name === "older" ? 0.71 : 0.62);
      }
      if (y < 6.34 || p.z < 0.22) col.multiplyScalar(0.72);
      if (p.z < 0.23 && y > 6.97)
        col.lerp(new T.Color(name === "older" ? "#858580" : "#241f1e"), 0.96);
      return col;
    },
  );
  const parts = [head];
  for (const s of [-1, 1]) {
    const center = loc(eye);
    center.x *= s;
    for (const [hex, r, d, z] of [
      ["#e1dace", 0.0145, 0.015, 0],
      ["#493222", 0.0061, 0.0022, 0.0134],
      ["#1a1311", 0.0031, 0.0015, 0.0146],
    ]) {
      const globe = new T.SphereGeometry(1, 14, 10)
        .scale(r, r, d)
        .translate(center.x, center.y, center.z + z);
      globe.deleteAttribute("uv");
      const colors = Array.from(
        { length: globe.attributes.position.count },
        () => new T.Color(hex).toArray(),
      ).flat();
      globe.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      parts.push(globe);
    }
  }
  store(name, mergeGeometries(parts));
}
for (const s of [-1, 1]) {
  const wrist = new T.Vector3(s * 4.29, 2.51, 1.66);
  const dir = new T.Vector3(s * 0.49, -1.21, 1.355).normalize();
  const rot = new T.Quaternion().setFromUnitVectors(
    dir,
    new T.Vector3(s * 0.643, -0.766, 0),
  );
  store(
    s === 1 ? "left" : "right",
    region(
      (p) =>
        p.x * s > 3.7 &&
        p.y < 3.12 &&
        p.z > 1.12 &&
        p.clone().sub(wrist).dot(dir) > -0.23,
      (i) =>
        base[i].clone().sub(wrist).applyQuaternion(rot).multiplyScalar(0.096),
      () => new T.Color("#ffffff"),
    ),
  );
}
const bytes = await new GLTFExporter().parseAsync(root, { binary: true });
await writeFile("public/art/portraits.glb", new Uint8Array(bytes));
