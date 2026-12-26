import type { FootprintGrid } from "./footprintData";
import type { North, Park, Road } from "./region";
export const span = 2000;
// The packer limits each mapped outline to a 359 m diagonal.
export const maxLotRadius = 180;
export const cellIndex = (i: number, j: number) =>
  (i - Math.floor(i / 10) * 10) * 10 + j - Math.floor(j / 10) * 10;
export const page = (v: number) => Math.floor(v / span);
export const address = (i: number, j: number) => i * 1000 + j;
export type Payload = North & { elevation: string };
export type Page = {
  i: number;
  j: number;
  cells: Road[][];
  green: Park[][];
  heights: ArrayBuffer;
  footprints?: FootprintGrid;
};

// Segment ownership is by midpoint, with one copy even across a page seam.
// The offline packer limits length to 300 m. Parks can span multiple pages.
export function prepare(i: number, j: number, data: Payload): Page {
  const cells: Road[][] = Array.from({ length: 100 }, () => []);
  const green: Park[][] = Array.from({ length: 100 }, () => []);
  const col = (x: number) => Math.floor(x / 200) - i * 10,
    row = (z: number) => Math.floor(z / 200) - j * 10;
  for (const r of data.roads) {
    const a = col((r[0] + r[2]) / 2),
      b = row((r[1] + r[3]) / 2);
    cells[a * 10 + b].push(r);
  }
  for (const ring of data.parks) {
    let left = 9,
      right = 0,
      top = 9,
      bottom = 0;
    for (const [x, z] of ring) {
      left = Math.min(left, col(x));
      right = Math.max(right, col(x));
      top = Math.min(top, row(z));
      bottom = Math.max(bottom, row(z));
    }
    for (let a = Math.max(left, 0); a <= Math.min(9, right); a++)
      for (let b = Math.max(0, top); b <= Math.min(9, bottom); b++)
        green[a * 10 + b].push(ring);
  }
  const raw = atob(data.elevation);
  const bytes = new Uint8Array(raw.length);
  for (let k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
  return { i, j, cells, green, heights: bytes.buffer };
}
