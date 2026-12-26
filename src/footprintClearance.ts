import type { Thing } from "./city";

// Even-odd containment leaves courtyards open. The same pass checks the
// nearest point on every wall, including corners and the closing edge.
export function touchesFootprint(
  rings: NonNullable<Thing["footprint"]>,
  x: number,
  z: number,
  radius: number,
) {
  let inside = false;
  const squared = radius * radius;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j],
        [u, v] = ring[i];
      const dx = u - a,
        dz = v - b;
      if (b > z !== v > z && x < a + ((z - b) * dx) / dz) inside = !inside;
      const px = x - a,
        pz = z - b;
      const length2 = dx * dx + dz * dz;
      const t = length2
        ? Math.max(0, Math.min(1, (px * dx + pz * dz) / length2))
        : 0;
      if ((px - t * dx) ** 2 + (pz - t * dz) ** 2 <= squared) return true;
    }
  }
  return inside;
}

export function blocked(x: number, z: number, lot: Thing, radius: number) {
  if (lot.hp <= 0) return false;
  const dx = x - lot.x,
    dz = z - lot.z;
  const c = Math.cos(lot.a),
    s = Math.sin(lot.a);
  return (
    Math.abs(dx * c - dz * s) <= lot.w / 2 + radius &&
    Math.abs(dx * s + dz * c) <= lot.d / 2 + radius &&
    (!lot.footprint || touchesFootprint(lot.footprint, x, z, radius))
  );
}

// The terrain can require a deeper footing, but the tunnel ceiling always
// takes precedence. Rendering and Rapier must use the same lower face.
export function footingDepth(lot: Thing, standard: number) {
  return lot.foundation ?? Math.max(standard, lot.footing ?? 0);
}
