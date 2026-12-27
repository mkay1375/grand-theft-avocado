import { assetUrl } from "./assets";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { roads, dist, asphaltOverhang, near, terrain, type Road } from "./city";
import { Shape, type Point } from "./geometry";
import { grid } from "./terrain";
import { graphics, quality } from "./graphics";
import { inPark, roadsNear, streaming } from "./world";
import { capture, mapped, scene, surface } from "./render";
import { paving } from "./art";
import { azimuth, elevation, skyIntensity } from "./panorama";
import { Sky } from "./sky";
import { beamTarget } from "./beams";
import { cutGround, replaced, spans, spansNear, trench } from "./structures";
import type { Span } from "./structureTypes";
import { structureMeshes } from "./structureMeshes";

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
  const map = new Texture(assetUrl("art/alborz.webp"), scene, false, false);
  map.wrapV = Texture.CLAMP_ADDRESSMODE;
  map.level = skyIntensity;
  material.albedoTexture = map;
  new Sky(material);
  const sky = dome.mesh(material, false, false);
  sky.applyFog = false;
  sky.infiniteDistance = true;
  return sky;
}

function interpolateVertex(shape: Shape, a: number, b: number, t: number) {
  const { pos, normal, uv, colors } = shape;
  const n = pos.length / 3;
  function interpolate(values: number[], size: number) {
    for (let i = 0; i < size; i++)
      values.push((1 - t) * values[a * size + i] + t * values[b * size + i]);
  }
  interpolate(pos, 3);
  interpolate(normal, 3);
  interpolate(uv, 2);
  interpolate(colors, 4);
  return n;
}

// A triangle spanning two DEM cells would cut across a crest or fill a dip.
// Split its edges at each grid line before lifting the vertices. All input
// triangles are smaller than a cell, so each axis needs at most one cut.
function* drape(shape: Shape) {
  const { pos, normal, indices } = shape;
  function* cut(axis: number, origin: number, spacing: number) {
    function edge(a: number, b: number, line: number) {
      const start = pos[3 * a + axis];
      const t = (line - start) / (pos[3 * b + axis] - start);
      if (t <= 1e-8) return a;
      if (t >= 1 - 1e-8) return b;
      return interpolateVertex(shape, a, b, t);
    }
    const end = indices.length;
    for (let k = 0; k < end; k += 3) {
      if (k % (3 * 2048) === 0) yield;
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
  yield* cut(0, grid.x, grid.dx);
  yield* cut(2, grid.z, grid.dz);
  const gradient = { dx: 0, dz: 0 };
  for (let i = 0; i < pos.length; i += 3) {
    if (i % (3 * 1024) === 0) yield;
    const x = pos[i],
      z = pos[i + 2];
    pos[i + 1] += terrain.height(x, z, gradient);
    if (!normal[i + 1]) continue; // Vertical curb faces stay vertical.
    const { dx, dz } = gradient;
    const ny = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    normal[i] = -dx * ny;
    normal[i + 1] = ny;
    normal[i + 2] = -dz * ny;
  }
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

function* pavementTile(left: number, top: number) {
  const xs = samples(left, grid.x, grid.dx);
  const zs = samples(top, grid.z, grid.dz).reverse();
  const shape = new Shape();
  const { pos, normal, uv, colors, indices } = shape;
  const repeat = 1100 / 4600;
  const gradient = { dx: 0, dz: 0 };
  for (let j = 0; j < zs.length; j++) {
    if (j % 4 === 0) yield;
    const z = zs[j];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i],
        y = terrain.height(x, z, gradient);
      const { dx, dz } = gradient;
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

// Sample the two wheel tracks, centre and boundary of each lane. With
// lanes up to 5 m wide, even a diagonal between rows stays under 2.4 m.
const laneShade = [0.97, 0.78, 0.96, 0.78];
function patch(
  shape: Shape,
  x: number,
  z: number,
  s: number,
  c: number,
  width: number,
  length: number,
  lanes: number,
  neighbours: Road[],
) {
  const columns = lanes * laneShade.length;
  const rows = Math.ceil(length / 2);
  // Project each crossing once. Only nearby rows can touch its padded
  // ends, even on a diagonal. Keep the precise test along the boundary.
  const crossings = neighbours.map((road) => {
    const [a, b, u, v, w] = road;
    // The furthest paved corner is hypot(0.5, asphaltOverhang) widths
    // from the centreline. Include one triangle beyond that corner.
    const margin = 0.61 * w + 2.4;
    const from = (a - x) * s + (b - z) * c;
    const to = (u - x) * s + (v - z) * c;
    return {
      road,
      margin,
      start: Math.min(from, to) - margin,
      end: Math.max(from, to) + margin,
    };
  });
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
      // Padded road ends and crossings overlap. Match both the world UVs
      // and the tint across the entire overlapping triangle, so the depth
      // test cannot alternate between a dark verge and a pale lane.
      let shade = laneShade[i % laneShade.length];
      for (const other of crossings) {
        if (along < other.start || along > other.end) continue;
        if (near(u, v, other.road) < other.margin) {
          shade = 0.9;
          break;
        }
      }
      shape.colors.push(shade, shade, shade, 1);
      if (i && j) {
        const a = n - columns - 2;
        shape.indices.push(a, a + 1, n, a, n, n - 1);
      }
    }
  }
}

// Cut all three ground layers at the trench lips. Interpolate the already
// draped triangles, including UVs and normals, so no asphalt or curb bridges
// a descending approach. Only tiles touching an open cut need this pass.
function* excavate(shape: Shape) {
  const { pos, indices } = shape;
  const inside = new Uint8Array(pos.length / 3);
  for (let i = 0; i < inside.length; i++) {
    if (!(i % 512)) yield;
    inside[i] = Number(cutGround(pos[3 * i], pos[3 * i + 2]));
  }
  if (!inside.includes(1)) return;
  function edge(a: number, b: number) {
    // a is in the opening, b is on solid ground.
    let low = 0,
      high = 1;
    const x = pos[3 * a],
      z = pos[3 * a + 2],
      dx = pos[3 * b] - x,
      dz = pos[3 * b + 2] - z;
    for (let i = 0; i < 9; i++) {
      const t = (low + high) * 0.5;
      if (cutGround(x + dx * t, z + dz * t)) low = t;
      else high = t;
    }
    return interpolateVertex(shape, a, b, low);
  }
  const end = indices.length;
  let write = 0;
  for (let k = 0; k < end; k += 3) {
    if (!(k % 3072)) yield;
    let a = indices[k],
      b = indices[k + 1],
      c = indices[k + 2];
    const count = inside[a] + inside[b] + inside[c];
    if (count === 3) continue;
    if (!count) {
      indices[write++] = a;
      indices[write++] = b;
      indices[write++] = c;
      continue;
    }
    // Rotate the single vertex on its side of the boundary to the front.
    if (inside[a] === inside[c]) [a, b, c] = [b, c, a];
    else if (inside[a] === inside[b]) [a, b, c] = [c, a, b];
    if (inside[a]) {
      const p = edge(a, b),
        q = edge(a, c);
      indices[write++] = p;
      indices[write++] = b;
      indices[write++] = c;
      indices.push(p, c, q);
    } else {
      indices[write++] = a;
      indices[write++] = edge(b, a);
      indices[write++] = edge(c, a);
    }
  }
  indices.copyWithin(write, end);
  indices.length -= end - write;
}

export function streets() {
  capture.push(skyDome());
  const pavement = surface("pavement", "#ffffff", paving());
  const roadMat = mapped("asphalt_02"),
    trim = surface("road markings");
  for (const mat of [pavement, roadMat, trim]) beamTarget(mat);
  const reflect = new WeakSet<Mesh>();
  const buildStructures = structureMeshes(roadMat, trim, reflect);
  type Tile = { roads: Road[]; structures: Span[]; radius: number };
  const tiles = new Map<string, Tile>();
  const key = (i: number, j: number) => i + "/" + j;
  function owner(x: number, z: number, u: number, v: number): Tile {
    const i = Math.floor((x + u) / 400),
      j = Math.floor((z + v) / 400);
    const k = key(i, j);
    const tile = tiles.get(k) ?? { roads: [], structures: [], radius: 142 };
    const cx = i * 200 + 100,
      cz = j * 200 + 100;
    // Long segments can extend past the tile that owns their midpoint.
    tile.radius = Math.max(
      tile.radius,
      dist(cx, cz, x, z) + 8,
      dist(cx, cz, u, v) + 8,
    );
    tiles.set(k, tile);
    return tile;
  }
  for (const r of roads)
    if (!replaced(r)) owner(r[0], r[1], r[2], r[3]).roads.push(r);
  for (const s of spans) owner(s.x, s.z, s.u, s.v).structures.push(s);

  // The generator stores unfinished CPU work between frames. Keep uploads
  // hidden until the entire tile, including its road markings, is ready.
  function* makeTile(i: number, j: number, meshes: Mesh[]) {
    const road = new Shape(),
      mark = new Shape();
    const tile = tiles.get(key(i, j));
    const local = tile?.roads ?? [];
    const extra = (streaming.cell(i, j) ?? []).concat(
      streaming.alleys(i, j) ?? [],
    );
    for (const segment of extra?.length
      ? local.concat(extra.filter((r) => !replaced(r)))
      : local) {
      const [x, z, u, v, w, name] = segment;
      yield;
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
      const neighbours = roadsNear((x + u) / 2, (z + v) / 2, l / 2 + 20).filter(
        (r) => r !== segment && !replaced(r),
      );
      patch(
        road,
        x - s * pad,
        z - c * pad,
        s,
        c,
        w,
        l + 2 * pad,
        w === 12 ? 3 : w < 7 ? 1 : 2,
        neighbours,
      );
      if (w < 10) continue;
      const lines = w === 12 ? [-2, 2] : [0];
      for (const j of lines)
        for (let i = 0; i < l - 2; i += 8)
          stripe(i, Math.min(l, i + 3.1), j, 0.12, "#e8e4d7");
      if (l < 6) continue;
      yield;
      const junctions = neighbours.filter((r) => !name || r[5] !== name);
      if (name === "Shariati Street") {
        stripe(0, l, 5.48, 0.14, "#efb63b", 0.018);
        stripe(0, l, -5.62, 0.12, "#e8e4d7");
      }
      // A low painted curb and narrow drainage channel along both verges.
      // Keep gaps where a side street cuts through the pavement. Join the
      // existing markings mesh, so each tile still has one draw for trim.
      const count = Math.ceil(l / 1.8);
      const paint = /expressway|highway|بزرگراه/i.test(name)
        ? "#3d4040"
        : "#187066";
      for (const side of [-1, 1]) {
        const verge = side * (w / 2 + 0.13);
        for (let n = 0; n < count; n++) {
          const start = (n * l) / count,
            end = ((n + 1) * l) / count;
          const [a, , b] = pt((start + end) / 2, verge, 0);
          if (junctions.some((r) => near(a, b, r) < r[4] * 0.5 + 1.6)) continue;
          const tint = n % 2 ? "#d9d4c0" : paint;
          stripe(start, end, verge, 0.27, tint, 0.13);
          const edge = verge - side * 0.135;
          const p = side > 0 ? start : end,
            q = side > 0 ? end : start;
          mark.quad(
            pt(p, edge, -0.04),
            pt(q, edge, -0.04),
            pt(q, edge, 0.13),
            pt(p, edge, 0.13),
            tint,
          );
          // Skip one section periodically to leave a paved crossing.
          if ((n + 3) % 8 !== 0)
            stripe(start, end, verge + side * 0.34, 0.4, "#454440", 0.018);
        }
      }
    }
    if (i === -1 && j === 2) {
      for (let stripe = 0; stripe < 12; stripe++) {
        const x = -34.5 + stripe * 1.8;
        mark.flat(x, 0.024, 466, 1, 3.4, "#ede8d5");
      }
    }
    const ground = yield* pavementTile(i * 200, j * 200);
    // Road patches can extend 150 m beyond their midpoint tile.
    const cut = spansNear(i * 200 + 100, j * 200 + 100, 270).some(trench);
    for (const [shape, mat] of [
      [ground, pavement],
      [road, roadMat],
      [mark, trim],
    ] as const) {
      if (!shape.indices.length) continue;
      if (shape !== ground) yield* drape(shape);
      if (cut) {
        yield* excavate(shape);
        if (!shape.indices.length) continue;
      }
      yield;
      const mesh = shape.mesh(mat, false);
      mesh.isVisible = false;
      meshes.push(mesh);
    }
    if (tile?.structures.length)
      yield* buildStructures(tile.structures, meshes);
  }

  const visible = new Map<string, { x: number; z: number; meshes: Mesh[] }>();
  function start(i: number, j: number) {
    const meshes: Mesh[] = [];
    return {
      k: key(i, j),
      x: i * 200 + 100,
      z: j * 200 + 100,
      meshes,
      work: makeTile(i, j, meshes),
    };
  }
  // Low needs 260 m plus a half-tile diagonal (142 m), up to 150 m
  // from a segment midpoint to its end and 8 m of verge. Auto keeps
  // the wider cache so it can raise detail without rebuilding a ring.
  const preload = quality === "low" ? 560 : 700;
  function show(mesh: Mesh) {
    if (graphics.drawDistance > 200) return true;
    // Long roads and decks often extend beyond their owner cell.
    // Keep 100 m beyond Low's scenery through the fade into horizon haze.
    const { minimum, maximum } = mesh.getBoundingInfo().boundingBox;
    const dx = Math.max(0, minimum.x - prevX, prevX - maximum.x);
    const dz = Math.max(0, minimum.z - prevZ, prevZ - maximum.z);
    return dx * dx + dz * dz <= 300 * 300;
  }
  function advance(tile: ReturnType<typeof start>, deadline = Infinity) {
    do {
      if (tile.work.next().done) {
        const { k, x, z, meshes } = tile;
        for (const mesh of meshes) {
          mesh.freezeWorldMatrix();
          mesh.isVisible = show(mesh);
        }
        visible.set(k, { x, z, meshes });
        return true;
      }
    } while (deadline === Infinity || performance.now() < deadline);
    return false;
  }

  // Keep the active job across queue updates. Installing it immediately on
  // approach or recovery avoids both a hole and a second copy of its meshes.
  const pending: { i: number; j: number; range: number }[] = [];
  let active: ReturnType<typeof start> | undefined;
  let revision = -1,
    distance = 0;
  let prevX = Infinity,
    prevZ = Infinity;
  return (x: number, z: number) => {
    if (
      revision !== streaming.revision ||
      distance !== graphics.drawDistance ||
      dist(x, z, prevX, prevZ) >= 20
    ) {
      distance = graphics.drawDistance;
      revision = streaming.revision;
      prevX = x;
      prevZ = z;
      pending.length = 0;
      if (active && dist(active.x, active.z, x, z) > preload) {
        for (const mesh of active.meshes) mesh.dispose();
        active = undefined;
      }
      const cx = Math.floor(x / 200),
        cz = Math.floor(z / 200);
      for (let i = cx - 4; i <= cx + 4; i++)
        for (let j = cz - 4; j <= cz + 4; j++) {
          const k = key(i, j);
          const d = dist(i * 200 + 100, j * 200 + 100, x, z);
          if (visible.has(k) || d > preload) continue;
          const cx = i * 200 + 100,
            cz = j * 200 + 100;
          // Wait for elevations at both ends of long crossing links.
          if (!streaming.ready(cx, cz, 270)) continue;
          let radius = tiles.get(k)?.radius ?? 142;
          for (const [a, b, u, v] of (streaming.cell(i, j) ?? []).concat(
            streaming.alleys(i, j) ?? [],
          ))
            radius = Math.max(
              radius,
              dist(a, b, cx, cz) + 8,
              dist(u, v, cx, cz) + 8,
            );
          const range = d - radius;
          const current = active?.k === k ? active : undefined;
          // Allow for the 20 m scheduler stride and a chase camera behind
          // the player. Prefetch the remaining tiles over subsequent frames.
          if (range <= (distance === 200 ? 260 : 420)) {
            advance(current ?? start(i, j));
            if (current) active = undefined;
          } else if (!current) pending.push({ i, j, range });
        }
      pending.sort((a, b) => b.range - a.range);

      // The reflection probe shares its list with the sky and buildings.
      // Capture nearby decks and tunnel shells as well as the ground so
      // a windshield inside a bore never reflects open sky.
      for (const [k, tile] of visible) {
        const d = dist(tile.x, tile.z, x, z);
        for (const mesh of tile.meshes) {
          mesh.isVisible = show(mesh);
          const ground = mesh === tile.meshes[0];
          if (!ground && !reflect.has(mesh)) continue;
          const index = capture.indexOf(mesh);
          if (d <= (ground ? 360 : 130) + 142) {
            if (index < 0) capture.push(mesh);
          } else if (index >= 0) capture.splice(index, 1);
        }
        if (d < preload + 120) continue;
        for (const mesh of tile.meshes) mesh.dispose();
        visible.delete(k);
      }
    }
    if (!active && pending.length) {
      const next = pending.pop()!;
      active = start(next.i, next.j);
    }
    if (active && advance(active, performance.now() + 1.5)) active = undefined;
  };
}
