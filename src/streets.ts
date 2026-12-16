import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { roads, dist, asphaltOverhang, near, terrain, type Road } from "./city";
import { Shape, type Point } from "./geometry";
import { grid } from "./terrain";
import { inPark, roadsNear } from "./world";
import { capture, mapped, scene, surface } from "./render";
import { paving } from "./art";
import { azimuth, elevation, skyIntensity } from "./panorama";

function skyDome() {
  const dome = new Shape();
  const radius = 700,
    columns = 128,
    rows = 32;
  function point(i: number, j: number): Point {
    const a = azimuth(i / columns),
      b = j > rows ? -Math.PI / 6 : elevation(j / rows);
    const ring = radius * Math.cos(b);
    return [ring * Math.sin(a), radius * Math.sin(b), -ring * Math.cos(a)];
  }
  for (let i = 0; i < columns; i++) {
    // Stretch the last row of haze below the horizon to meet the ground.
    for (let j = 0; j <= rows; j++) {
      dome.quad(
        point(i, j + 1),
        point(i + 1, j + 1),
        point(i + 1, j),
        point(i, j),
        "#ffffff",
        1 / columns,
        j === rows ? 0 : 1 / rows,
        i / columns,
        j / rows,
      );
    }
  }
  const material = surface("Alborz");
  material.unlit = true;
  const map = new Texture("./art/alborz.webp", scene, false, false);
  map.wrapV = Texture.CLAMP_ADDRESSMODE;
  map.level = skyIntensity;
  material.albedoTexture = map;
  const sky = dome.mesh(material, false, false);
  sky.applyFog = false;
  sky.infiniteDistance = true;
  return sky;
}

// A triangle spanning two DEM cells would cut across a crest or fill a dip.
// Split its edges at each grid line before lifting the vertices. All input
// triangles are smaller than a cell, so each axis needs at most one cut.
function drape(shape: Shape) {
  const { pos, normal, indices, uv, colors } = shape;
  function cut(axis: number, origin: number, spacing: number) {
    function edge(a: number, b: number, line: number) {
      const start = pos[3 * a + axis];
      const t = (line - start) / (pos[3 * b + axis] - start);
      if (t <= 1e-8) return a;
      if (t >= 1 - 1e-8) return b;
      const n = pos.length / 3;
      function interpolate(values: number[], size: number) {
        for (let i = 0; i < size; i++)
          values.push(
            (1 - t) * values[a * size + i] + t * values[b * size + i],
          );
      }
      interpolate(pos, 3);
      interpolate(normal, 3);
      interpolate(uv, 2);
      interpolate(colors, 4);
      return n;
    }
    const end = indices.length;
    for (let k = 0; k < end; k += 3) {
      let a = indices[k],
        b = indices[k + 1],
        c = indices[k + 2];
      const u = pos[3 * a + axis],
        v = pos[3 * b + axis],
        w = pos[3 * c + axis];
      const min = Math.min(u, v, w),
        max = Math.max(u, v, w);
      const line =
        origin + (1 + Math.floor((min - origin) / spacing)) * spacing;
      // A tile edge can coincide with a source line to floating point precision.
      if (line <= min + 1e-8 || line >= max - 1e-8) continue;
      // Rotate in winding order so vertex A lies alone on one side.
      const below = u < line;
      if (below === v < line) [a, b, c] = [c, a, b];
      else if (below === w < line) [a, b, c] = [b, c, a];
      const p = edge(a, b, line),
        q = edge(a, c, line);
      indices[k] = a;
      indices[k + 1] = p;
      indices[k + 2] = q;
      if (p !== b) indices.push(p, b, c);
      if (q !== c) indices.push(p, c, q);
    }
  }
  cut(0, grid.x, grid.dx);
  cut(2, grid.z, grid.dz);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i],
      z = pos[i + 2];
    pos[i + 1] += terrain.height(x, z);
    if (!normal[i + 1]) continue; // Vertical curb faces stay vertical.
    const dx = terrain.grade(x, z, 1, 0),
      dz = terrain.grade(x, z, 0, 1);
    const ny = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    normal[i] = -dx * ny;
    normal[i + 1] = ny;
    normal[i + 2] = -dz * ny;
  }
  return shape;
}

// Build the pavement on the elevation grid directly. Subdivide each span
// evenly to at most 2.5 m, keeping identical coordinates on adjacent edges.
function samples(start: number, origin: number, spacing: number) {
  const points = [start];
  const end = start + 200;
  function span(to: number) {
    const from = points.at(-1)!;
    const n = Math.ceil((to - from) / 2.5);
    for (let i = 1; i < n; i++) points.push(from + ((to - from) * i) / n);
    points.push(to);
  }
  for (let i = Math.floor((start - origin) / spacing) + 1; ; i++) {
    const line = origin + i * spacing;
    if (line >= end - 1e-8) break;
    if (line > start + 1e-8) span(line);
  }
  span(end);
  return points;
}

function pavementTile(left: number, top: number) {
  const xs = samples(left, grid.x, grid.dx);
  const zs = samples(top, grid.z, grid.dz).reverse();
  const shape = new Shape();
  const { pos, normal, uv, colors, indices } = shape;
  const repeat = 1100 / 4600;
  for (let j = 0; j < zs.length; j++) {
    const z = zs[j];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i],
        y = terrain.height(x, z);
      const dx = terrain.grade(x, z, 1, 0),
        dz = terrain.grade(x, z, 0, 1);
      const ny = 1 / Math.sqrt(1 + dx * dx + dz * dz);
      pos.push(x, y - 0.04, z);
      normal.push(-dx * ny, ny, -dz * ny);
      uv.push(x * repeat, z * repeat);

      // Leave the original district paved. Outside it, blend into park
      // greens and muted olive slopes as the foothills gain elevation.
      const outside = Math.max(-1710 - x, x - 900, -990 - z, z - 1550);
      const vegetation = outside <= 0 ? 0 : Math.min(1, outside / 20);
      if (vegetation && inPark(x, z)) {
        colors.push(
          1 - 0.66 * vegetation,
          1 - 0.2 * vegetation,
          1 - 0.78 * vegetation,
          1,
        );
      } else {
        const hill =
          vegetation * Math.max(0, Math.min(1, (y + grid.datum - 1750) / 120));
        colors.push(
          1 - 0.51 * hill,
          1 - (0.67 - 0.41 * ny) * hill,
          1 - 0.72 * hill,
          1,
        );
      }

      if (i && j) {
        const n = pos.length / 3 - 1;
        const a = n - xs.length - 1;
        // The lower diagonal keeps a twisted patch below the road surface.
        const diagonal = pos[3 * a + 1] + pos[3 * n + 1];
        const other = pos[3 * (a + 1) + 1] + pos[3 * (n - 1) + 1];
        if (diagonal <= other) indices.push(a, a + 1, n, a, n, n - 1);
        else indices.push(a, a + 1, n - 1, a + 1, n, n - 1);
      }
    }
  }
  return shape;
}

// Indexed rows keep the long street segments close to the same curved
// surface as the pavement. Shared world UVs also line up at intersections.
const laneShade = Array.from({ length: 10 }, (_, i) => {
  const wear = Math.abs(i / 10 - 0.5);
  return 0.97 - 0.21 * Math.exp(-62 * (wear - 0.22) ** 2);
});
function patch(
  shape: Shape,
  x: number,
  z: number,
  s: number,
  c: number,
  width: number,
  length: number,
  lanes: number,
) {
  const columns = lanes * 10;
  const rows = Math.ceil(length / 2);
  for (let j = 0; j <= rows; j++) {
    const along = length * (1 - j / rows);
    for (let i = 0; i <= columns; i++) {
      const across = width * (i / columns - 0.5);
      const u = x + s * along + c * across,
        v = z + c * along - s * across;
      const n = shape.pos.length / 3;
      shape.pos.push(u, 0, v);
      shape.normal.push(0, 1, 0);
      shape.uv.push(u / 6, v / 6);
      const shade = i === 0 || i === columns ? 0.47 : laneShade[i % 10];
      shape.colors.push(shade, shade, shade, 1);
      if (i && j) {
        const a = n - columns - 2;
        shape.indices.push(a, a + 1, n, a, n, n - 1);
      }
    }
  }
}

export function streets() {
  capture.push(skyDome());
  const pavement = surface("pavement", "#ffffff", paving());
  const roadMat = mapped("asphalt_02"),
    trim = surface("road markings");
  const tiles = new Map<string, { roads: Road[]; radius: number }>();
  const key = (i: number, j: number) => i + "/" + j;
  for (const r of roads) {
    const [x, z, u, v] = r;
    const i = Math.floor((x + u) / 400),
      j = Math.floor((z + v) / 400);
    const k = key(i, j);
    const tile = tiles.get(k) ?? { roads: [], radius: 142 };
    const cx = i * 200 + 100,
      cz = j * 200 + 100;
    // Long segments can extend past the tile that owns their midpoint.
    tile.radius = Math.max(
      tile.radius,
      dist(cx, cz, x, z) + 8,
      dist(cx, cz, u, v) + 8,
    );
    tile.roads.push(r);
    tiles.set(k, tile);
  }

  function makeTile(i: number, j: number) {
    const x = i * 200 + 100,
      z = j * 200 + 100;
    const road = new Shape(),
      mark = new Shape();
    for (const [x, z, u, v, w, name] of tiles.get(key(i, j))?.roads ?? []) {
      const l = dist(x, z, u, v),
        s = (u - x) / l,
        c = (v - z) / l;

      function pt(i: number, j: number, y: number): Point {
        const a = x + s * i + c * j,
          b = z + c * i - s * j;
        return [a, y, b];
      }
      function stripe(
        start: number,
        end: number,
        j: number,
        width: number,
        hex: string,
        y = 0.012,
      ) {
        for (let a = start; a < end; a += 2) {
          const b = Math.min(a + 2, end);
          mark.quad(
            pt(b, j - width / 2, y),
            pt(b, j + width / 2, y),
            pt(a, j + width / 2, y),
            pt(a, j - width / 2, y),
            hex,
          );
        }
      }
      const pad = asphaltOverhang * w;
      patch(
        road,
        x - s * pad,
        z - c * pad,
        s,
        c,
        w,
        l + 2 * pad,
        w === 12 ? 3 : 2,
      );
      if (w !== 12) continue;
      for (const j of [-2, 2])
        for (let i = 0; i < l - 2; i += 8)
          stripe(i, Math.min(l, i + 3.1), j, 0.12, "#e8e4d7");
      if (name !== "Shariati Street") continue;
      const junctions = roadsNear((x + u) / 2, (z + v) / 2, l / 2 + 20).filter(
        (r) => r[5] !== name,
      );
      stripe(0, l, 5.48, 0.14, "#efb63b", 0.018);
      stripe(0, l, -5.62, 0.12, "#e8e4d7");
      for (let i = 0; i < l; i += 1.3) {
        const [a, , b] = pt(i, -6.12, 0);
        if (junctions.some((r) => near(a, b, r) < r[4] * 0.5 + 2)) continue;
        const tint = Math.round(i / 1.3) % 2 ? "#d9d4c0" : "#137469";
        stripe(i, i + 1.301, -6.12, 0.29, tint, 0.14);
        for (const side of [-1, 1]) {
          const j = -6.12 + side * 0.145;
          mark.quad(
            pt(i + 0.65 + side * 0.65, j, -0.04),
            pt(i + 0.65 - side * 0.65, j, -0.04),
            pt(i + 0.65 - side * 0.65, j, 0.14),
            pt(i + 0.65 + side * 0.65, j, 0.14),
            tint,
          );
        }
      }
    }
    if (i === -1 && j === 2) {
      for (let stripe = 0; stripe < 12; stripe++) {
        const x = -34.5 + stripe * 1.8;
        mark.flat(x, 0.024, 466, 1, 3.4, "#ede8d5");
      }
    }
    const base = pavementTile(i * 200, j * 200).mesh(pavement, false);
    capture.push(base);
    const meshes = [base];
    if (road.indices.length) meshes.push(drape(road).mesh(roadMat, false));
    if (mark.indices.length) meshes.push(drape(mark).mesh(trim, false));
    return { x, z, meshes };
  }

  // Install all nearby ground and streets immediately, including after
  // recovery. Prefetch the outer fog band one tile per frame, nearest first.
  const visible = new Map<string, ReturnType<typeof makeTile>>();
  const pending: { i: number; j: number; range: number }[] = [];
  let prevX = Infinity,
    prevZ = Infinity;
  return (x: number, z: number) => {
    if (dist(x, z, prevX, prevZ) >= 20) {
      prevX = x;
      prevZ = z;
      pending.length = 0;
      for (const [k, tile] of visible) {
        if (dist(tile.x, tile.z, x, z) < 820) continue;
        capture.splice(capture.indexOf(tile.meshes[0]), 1);
        for (const mesh of tile.meshes) mesh.dispose();
        visible.delete(k);
      }
      const cx = Math.floor(x / 200),
        cz = Math.floor(z / 200);
      for (let i = cx - 4; i <= cx + 4; i++)
        for (let j = cz - 4; j <= cz + 4; j++) {
          const k = key(i, j);
          const d = dist(i * 200 + 100, j * 200 + 100, x, z);
          if (visible.has(k) || d > 700) continue;
          const range = d - (tiles.get(k)?.radius ?? 142);
          if (range <= 420) visible.set(k, makeTile(i, j));
          else pending.push({ i, j, range });
        }
      pending.sort((a, b) => b.range - a.range);
    }
    const next = pending.pop();
    if (next) visible.set(key(next.i, next.j), makeTile(next.i, next.j));
  };
}
