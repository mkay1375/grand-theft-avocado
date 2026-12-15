import { roads, bounds } from "./city";
import { roadGraph } from "./roadGraph";

export type { Node } from "./roadGraph";
export const { network, closest, closestConnected, nearbyNodes, route } =
  roadGraph(roads, bounds);
