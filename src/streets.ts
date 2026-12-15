import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { roads, dist, asphaltOverhang, near, terrain, type Road } from "./city";
import { Shape, type Point } from "./geometry";
import { grid } from "./terrain";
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

// Indexed rows keep the long street segments close to the same curved
// surface as the pavement. Shared world UVs also line up at intersections.
function patch(
  shape: Shape,
  x: number,
  z: number,
  s: number,
  c: number,
  width: number,
  length: number,
  lanes = 0,
) {
  const columns = lanes ? lanes * 10 : Math.ceil(width / 2.5);
  const rows = Math.ceil(length / (lanes ? 2 : 2.5));
  const repeat = lanes ? 1 / 6 : 1100 / 4600;
  for (let j = 0; j <= rows; j++) {
    const along = length * (1 - j / rows);
    for (let i = 0; i <= columns; i++) {
      const across = width * (i / columns - 0.5);
      const u = x + s * along + c * across,
        v = z + c * along - s * across;
      const n = shape.pos.length / 3;
      shape.pos.push(u, lanes ? 0 : -0.04, v);
      shape.normal.push(0, 1, 0);
      shape.uv.push(u * repeat, v * repeat);
      let shade = 1;
      if (lanes) {
        const wear = Math.abs(((i / 10) % 1) - 0.5);
        shade =
          i === 0 || i === columns
            ? 0.47
            : 0.97 - 0.21 * Math.exp(-62 * (wear - 0.22) ** 2);
      }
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
  const tiles = new Map<string, Road[]>();
  const key = (i: number, j: number) => i + "/" + j;
  for (const r of roads) {
    const k = key(
      Math.floor((r[0] + r[2]) / 400),
      Math.floor((r[1] + r[3]) / 400),
    );
    if (!tiles.has(k)) tiles.set(k, []);
    tiles.get(k)!.push(r);
  }
  const junctions = roads.filter(
    (r) => r[5] !== "Shariati Street" && Math.abs(r[0]) < 320,
  );

  function makeTile(i: number, j: number) {
    const x = i * 200 + 100,
      z = j * 200 + 100;
    const ground = new Shape(),
      road = new Shape(),
      mark = new Shape();
    patch(ground, x, z - 100, 0, 1, 200, 200);
    for (const [x, z, u, v, w, name] of tiles.get(key(i, j)) ?? []) {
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
      stripe(0, l, 5.48, 0.14, "#efb63b", 0.018);
      stripe(0, l, -5.62, 0.12, "#e8e4d7");
      for (let i = 0; i < l; i += 1.3) {
        const [a, , b] = pt(i, -6.12, 0);
        if (
          junctions.some(
            (r) =>
              Math.abs(a - r[0]) < 150 &&
              Math.abs(b - r[1]) < 150 &&
              near(a, b, r) < r[4] * 0.5 + 2,
          )
        )
          continue;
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
    const base = drape(ground).mesh(pavement, false);
    capture.push(base);
    const meshes = [base];
    if (road.indices.length) meshes.push(drape(road).mesh(roadMat, false));
    if (mark.indices.length) meshes.push(drape(mark).mesh(trim, false));
    return { x, z, meshes };
  }

  // Only tessellate the blocks within sight. Leave a buffer at the fog
  // boundary so crossing a tile edge doesn't repeatedly rebuild a block.
  const visible = new Map<string, ReturnType<typeof makeTile>>();
  let prevX = Infinity,
    prevZ = Infinity;
  return (x: number, z: number) => {
    if (dist(x, z, prevX, prevZ) < 20) return;
    prevX = x;
    prevZ = z;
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
        if (visible.has(k) || dist(i * 200 + 100, j * 200 + 100, x, z) > 700)
          continue;
        visible.set(k, makeTile(i, j));
      }
  };
}
