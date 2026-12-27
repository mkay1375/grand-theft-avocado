import R from "@dimforge/rapier3d-compat";
import {
  distanceToSpan,
  joinsSpan,
  panelLimits,
  piers,
  spanFrame,
  spansNear,
} from "./structures";
import type { Span } from "./structureTypes";

// Rapier integrates horizontal movement. The running surface is queried
// directly by all four tyres, so its slab is only a target for vertical
// sweeps, shots and the camera. Side walls and piers are solid in 3D.
export function structurePhysics(world: R.World) {
  const active = new Map<Span, R.Collider[]>();
  function install(s: Span) {
    const items: R.Collider[] = [];
    function add(d: R.ColliderDesc) {
      items.push(world.createCollider(d));
    }
    for (const p of piers(s)) {
      const bearing = p.top - (s.kind === "foot" ? 0.32 : 1.02);
      add(
        R.ColliderDesc.cylinder((bearing - p.bottom) / 2, p.r).setTranslation(
          p.x,
          (bearing + p.bottom) / 2,
          p.z,
        ),
      );
    }
    const { p, length, r } = spanFrame(s);
    const sections = Math.ceil(length / (s.kind === "foot" ? 1.5 : 4));
    const tunnel = s.kind === "tunnel";
    for (let i = 0; i < sections; i++) {
      const t = (i + 0.5) / sections;
      function box(
        offset: number,
        halfWidth: number,
        low: number,
        high: number,
        sensor = false,
      ) {
        // Use both rendered ends. On a bend or a taper the rail's yaw,
        // slope and length can all differ from those of the centreline.
        const [x, y, z] = p((i * length) / sections, offset),
          [u, h, v] = p(((i + 1) * length) / sections, offset);
        const dx = u - x,
          dz = v - z,
          dy = h - y;
        const yaw = Math.atan2(dx, dz) / 2,
          pitch = -Math.atan2(dy, Math.hypot(dx, dz)) / 2;
        const sy = Math.sin(yaw),
          cy = Math.cos(yaw),
          sp = Math.sin(pitch),
          cp = Math.cos(pitch);
        const halfLength = Math.hypot(dx, dz, dy) / 2 + 0.05;
        add(
          R.ColliderDesc.cuboid(halfWidth, (high - low) / 2, halfLength)
            .setRotation({ x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp })
            .setTranslation((x + u) / 2, (y + h + low + high) / 2, (z + v) / 2)
            .setSensor(sensor),
        );
      }
      box(0, r, s.kind === "foot" ? -0.35 : -0.8, -0.045, true);
      if (tunnel) box(0, r, 5.1, 5.65, true);
      for (const side of [-1, 1]) {
        if (joinsSpan(s, t, side)) continue;
        const { low, high } = panelLimits(s, t, side);
        if (low > 0) continue;
        box(side * r, 0.18, low, high);
      }
    }
    return items;
  }
  return (x: number, z: number) => {
    for (const [s, items] of active) {
      if (distanceToSpan(s, x, z) < 225) continue;
      for (const c of items) world.removeCollider(c, true);
      active.delete(s);
    }
    for (const s of spansNear(x, z, 205))
      if (!active.has(s) && distanceToSpan(s, x, z) < 205)
        active.set(s, install(s));
  };
}
