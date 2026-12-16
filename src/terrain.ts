// A byte-for-byte crop of N35E051. HGT rows run north to south.
// Invert the local projection in tools/roads.mjs at 51.434 E, 35.805 N.
// This startup crop stays resident even when distant tiles are evicted.
const col = 1320,
  row = 550;
const dx = 90200 / 3600,
  dz = 111000 / 3600;
export const grid = {
  col,
  row,
  width: 540,
  height: 310,
  dx,
  dz,
  x: (col - 0.434 * 3600) * dx,
  z: (row - 0.195 * 3600) * dz,
  datum: 1600,
};

export const heightTileSize = 2000;

// Inclusive source limits. Round outwards, then keep two extra HGT
// samples for interpolation and centred grades at seams and corners.
export function heightCrop(i: number, j: number) {
  const left = col + Math.floor((i * heightTileSize - grid.x) / dx) - 2;
  const top = row + Math.floor((j * heightTileSize - grid.z) / dz) - 2;
  const right = col + Math.ceil(((i + 1) * heightTileSize - grid.x) / dx) + 2;
  const bottom = row + Math.ceil(((j + 1) * heightTileSize - grid.z) / dz) + 2;
  if (
    !Number.isInteger(i) ||
    !Number.isInteger(j) ||
    left < 0 ||
    top < 0 ||
    right > 3600 ||
    bottom > 3600
  )
    throw Error("Height tile outside N35E051");
  return {
    col: left,
    row: top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

function decode(bytes: ArrayBuffer, crop: ReturnType<typeof heightCrop>) {
  const { width, height } = crop;
  if (bytes.byteLength !== width * height * 2)
    throw Error("Invalid terrain grid");
  const data = new DataView(bytes);
  const samples = new Int16Array(width * height);
  for (let k = 0; k < samples.length; k++) {
    const value = data.getInt16(k * 2);
    if (value === -32768) throw Error("Missing Skadi elevation");
    samples[k] = value - grid.datum;
  }
  // Offsets in native samples from the startup grid, with no resampling.
  return { width, height, samples, left: crop.col - col, top: crop.row - row };
}

export function heightField(bytes: ArrayBuffer) {
  const core = decode(bytes, grid);
  const tiles = new Map<number, Map<number, typeof core>>();

  // Road tessellation samples the same tile thousands of times in succession.
  let last: { i: number; j: number; tile: typeof core } | undefined;

  function install(i: number, j: number, bytes: ArrayBuffer) {
    const tile = decode(bytes, heightCrop(i, j));
    let column = tiles.get(i);
    if (!column) tiles.set(i, (column = new Map()));
    column.set(j, tile);
    last = undefined;
  }

  function remove(i: number, j: number) {
    const column = tiles.get(i);
    column?.delete(j);
    last = undefined;
    if (!column?.size) tiles.delete(i);
  }

  function padded(i: number, j: number, u: number, v: number) {
    const tile = tiles.get(i)?.get(j);
    if (
      tile &&
      u >= tile.left &&
      v >= tile.top &&
      u <= tile.left + tile.width - 1 &&
      v <= tile.top + tile.height - 1
    )
      return tile;
  }

  function tileAt(x: number, z: number, u: number, v: number) {
    const i = Math.floor(x / heightTileSize),
      j = Math.floor(z / heightTileSize);
    if (last && last.i === i && last.j === j) return last.tile;
    const tile = tiles.get(i)?.get(j);
    if (tile) {
      last = { i, j, tile };
      return tile;
    }
    // The owner can still be downloading. At most one neighbour per
    // axis and their diagonal can cover this point with padding.
    const a = i + (x < (i + 0.5) * heightTileSize ? -1 : 1);
    const b = j + (z < (j + 0.5) * heightTileSize ? -1 : 1);
    return (
      padded(a, j, u, v) ?? padded(i, b, u, v) ?? padded(a, b, u, v) ?? core
    );
  }

  // Scratch derivatives for the street builder. Avoid four extra height
  // queries and any object allocation per pavement vertex.
  const partial = { tangent: 0, bendWeight: 0 };

  // t is the signed distance in cells from the closest sample. The two
  // straight grades meet at b. Replace just their join with a parabola
  // tangent to both, widening from 6 to 12 m as the grade change grows.
  function join(a: number, b: number, c: number, t: number, spacing: number) {
    const bend = a + c - 2 * b;
    const mean = (c - a) * 0.5;
    const distance = Math.abs(t);
    if (distance < 6 / spacing) {
      const knee = 0.09 * spacing;
      const strength = (bend * bend) / (bend * bend + knee * knee);
      const radius = (3 + 3 * strength) / spacing;
      if (distance < radius) {
        const ratio = t / radius;
        const weight = (radius + t * ratio) * 0.25;
        partial.tangent = mean + bend * ratio * 0.5;
        // d(bend * weight)/d(bend) includes the changing arc radius.
        partial.bendWeight =
          weight +
          ((1 - ratio * ratio) * 1.5 * strength * (1 - strength)) / spacing;
        return b + t * mean + bend * weight;
      }
    }
    partial.tangent = t < 0 ? b - a : c - b;
    partial.bendWeight = distance * 0.5;
    return b + t * partial.tangent;
  }

  type Gradient = { dx: number; dz: number };
  function interpolate(
    tile: typeof core,
    u: number,
    v: number,
    gradient?: Gradient,
  ) {
    const { width, height: rows, samples: s } = tile;
    const i = Math.round(u),
      j = Math.round(v);
    const k = j * width + i;
    const north = j === 0 ? k : k - width,
      south = j === rows - 1 ? k : k + width;
    const left = i === 0 ? 0 : 1,
      right = i === width - 1 ? 0 : 1;
    const x = u - i,
      z = v - j;
    const a = join(s[north - left], s[north], s[north + right], x, dx),
      da = partial.tangent;
    const b = join(s[k - left], s[k], s[k + right], x, dx),
      db = partial.tangent;
    const c = join(s[south - left], s[south], s[south + right], x, dx),
      dc = partial.tangent;
    const y = join(a, b, c, z, dz);
    if (gradient) {
      gradient.dx =
        (db + z * (dc - da) * 0.5 + partial.bendWeight * (da + dc - 2 * db)) /
        dx;
      gradient.dz = partial.tangent / dz;
    }
    return y;
  }
  function height(x: number, z: number, gradient?: Gradient) {
    const gx = (x - grid.x) / dx,
      gz = (z - grid.z) / dz;
    // At the outermost resident samples use the streamed padding for the
    // third point of the curve. Both crops share the same source grid.
    if (
      gx >= 0.5 &&
      gz >= 0.5 &&
      gx < core.width - 1.5 &&
      gz < core.height - 1.5
    )
      return interpolate(core, gx, gz, gradient);
    // Beyond all loaded data retain the original finite edge clamp.
    const tile = tiles.size ? tileAt(x, z, gx, gz) : core;
    const u = Math.max(0, Math.min(tile.width - 1, gx - tile.left));
    const v = Math.max(0, Math.min(tile.height - 1, gz - tile.top));
    return interpolate(tile, u, v, gradient);
  }
  // Rise per horizontal metre along a unit direction in the X/Z plane.
  function grade(x: number, z: number, dx: number, dz: number) {
    return (height(x + dx, z + dz) - height(x - dx, z - dz)) / 2;
  }
  // Actors face local -Z. Babylon applies roll, pitch, then yaw.
  function incline(x: number, z: number, yaw: number) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const forward = grade(x, z, -s, -c);
    const right = grade(x, z, c, -s);
    const pitch = Math.atan(forward);
    const roll = Math.atan(right * Math.cos(pitch));
    return { forward, right, pitch, roll };
  }
  return { height, grade, incline, install, remove };
}
