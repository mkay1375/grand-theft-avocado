import { roads, bounds } from "./city";
import { roadGraph } from "./roadGraph";

export type { Node } from "./roadGraph";
export const { network, closest, closestConnected, nearbyNodes, route } =
  roadGraph(roads, bounds);

function stop(name: string, x: number, z: number, label = name) {
  return { name, label, node: closestConnected(x, z) };
}

// Keep the first four indices stable for existing checkpoint saves.
export const stops = [
  stop("Tajrish Square", -450, -201, "Tajrish"),
  stop("Valiasr Street", -969, -113, "Valiasr"),
  stop("Darband Street", -40, -368, "Darband St"),
  stop("Shariati Street", -22, 523, "Shariati"),
  stop("Sadr Expressway", 1096, 2081, "Sadr Expy"),
  stop("Imam Ali Expressway", 5185, 1518, "Imam Ali"),
  stop("Ajudaniyeh", 4755, -814),
  stop("Jamshidieh Park", 2859, -2125, "Jamshidieh"),
  stop("Qeytarieh", 1517, 1235),
  stop("Darband Square", -729, -1697, "Darband"),
  stop("Velenjak", -3200, -896),
  stop("Evin", -4254, 1365),
  stop("Parkway", -1749, 1535),
];
