import type { Thing } from "./city";
import { design } from "./architecture";
import type { Streaming } from "./streaming";
import { cellIndex } from "./pages";

// All saved slots for the old generator are assigned *before* this test.
// Reserving the bounding boxes also keeps courtyards empty after a demolition.
export function mappedBlock(streaming: Streaming, i: number, j: number) {
  const grid = streaming.grid(i, j);
  const owned = grid?.buildings[cellIndex(i, j)] ?? [];
  const x = i * 200 + 100,
    z = j * 200 + 100;
  const reserved: {
    x: number;
    z: number;
    c: number;
    s: number;
    w: number;
    d: number;
  }[] = [];
  function keepOut(cx: number, cz: number, a: number, w: number, d: number) {
    const c = Math.cos(a),
      s = Math.sin(a);
    if (
      Math.abs(cx - x) > 120 + Math.abs(c) * w + Math.abs(s) * d ||
      Math.abs(cz - z) > 120 + Math.abs(c) * d + Math.abs(s) * w
    )
      return;
    reserved.push({ x: cx, z: cz, c, s, w, d });
  }
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const nearby = streaming.grid(a, b);
      if (!nearby) continue;
      const n = cellIndex(a, b);
      for (const o of nearby.buildings[n])
        keepOut(o.x, o.z, o.a, o.w / 2 + 0.6, o.d / 2 + 0.6);
      for (const [x, z, u, v, w] of nearby.alleys[n])
        keepOut(
          (x + u) / 2,
          (z + v) / 2,
          Math.atan2(u - x, v - z),
          w / 2 + 1,
          Math.hypot(u - x, v - z) / 2 + w * 0.335 + 1,
        );
    }
  function clear(o: Thing) {
    if (o.kind === "building") {
      // Never populate mapped neighbourhoods, gardens or open space from
      // the old layout just because a particular lot wasn't traced.
      if (owned.length >= 20) return false;
      if (grid) {
        const index =
          (Math.floor(o.x / 10) - Math.floor(i / 10) * 200) * 200 +
          Math.floor(o.z / 10) -
          Math.floor(j / 10) * 200;
        if (grid.open[index >> 3] & (1 << (index & 7))) return false;
      }
    }
    const margin = Math.hypot(o.w, o.d) / 2 + 0.45;
    for (const b of reserved) {
      const dx = o.x - b.x,
        dz = o.z - b.z;
      if (
        Math.abs(dx * b.c - dz * b.s) < b.w + margin &&
        Math.abs(dx * b.s + dz * b.c) < b.d + margin
      )
        return false;
    }
    return true;
  }
  return { owned, clear };
}

export function placeBuilding(
  source: Thing,
  heightAt: (x: number, z: number) => number,
) {
  const { district, style, variant, height } = design(source);
  const { x, z, w, d, a, use } = source;
  const mapped = { ...source, district, y: heightAt(x, z) };
  // The individually modelled sites use their own silhouettes and signs.
  if (source.landmark === "minaret") {
    mapped.h ||= 40;
    return mapped;
  }
  if (source.mapId! < 10_000_000_000) return mapped;
  mapped.style =
    use === "industrial" ? 0 : use === "commercial" && w * d > 600 ? 3 : style;
  mapped.variant = variant;
  if (!mapped.h) {
    const small = w * d < 80;
    const estimate =
      use === "industrial"
        ? Math.min(14, height * 0.58)
        : use === "religious"
          ? 12
          : use === "public"
            ? Math.min(22, height * 0.8)
            : small
              ? Math.min(height * 0.55, 10)
              : height;
    mapped.h = Math.max(1, Math.round(estimate / 3.45)) * 3.45;
  }
  // Keep a level floor near the street-facing side on sloping lots.
  const y = heightAt(x + (Math.cos(a) * w) / 2, z - (Math.sin(a) * w) / 2);
  mapped.y += Math.max(-2, Math.min(2, y - mapped.y));
  // The north slopes can fall by more than the standard footing across a
  // large wing. Sample its walls as well as the corners on the shared DEM.
  if (mapped.footprint && Math.max(w, d) > 32) {
    let drop = 0;
    const rim = mapped.footprint[0];
    for (let i = 0; i < rim.length; i++) {
      const [u, v] = rim[i],
        [p, q] = rim[(i + 1) % rim.length];
      const steps = Math.ceil(Math.hypot(p - u, q - v) / 20);
      for (let j = 0; j < steps; j++)
        drop = Math.max(
          drop,
          mapped.y -
            heightAt(u + ((p - u) * j) / steps, v + ((q - v) * j) / steps),
        );
    }
    mapped.footing = Math.ceil(drop + 1);
  }
  return mapped;
}
