import type { Thing } from "./city";
import { readFootprints } from "./footprintData";
import type { Point } from "./mapViewport";
import { address, maxLotRadius } from "./pages";

export const buildingMargin = maxLotRadius;
const blockSize = 250;
export type Place = Point & { name: string; group: number };
type Block = Point & { paths: Path2D[]; places: Place[] };

function outline(path: Path2D, lot: Thing) {
  if (lot.footprint) {
    for (const ring of lot.footprint) {
      path.moveTo(...ring[0]);
      for (let i = 1; i < ring.length; i++) path.lineTo(...ring[i]);
      path.closePath();
    }
  } else {
    // Same rotation as the collision box, with Z pointing south.
    const { x, z, w, d, a } = lot;
    const c = Math.cos(a) / 2,
      s = Math.sin(a) / 2;
    path.moveTo(x - w * c - d * s, z + w * s - d * c);
    path.lineTo(x + w * c - d * s, z - w * s - d * c);
    path.lineTo(x + w * c + d * s, z - w * s + d * c);
    path.lineTo(x - w * c + d * s, z + w * s + d * c);
    path.closePath();
  }
}

// Keep only map geometry and names. Batch nearby roofs so close zooms can
// skip whole blocks and pans never have to rebuild individual outlines.
export async function buildingTile(
  i: number,
  j: number,
  signal: AbortSignal,
  retry = false,
) {
  const { lots, lanes } = await readFootprints(i, j, signal, undefined, retry);
  signal.throwIfAborted();
  const blocks = new Map<number, Block>();
  for (const lot of lots) {
    const { x, z, placeName, use } = lot;
    const a = Math.floor(x / blockSize),
      b = Math.floor(z / blockSize);
    const key = address(a, b);
    let block = blocks.get(key);
    if (!block) {
      block = {
        x: (a + 0.5) * blockSize,
        z: (b + 0.5) * blockSize,
        paths: [],
        places: [],
      };
      blocks.set(key, block);
    }
    const group =
      use === "commercial"
        ? 1
        : use === "public" || use === "religious"
          ? 2
          : 0;
    outline((block.paths[group] ??= new Path2D()), lot);
    if (placeName) block.places.push({ x, z, name: placeName, group });
  }
  const alleys = new Map<number, Path2D>();
  for (const [x, z, u, v, width] of lanes) {
    let path = alleys.get(width);
    if (!path) {
      path = new Path2D();
      alleys.set(width, path);
    }
    path.moveTo(x, z);
    path.lineTo(u, v);
  }
  return { blocks, alleys };
}

export function drawBuildings(
  c: CanvasRenderingContext2D,
  tiles: (Awaited<ReturnType<typeof buildingTile>> | undefined)[],
  view: Point,
  width: number,
  height: number,
  scale: number,
  dark: boolean,
) {
  const colors = dark
    ? ["#32434d", "#6c5039", "#435875"]
    : ["#dbd8ce", "#f1cf9d", "#bdcfe5"];
  const places: Place[] = [];
  const pad = blockSize / 2 + buildingMargin;
  c.strokeStyle = dark ? "#192932" : "#9aa9ac";
  c.lineWidth = 1.25 / scale;
  for (const tile of tiles) {
    if (!tile) continue;
    for (const block of tile.blocks.values()) {
      if (
        Math.abs(block.x - view.x) > width / 2 + pad ||
        Math.abs(block.z - view.z) > height / 2 + pad
      )
        continue;
      block.paths.forEach((path, i) => {
        c.fillStyle = colors[i];
        c.fill(path, "evenodd");
        c.stroke(path);
      });
      places.push(...block.places);
    }
  }
  c.strokeStyle = dark ? "#536773" : "#f8faf8";
  for (const tile of tiles) {
    if (!tile) continue;
    for (const [width, path] of tile.alleys) {
      c.lineWidth = width;
      c.stroke(path);
    }
  }
  return places;
}
