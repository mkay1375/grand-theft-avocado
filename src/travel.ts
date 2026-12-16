import { dist, type Thing } from "./city";
import { inside } from "./streaming";
import { roadsNear, streaming, thingsNear } from "./world";

// A 3 m radius covers the corners of the 2 × 4.5 m vehicle collider.
function blocked(x: number, z: number, o: Thing) {
  const dx = x - o.x,
    dz = z - o.z;
  const c = Math.cos(o.a),
    s = Math.sin(o.a);
  return (
    o.hp > 0 &&
    Math.abs(dx * c - dz * s) <= o.w / 2 + 3 &&
    Math.abs(dx * s + dz * c) <= o.d / 2 + 3
  );
}

export async function prepareTravel(
  target: { x: number; z: number },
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
        scenery.some((o) => blocked(x, z, o))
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
  if (!spot) throw Error("No clear road here. Choose another point.");
  return spot;
}
