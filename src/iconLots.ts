import type { Thing } from "./city";
import { iconBase, iconLots } from "./mappedIcons";

export { iconLots };
export type IconLot = (typeof iconLots)[number];

// A replacement or a neighbouring building can share a rounded centre.
// Only the reserved, stable IDs select special models.
const sites = new Map(iconLots.map((lot) => [iconBase + lot[7], lot]));
export function iconAt(o: Thing) {
  return o.kind === "building" && o.mapId !== undefined
    ? sites.get(o.mapId)
    : undefined;
}
export function iconHeight(o: Thing): number | undefined {
  return iconAt(o)?.[4];
}
