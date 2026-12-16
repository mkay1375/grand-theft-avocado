import type { Thing } from "./city";
import regions from "../public/tehran/districts.json" with { type: "json" };

// Bundle the same boundaries as the pause map. Index spans once, so styling
// each newly streamed lot only visits edges in its own 200 m row.
type Edge = [number, number, number, number];
const row = (z: number) => Math.floor(z / 200);
const districts = regions.map(({ district, rings }) => {
  const edges: Edge[] = [];
  const rows = new Map<number, Edge[]>();
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const ring of rings) {
    for (let n = 1; n < ring.length; n++) {
      const [x, z] = ring[n - 1],
        [u, v] = ring[n];
      if (x === u && z === v) continue;
      const edge: Edge = [x, z, u, v];
      edges.push(edge);
      left = Math.min(left, x, u);
      right = Math.max(right, x, u);
      top = Math.min(top, z, v);
      bottom = Math.max(bottom, z, v);
      for (let j = row(Math.min(z, v)); j <= row(Math.max(z, v)); j++) {
        let span = rows.get(j);
        if (!span) rows.set(j, (span = []));
        span.push(edge);
      }
    }
  }
  return { district, edges, rows, left, right, top, bottom };
});

export function districtAt(x: number, z: number) {
  for (const d of districts) {
    if (x < d.left || x > d.right || z < d.top || z > d.bottom) continue;
    let inside = false;
    for (const [a, b, u, v] of d.rows.get(row(z)) ?? []) {
      if (z < Math.min(b, v) || z > Math.max(b, v) || x > Math.max(a, u))
        continue;
      const cross = (u - a) * (z - b) - (v - b) * (x - a);
      // Shared edges belong to the first district in the source.
      if (cross === 0 && x >= Math.min(a, u)) return d.district;
      if ((b <= z && z < v && cross > 0) || (v <= z && z < b && cross < 0))
        inside = !inside;
    }
    if (inside) return d.district;
  }
  // Playable squares extend outside the municipal outline. Carry the nearest
  // street character over the edge, including the long, narrow western tail.
  let nearest = 1,
    best = Infinity;
  for (const d of districts) {
    const dx = Math.max(0, d.left - x, x - d.right),
      dz = Math.max(0, d.top - z, z - d.bottom);
    if (dx * dx + dz * dz >= best) continue;
    for (const [a, b, u, v] of d.edges) {
      const sx = u - a,
        sz = v - b;
      const t = Math.max(
        0,
        Math.min(1, ((x - a) * sx + (z - b) * sz) / (sx * sx + sz * sz)),
      );
      const dist = (x - a - t * sx) ** 2 + (z - b - t * sz) ** 2;
      if (dist < best) {
        best = dist;
        nearest = d.district;
      }
    }
  }
  return nearest;
}

type Motif = "pilasters" | "screens" | "fins" | "courses" | "tile" | "steel";
type Style = 0 | 1 | 2 | 3;
type Lot = [style: Style, height: number];
function profile(
  motif: Motif,
  body: string,
  accent: string,
  ...lots: [Lot, Lot, Lot, Lot, Lot]
) {
  return { motif, body, accent, lots };
}

// Five massing and facade combinations per district in municipal order.
// The palettes and heights are artistic interpretations of street character.
// 0 buff brick, 1 limestone, 2 timber loggias, 3 curtain wall.
// prettier-ignore
export const profiles = [
  // 1 Shemiran • warm carved stone, villas and tall apartments
  profile("pilasters", "#eee1c7", "#aa804e", [1, 21], [1, 29], [0, 14], [2, 27], [1, 42]),
  // 2 Shahrak-e Gharb • bronze screens and high terraces
  profile("screens", "#704838", "#d4b895", [2, 27], [1, 20], [0, 19], [3, 40], [2, 29]),
  // 3 Vanak • dark curtain walls and bronze spandrels
  profile("fins", "#344149", "#cd9962", [3, 29], [2, 22], [3, 41], [1, 26], [0, 20]),
  // 4 Tehranpars • alternating brick and garden terraces
  profile("screens", "#985f44", "#dbd1b3", [0, 14], [2, 20], [1, 21], [2, 27], [0, 20]),
  // 5 Jannat Abad • pale stucco, timber and slab blocks
  profile("screens", "#d7c6ae", "#69473c", [2, 21], [2, 29], [1, 21], [0, 15], [2, 38]),
  // 6 Valiasr and Keshavarz • shaded offices and older civic brick
  profile("fins", "#b3a28c", "#405656", [3, 21], [0, 20], [3, 28], [0, 15], [1, 21]),
  // 7 Sohrevardi • brick infill and ornamented stone
  profile("pilasters", "#c79d79", "#744639", [0, 20], [1, 14], [0, 15], [1, 27], [3, 21]),
  // 8 Narmak • light apartment blocks and square-front terraces
  profile("pilasters", "#d8d1b9", "#65766e", [1, 14], [2, 20], [1, 21], [0, 14], [1, 27]),
  // 9 Mehrabad • framed hangars and low masonry
  profile("steel", "#8d9795", "#b76635", [0, 13], [3, 15], [0, 19], [1, 14], [3, 21]),
  // 10 Beryanak • compact cinnamon brick and white string courses
  profile("courses", "#9d5940", "#e7d6b7", [0, 12.5], [0, 14], [1, 20], [0, 19], [0, 15]),
  // 11 Moniriyeh • buff bands and ochre masonry
  profile("courses", "#d0ae7d", "#775139", [0, 15], [1, 19], [0, 13], [1, 14], [0, 21]),
  // 12 Bazaar • turquoise glazed bands over stepped brick arches
  profile("tile", "#a46a40", "#158e95", [0, 12.5], [0, 14], [0, 13], [1, 15], [0, 19]),
  // 13 Piroozi • terraced edges and sand brick
  profile("screens", "#775a48", "#c5a475", [2, 15], [0, 20], [2, 21], [1, 14], [0, 13]),
  // 14 Dulab • pale piers and dark fired clay
  profile("courses", "#e2d4b5", "#8e4733", [0, 14], [1, 19], [0, 13], [0, 21], [1, 15]),
  // 15 Afsariyeh • low red brick and concrete lintels
  profile("courses", "#a66849", "#aaa597", [0, 13], [0, 14], [2, 19], [0, 12.5], [1, 15]),
  // 16 Railway streets • brick infill and exposed ironwork
  profile("steel", "#535653", "#ad6144", [0, 12.5], [0, 15], [3, 19], [0, 14], [1, 13]),
  // 17 Yaftabad • dense ochre low-rise
  profile("courses", "#b28559", "#744331", [0, 12.5], [0, 13], [0, 14], [1, 15], [0, 19]),
  // 18 Western workshops • slate sheds and rust panels
  profile("steel", "#5a6668", "#c7834d", [0, 14], [3, 13], [0, 12.5], [2, 15], [0, 20]),
  // 19 Khani Abad • garden walls and clay screens
  profile("screens", "#b97c51", "#754f3a", [0, 13], [2, 15], [0, 14], [0, 12.5], [2, 19]),
  // 20 Rey • blue ceramic and honey brick arcades
  profile("tile", "#cea36b", "#285f86", [0, 13], [0, 15], [1, 14], [0, 12.5], [1, 19]),
  // 21 Western industrial corridor • cool metal and glass
  profile("steel", "#b7bfbe", "#3f6875", [3, 14], [0, 13], [3, 20], [0, 15], [3, 26]),
  // 22 Chitgar • towers with lake-blue fins and tall crowns
  profile("fins", "#dfdfd6", "#41758a", [3, 45], [2, 39], [3, 52], [0, 21], [2, 47]),
];

export function design(o: Pick<Thing, "x" | "z">) {
  const district = districtAt(o.x, o.z);
  // Avoid consuming any of the lot generator's random stream or using style
  // and height as inputs, so reloading a block preserves damage IDs.
  let hash =
    Math.imul(Math.round(o.x * 10), 0x9e3779b1) ^
    Math.imul(Math.round(o.z * 10), 0x85ebca77);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  const variant = (hash >>> 16) % 5;
  const [style, h] = profiles[district - 1].lots[variant];
  const height = h + ((hash & 65535) / 65535 - 0.5) * 2;
  return { district, style, height, variant };
}
