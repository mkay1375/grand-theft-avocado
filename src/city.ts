import { assetUrl } from "./assets";
import { phase } from "./loading";
import { random } from "./art";
import { heightField } from "./terrain";
import type { Road, North } from "./region";
export { bounds } from "./region";
export type { Road } from "./region";
export const asphaltOverhang = 0.335;
const mapReady = phase("Loading the map", 10, 25, 3);
async function download<T>(url: string, decode: (r: Response) => Promise<T>) {
  const response = await fetch(assetUrl(url));
  if (!response.ok) throw Error("Failed to load " + url);
  const result = await decode(response);
  mapReady();
  return result;
}
const [central, field, north] = await Promise.all([
  download<Road[]>("roads.json", (r) => r.json()),
  download("terrain.bin", (r) => r.arrayBuffer().then(heightField)),
  download<North>("north.json", (r) => r.json()),
]);
export const terrain = field,
  roads = central.concat(north.roads),
  parks = north.parks;
export const centralCount = central.length;
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(b, n));
export const dist = (x: number, z: number, u: number, v: number) =>
  Math.hypot(u - x, v - z);
export function near(x: number, z: number, r: Road) {
  const [a, b, u, v] = r,
    dx = u - a,
    dz = v - b,
    f = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
  return dist(x, z, a + f * dx, b + f * dz);
}
// The steepest lots drop almost nine metres from centre to corner.
export const foundationDepth = 10;
const rand = random(347);
export type Thing = {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  a: number;
  h: number;
  hp: number;
  kind: string;
  style: number;
  district?: number;
  variant?: number;
  landmark?: "shrine" | "market";
  // Mapped buildings use a stable damage key. Near-rectangles keep the
  // existing oriented box. Other outlines use absolute X/Z metres, outer
  // ring first (positive signed area), then holes, without closing vertices.
  mapId?: number;
  footprint?: [number, number][][];
  placeName?: string;
  use?: "home" | "commercial" | "industrial" | "public" | "religious";
};
export const things: Thing[] = [];
const occ = new Set<number>(),
  id = (x: number, z: number) => Math.round(x / 2) * 5000 + Math.round(z / 2);
// Keep the original seed and input order for saved damage indices.
const areas = central.filter((r) => r[4] >= 10).sort((a, b) => b[4] - a[4]);
function layout() {
  for (const [x, z, u, v, w] of central) {
    const a = Math.atan2(u - x, v - z),
      l = dist(x, z, u, v),
      s = Math.sin(a),
      c = Math.cos(a);
    for (let j = -w / 2 - 1; j < w / 2 + 2; j++)
      for (let i = -1; i < l + 2; i++)
        occ.add(id(x + s * i + c * j, z + c * i - s * j));
  }
  const used = new Set<number>();
  function place(
    x: number,
    z: number,
    w: number,
    d: number,
    a: number,
    h: number,
    kind: string,
    hp: number,
  ) {
    const item: Thing = {
      x,
      y: terrain.height(x, z),
      z,
      w,
      d,
      a,
      h,
      hp,
      kind,
      style: 0,
    };
    things.push(item);
    return item;
  }
  function building(x: number, z: number, w: number, d: number, a: number) {
    const c = Math.cos(a),
      s = Math.sin(a),
      keys = [];
    for (let i = -w / 2; i < w / 2 + 1; i += 1.8)
      for (let j = -d / 2; j < d / 2 + 1; j += 1.8) {
        const k = id(x + c * i + s * j, z - s * i + c * j);
        if (occ.has(k)) return;
        keys.push(k);
      }
    for (const k of keys) occ.add(k);
    const h = 12 + Math.floor(rand() * 6) * 3.2 + (rand() < 0.035 ? 24 : 0);
    const obj = place(x, z, w, d, a, h, "building", 280);
    obj.style = Math.floor(rand() * 4);
  }
  function streetItem(
    x: number,
    z: number,
    a: number,
    side: number,
    lamp: boolean,
    street: string,
  ) {
    const k = id(x, z);
    if (occ.has(k) || used.has(k)) return;
    used.add(k);
    const h = lamp ? 9 : 10 + rand() * 7;
    const obj = place(
      x,
      z,
      0.5,
      0.5,
      a,
      h,
      lamp ? "lamp" : "tree",
      lamp ? 20 : 28,
    );
    if (lamp) obj.style = side;
    else {
      const species = Math.floor(rand() * 3);
      obj.style = street === "Valiasr Street" ? 2 : species;
    }
  }
  for (const [x, z, u, v, w, street] of [
    ...areas,
    ...central.filter((r) => r[4] < 10),
  ]) {
    const a = Math.atan2(u - x, v - z),
      s = Math.sin(a),
      c = Math.cos(a),
      l = dist(x, z, u, v);
    for (const side of [1, -1]) {
      if (w >= 10)
        for (let i = 4; i < l; i += 10) {
          const j = side * (w / 2 + 2.25);
          streetItem(
            x + s * i + c * j,
            z + c * i - s * j,
            a,
            side,
            Math.floor(i / 10) % 4 === 2,
            street,
          );
        }
      for (let i = 7; i < l; i += 16) {
        const j = side * (w / 2 + 12.5);
        building(x + s * i + c * j, z + c * i - s * j, 13 + rand() * 3, 13, a);
      }
    }
  }
  for (let i = 0; i < 14500; i++)
    building(
      -1710 + rand() * 2610,
      -990 + rand() * 2540,
      14 + rand() * 10,
      15 + rand() * 9,
      rand() * 0.28 - 0.14,
    );
  place(-12.2, 488, 0.28, 0.28, 0, 6.6, "sign", 20);
}
layout();
occ.clear();
// Adapt existing lots so indexes in pre-upgrade destruction saves stay stable.
for (const o of things)
  if (o.kind === "building") {
    if (dist(o.x, o.z, -444, -177) < 2) {
      o.landmark = "shrine";
      o.h = 26;
    }
    if (dist(o.x, o.z, -460, -174) < 2) {
      o.landmark = "market";
      o.h = 9.5;
    }
  }
