// Rebuild from the JSON result of this OpenStreetMap Overpass query:
// [out:json][timeout:90];rel(id:6728830,6728863,6728896,6728897,6729031,6729032,6729033,6729034,6729035,6729036,6729037,6729109,6729110,6729111,6729112,6729501,6729502,6729503,6729505,6729506,6729507,6729508);out geom;
import { readFileSync } from "node:fs";
import { address, page, span } from "../src/pages.ts";
import { northBounds, project } from "./osm.mjs";

const same = (a, b) => a.lon === b.lon && a.lat === b.lat;

// Join by exact OSM endpoints before metre rounding. Members can arrive in
// either order or direction. Never bridge an open boundary with a shortcut.
function join(relation, role) {
  const ways = relation.members
    .filter((m) => m.type === "way" && m.role === role)
    .map((m) => m.geometry);
  const rings = [];
  while (ways.length) {
    const chain = ways.pop();
    while (!same(chain[0], chain.at(-1))) {
      const end = chain.at(-1);
      const i = ways.findIndex((w) => same(w[0], end) || same(w.at(-1), end));
      if (i < 0) throw Error("Open district boundary " + relation.id);
      const [way] = ways.splice(i, 1);
      if (!same(way[0], end)) way.reverse();
      chain.push(...way.slice(1));
    }
    const ring = chain
      .map(project)
      .filter(
        ([x, z], i, p) => i === 0 || x !== p[i - 1][0] || z !== p[i - 1][1],
      );
    if (ring.length < 4) throw Error("Degenerate boundary " + relation.id);
    rings.push(ring);
  }
  return rings;
}

export function boundaries(file) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (data.remark || data.elements?.length !== 22)
    throw Error(data.remark || "Expected all 22 Tehran districts");
  const regions = data.elements.map((relation) => {
    const district = Number(
      /^District (\d+)$/.exec(relation.tags["name:en"])?.[1],
    );
    const center =
      relation.members.find((m) => m.role === "admin_centre") ??
      relation.members.find((m) => m.role === "label");
    const rings = join(relation, "outer");
    if (!center || !rings.length)
      throw Error("Incomplete district " + relation.id);
    rings.push(...join(relation, "inner"));
    const [x, z] = project(center);
    return { district, rings, center: { x, z } };
  });
  regions.sort((a, b) => a.district - b.district);
  if (regions.some((r, i) => r.district !== i + 1))
    throw Error("Missing or duplicate district");
  return regions;
}

// The packer queries hundreds of thousands of points. Index immutable
// rings once and test only edges spanning the query's 200 m row.
const cache = new WeakMap();
const row = (z) => Math.floor(z / 200);
function index(rings) {
  const ready = cache.get(rings);
  if (ready) return ready;
  const edges = [],
    rows = new Map();
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const ring of rings) {
    let [x, z] = ring.at(-1);
    for (const [u, v] of ring) {
      if (x === u && z === v) continue;
      left = Math.min(left, u);
      right = Math.max(right, u);
      top = Math.min(top, v);
      bottom = Math.max(bottom, v);
      const edge = [x, z, u, v];
      edges.push(edge);
      for (let j = row(Math.min(z, v)); j <= row(Math.max(z, v)); j++) {
        if (!rows.has(j)) rows.set(j, []);
        rows.get(j).push(edge);
      }
      x = u;
      z = v;
    }
  }
  const shape = { edges, rows, left, right, top, bottom };
  cache.set(rings, shape);
  return shape;
}

// Even-odd fill also handles holes and disjoint components. A point exactly
// on a shared edge is part of both districts.
export function contains(rings, x, z) {
  const { left, right, top, bottom, rows } = index(rings);
  if (x < left || x > right || z < top || z > bottom) return false;
  let inside = false;
  for (const [a, b, u, v] of rows.get(row(z)) ?? []) {
    if (z < Math.min(b, v) || z > Math.max(b, v) || x > Math.max(a, u))
      continue;
    const cross = (u - a) * (z - b) - (v - b) * (x - a);
    if (cross === 0 && x >= Math.min(a, u)) return true;
    if ((b <= z && z < v && cross > 0) || (v <= z && z < b && cross < 0))
      inside = !inside;
  }
  return inside;
}

export function footprint(regions) {
  const pages = new Set();
  // Preserve the original playable rectangle, including its eastern limit.
  const [west, east, north, south] = northBounds;
  for (let i = page(west); i <= page(east); i++)
    for (let j = page(north); j <= page(south); j++) pages.add(address(i, j));

  for (const { rings } of regions) {
    const { left, right, top, bottom, edges } = index(rings);
    for (let i = Math.ceil(left / span) - 1; i <= page(right); i++)
      for (let j = Math.ceil(top / span) - 1; j <= page(bottom); j++) {
        const key = address(i, j);
        if (pages.has(key)) continue;
        const x = (i + 0.5) * span,
          z = (j + 0.5) * span,
          half = span / 2;
        // A page either has its centre inside or touches a boundary.
        // Test segment vs closed square along X, Z and the segment normal.
        if (
          contains(rings, x, z) ||
          edges.some(([a, b, u, v]) => {
            if (
              Math.max(a, u) < x - half ||
              Math.min(a, u) > x + half ||
              Math.max(b, v) < z - half ||
              Math.min(b, v) > z + half
            )
              return false;
            const dx = u - a,
              dz = v - b;
            return (
              Math.abs(dx * (z - b) - dz * (x - a)) <=
              half * (Math.abs(dx) + Math.abs(dz))
            );
          })
        )
          pages.add(key);
      }
  }
  return pages;
}
