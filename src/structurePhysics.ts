import R from "@dimforge/rapier3d-compat";
import { terrain } from "./city";
import {
  distanceToSpan,
  openSide,
  piers,
  spanHeight,
  spansNear,
  trench,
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
    const dx = s.u - s.x,
      dz = s.v - s.z,
      length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz) / 2,
      sy = Math.sin(yaw),
      cy = Math.cos(yaw);
    const sections = Math.ceil(length / (s.kind === "foot" ? 1.5 : 4));
    const tunnel = s.kind === "tunnel",
      cut = trench(s);
    for (let i = 0; i < sections; i++) {
      const t = (i + 0.5) / sections;
      const y0 = spanHeight(s, i / sections),
        y1 = spanHeight(s, (i + 1) / sections);
      const pitch = -Math.atan2(y1 - y0, length / sections) / 2;
      const sp = Math.sin(pitch),
        cp = Math.cos(pitch);
      const rotation = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
      const x = s.x + dx * t,
        z = s.z + dz * t,
        y = (y0 + y1) / 2;
      const floor = terrain.height(x, z);
      const halfLength = Math.hypot(length / sections, y1 - y0) / 2 + 0.05;
      function box(
        offset: number,
        halfWidth: number,
        low: number,
        high: number,
        sensor = false,
      ) {
        add(
          R.ColliderDesc.cuboid(halfWidth, (high - low) / 2, halfLength)
            .setRotation(rotation)
            .setTranslation(
              x + (offset * dz) / length,
              y + (low + high) / 2,
              z - (offset * dx) / length,
            )
            .setSensor(sensor),
        );
      }
      box(0, s.w / 2, s.kind === "foot" ? -0.35 : -0.8, -0.045, true);
      if (tunnel) box(0, s.w / 2, 5.1, 5.65, true);
      for (const side of [-1, 1]) {
        if (openSide(s, t, side)) continue;
        const low =
          !cut && !tunnel && y - floor < 3.2
            ? Math.min(-0.3, floor - y - 0.2)
            : -0.25;
        const high = cut ? Math.max(1, floor - y + 0.8) : tunnel ? 5.4 : 1.08;
        box((side * s.w) / 2, 0.18, low, high);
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
