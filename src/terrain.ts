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

  // Bilinear interpolation preserves the original height at every grid
  // point and the original rise between each pair of adjacent samples.
  function interpolate(tile: typeof core, u: number, v: number) {
    const { width, height: rows, samples } = tile;
    const i = Math.min(width - 2, Math.floor(u)),
      j = Math.min(rows - 2, Math.floor(v));
    const k = j * width + i,
      a = u - i,
      b = v - j;
    const north = samples[k] * (1 - a) + samples[k + 1] * a;
    const south = samples[k + width] * (1 - a) + samples[k + width + 1] * a;
    return north * (1 - b) + south * b;
  }
  function height(x: number, z: number) {
    const gx = (x - grid.x) / dx,
      gz = (z - grid.z) / dz;
    if (gx >= 0 && gz >= 0 && gx <= core.width - 1 && gz <= core.height - 1)
      return interpolate(core, gx, gz);
    // Beyond all loaded data retain the original finite edge clamp.
    const tile = tiles.size ? tileAt(x, z, gx, gz) : core;
    const u = Math.max(0, Math.min(tile.width - 1, gx - tile.left));
    const v = Math.max(0, Math.min(tile.height - 1, gz - tile.top));
    return interpolate(tile, u, v);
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
