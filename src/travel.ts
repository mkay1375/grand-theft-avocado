import { dist, type Thing } from "./city";
import type { Point } from "./mapViewport";
import { onStreet, servicePoints } from "./servicePoints";
import { inside } from "./streaming";
import { roadsNear, streaming, thingsNear } from "./world";

function blocked(x: number, z: number, o: Thing, clearance: number) {
  const dx = x - o.x,
    dz = z - o.z;
  const c = Math.cos(o.a),
    s = Math.sin(o.a);
  return (
    o.hp > 0 &&
    Math.abs(dx * c - dz * s) <= o.w / 2 + clearance &&
    Math.abs(dx * s + dz * c) <= o.d / 2 + clearance
  );
}

export function pharmacySpawn(origin: Point, checkpoint: Point) {
  const distance = (p: Point) => dist(origin.x, origin.z, p.x, p.z);
  // Search beyond the radar in sparse districts, using only loaded streets.
  for (const radius of [180, 400, 750]) {
    const lots = thingsNear(origin.x, origin.z, radius + 25);
    const roads = roadsNear(origin.x, origin.z, radius + 25);
    const pharmacies = servicePoints(lots, roads)
      .filter((p) => p.kind === "pharmacy" && distance(p) <= radius)
      .sort((a, b) => distance(a) - distance(b));
    for (const p of pharmacies) {
      // Face the entrance, clear of projecting shops, trees and moving traffic.
      for (const offset of [4, 3, 2, 5, 6]) {
        const x = p.x + offset * p.nx,
          z = p.z + offset * p.nz;
        if (
          inside(x, z) &&
          streaming.ready(x, z, 800) &&
          dist(x, z, checkpoint.x, checkpoint.z) >= 25 &&
          !onStreet(x, z, roads, 0.6) &&
          !lots.some((o) => blocked(x, z, o, 0.8))
        )
          return { x, z, a: Math.atan2(p.nx, p.nz) };
      }
    }
  }
}

export async function prepareTravel(
  target: Point,
  occupied: (x: number, z: number) => boolean,
  signal: AbortSignal,
) {
  const { x: tx, z: tz } = target;
  if (!inside(tx, tz)) throw Error("Choose a point inside Tehran.");
  // Cover the 700 m street renderer plus its 270 m terrain margin,
  // even for a fallback spot across a page seam.
  const radius = 60;
  await streaming.preload(tx, tz, 1000 + radius, signal);
  signal.throwIfAborted();
  const spot = roadSpot(target, radius, occupied);
  if (!spot) throw Error("No clear road here. Choose another point.");
  return spot;
}

export function parkingNear(player: Point) {
  // Keep the car out of the walking camera's way.
  return roadSpot(
    player,
    30,
    (x, z) => dist(x, z, player.x, player.z) < 6 || !streaming.ready(x, z, 800),
  );
}

function roadSpot(
  { x: tx, z: tz }: Point,
  radius: number,
  occupied: (x: number, z: number) => boolean,
) {
  const scenery = thingsNear(tx, tz, radius + 25);
  let best = Infinity;
  let spot: { x: number; z: number; a: number } | undefined;
  for (const [u, v, p, q, , , oneWay] of roadsNear(tx, tz, radius)) {
    // Sample both endpoints and the centreline at most 4 metres apart.
    const steps = Math.ceil(dist(u, v, p, q) / 4);
    if (!steps) continue;
    for (let i = 0; i <= steps; i++) {
      const x = u + ((p - u) * i) / steps,
        z = v + ((q - v) * i) / steps;
      const distance = dist(x, z, tx, tz);
      if (
        distance > radius ||
        distance >= best ||
        !inside(x - 3, z - 3) ||
        !inside(x + 3, z - 3) ||
        !inside(x - 3, z + 3) ||
        !inside(x + 3, z + 3) ||
        occupied(x, z) ||
        // A 3 m radius covers the corners of the 2 × 4.5 m vehicle collider.
        scenery.some((o) => blocked(x, z, o, 3))
      )
        continue;
      // Face traffic on one-way roads and the pin on two-way roads.
      const reverse =
        oneWay === -1 ||
        (!oneWay &&
          ((tx - x) * (p - u) + (tz - z) * (q - v) < 0 ||
            (distance === 0 && i === steps)));
      const a = reverse ? Math.atan2(p - u, q - v) : Math.atan2(u - p, v - q);
      best = distance;
      spot = { x, z, a };
    }
  }
  return spot;
}
