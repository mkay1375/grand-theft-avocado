// A byte-for-byte crop of N35E051. HGT rows run north to south.
// Invert the local projection in tools/roads.mjs at 51.434 E, 35.805 N.
// Include the full 1,100 m rendering margin around the playable area.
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

export function heightField(bytes: ArrayBuffer) {
  const { width, height: rows } = grid;
  if (bytes.byteLength !== width * rows * 2)
    throw Error("Invalid terrain grid");
  const data = new DataView(bytes);
  const samples = Int16Array.from(
    { length: width * rows },
    (_, i) => data.getInt16(2 * i) - grid.datum,
  );

  // Bilinear interpolation preserves the original height at every grid
  // point and the original rise between each pair of adjacent samples.
  function height(x: number, z: number) {
    const u = Math.max(0, Math.min(width - 1, (x - grid.x) / dx));
    const v = Math.max(0, Math.min(rows - 1, (z - grid.z) / dz));
    const i = Math.min(width - 2, Math.floor(u)),
      j = Math.min(rows - 2, Math.floor(v));
    const k = j * width + i,
      a = u - i,
      b = v - j;
    const north = samples[k] * (1 - a) + samples[k + 1] * a;
    const south = samples[k + width] * (1 - a) + samples[k + width + 1] * a;
    return north * (1 - b) + south * b;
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
  return { height, grade, incline };
}
