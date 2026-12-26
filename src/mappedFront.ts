import type { Thing } from "./city";
import { levelsAt, storey } from "./art";
import { isPolygonFront } from "./shopMix";

// Keep the geometric lookup shared by the renderer, services and dialogue.
// shopMix is also imported directly by the offline Node atlas generator.
export { mappedFront } from "./shopMix";

export function frontScale(o: Thing) {
  const polygon = isPolygonFront(o);
  // Polygon walls have a fixed-height ground storey. Boxes share the
  // vertically scaled shop band and centre pier of the stock shell.
  const height = polygon ? Math.min(o.h, storey) : o.h / levelsAt(o.h);
  return {
    sx: o.d / (polygon && o.d < 10 ? 8 : 16),
    sy: height / storey,
    // Deep mapped blocks should not project their awnings across the road.
    sz: o.mapId === undefined ? o.w / 16 : Math.min(1.25, o.w / 16),
  };
}
