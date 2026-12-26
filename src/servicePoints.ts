import type { Road, Thing } from "./city";
import type { ServiceKind } from "./health";
import { mappedFront, shopMix, storefronts } from "./shopMix";

type Point = { x: number; z: number };
export type ServicePoint = Point & {
  kind: ServiceKind;
  lot: Thing;
  nx: number;
  nz: number;
};

// Keep signs tied to the same street-facing shutters as the radar. Evicted
// blocks can release their lots without any cleanup by the renderer.
const shutters = new WeakMap<Thing, Set<number>>();
export function repairBay(lot: Thing, side: number) {
  const front = mappedFront(lot);
  return !!front && front.hp > 0 && !!shutters.get(front)?.has(side);
}

export function onStreet(x: number, z: number, roads: Road[], margin = 0) {
  for (const [a, b, u, v, w] of roads) {
    const radius = w / 2 + margin;
    if (
      x < Math.min(a, u) - radius ||
      x > Math.max(a, u) + radius ||
      z < Math.min(b, v) - radius ||
      z > Math.max(b, v) + radius
    )
      continue;
    const dx = u - a,
      dz = v - b;
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)),
    );
    if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 <= radius ** 2)
      return true;
  }
  return false;
}

export function servicePoints(things: Thing[], roads: Road[]) {
  const points: ServicePoint[] = [];
  for (const lot of things) {
    const { district, variant } = lot;
    if (lot.kind !== "building" || !district || variant === undefined) continue;
    const front = mappedFront(lot);
    if (!front) continue;
    shutters.delete(front);
    if (lot.hp <= 0) continue;
    storefronts(front, district, variant, (x, z, a, side, slot) => {
      const trade = shopMix[district - 1][slot];
      // Tyre shops are district-specific. Two of the five building designs
      // also offer repairs in their wide garage bays across all districts.
      const bay = slot === 15 && (variant === 2 || variant === 4);
      const kind = bay || trade === "tyre" ? "garage" : trade;
      if (kind !== "juice" && kind !== "pharmacy" && kind !== "garage") return;
      const nx = Math.sin(a),
        nz = Math.cos(a);
      // Generated setbacks put the street 11 m out. Mapped storefronts
      // may open directly onto a narrow lane with no intervening verge.
      if (
        !onStreet(x + 11 * nx, z + 11 * nz, roads) &&
        !(lot.mapId !== undefined && onStreet(x + 5 * nx, z + 5 * nz, roads))
      )
        return;
      points.push({ kind, lot, x, z, nx, nz });
      if (bay) {
        if (!shutters.has(front)) shutters.set(front, new Set());
        shutters.get(front)!.add(side);
      }
    });
  }
  return points;
}

export function nearbyService(
  points: ServicePoint[],
  position: Point,
  driving: boolean,
) {
  let nearest: ServicePoint | undefined;
  let best = driving ? 15 ** 2 : 8 ** 2;
  for (const p of points) {
    if (p.lot.hp <= 0 || (p.kind === "garage") !== driving) continue;
    const x = position.x - p.x,
      z = position.z - p.z;
    const d = x * x + z * z;
    // At a corner, the nearer shop can be behind a wall.
    if (d <= best && x * p.nx + z * p.nz >= 0) {
      nearest = p;
      best = d;
    }
  }
  return nearest;
}

function symbol(color: string, path: string) {
  let shape: Path2D;
  return (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = "#101b21";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill((shape ??= new Path2D(path)));
  };
}
export const wrench =
  "M-8 5L0 -3Q-2 -10 6 -10L2 -6L6 -2L10 -6Q10 2 3 0L-5 8Q-9 10 -8 5Z";
const symbols = {
  juice: symbol(
    "#ffad52",
    "M-7 -4h14l-2 13h-10z M-8 -8h7l3 -4h5v3h-4l-1 1h6v3h-16z",
  ),
  pharmacy: symbol("#57ffad", "M-3 -9h6v6h6v6h-6v6h-6v-6h-6v-6h6z"),
  garage: symbol("#70d8ff", wrench),
};

// The radar is already in world space. Keep the nearest visible symbol of
// each type upright and clear of the player arrow and other service icons.
export function drawServices(
  ctx: CanvasRenderingContext2D,
  points: ServicePoint[],
  position: Point,
  look: number,
) {
  const c = Math.cos(look),
    s = Math.sin(look);
  const visible: (Point & { d: number; kind: ServiceKind })[] = [];
  for (const p of points) {
    if (p.lot.hp <= 0) continue;
    const dx = p.x - position.x,
      dz = p.z - position.z;
    const x = c * dx - s * dz,
      z = s * dx + c * dz;
    // 460 × 300 radar, at 1.47 px/m with the player at (230,185).
    if (Math.abs(x) > 139 || z < -108 || z > 61) continue;
    const d = Math.hypot(x, z);
    const scale = d > 0 ? Math.max(1, 32 / d) : 1;
    visible.push({ x: x * scale, z: z * scale, d, kind: p.kind });
  }
  visible.sort((a, b) => a.d - b.d);
  const drawn: typeof visible = [];
  ctx.save();
  ctx.translate(position.x, position.z);
  ctx.rotate(-look);
  for (const p of visible) {
    if (
      drawn.some(
        (q) =>
          q.kind === p.kind || (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 33 ** 2,
      )
    )
      continue;
    ctx.save();
    ctx.translate(p.x, p.z);
    symbols[p.kind](ctx);
    ctx.restore();
    drawn.push(p);
    if (drawn.length === 3) break;
  }
  ctx.restore();
}
