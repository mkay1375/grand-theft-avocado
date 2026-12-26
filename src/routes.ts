import { destinations } from "./atlas";
import { makeTraffic } from "./localTraffic";
import { roadsNear } from "./world";
import { roads, bounds, terrain, type Road } from "./city";
import { roadGraph } from "./roadGraph";
import { replaced, spans, spansNear } from "./roadSurface";

export type { Node } from "./roadGraph";
const ground = (road: Road) => !replaced(road);
const core = roadGraph(roads.filter(ground), bounds, spans);
export const { network, closest, closestConnected, nearbyNodes, route } = core;
export const traffic = makeTraffic(
  (x, z, r) => roadsNear(x, z, r).filter(ground),
  core,
  bounds,
  spansNear,
);

function stop(name: string, x: number, z: number, label = name) {
  const node = closestConnected(x, z);
  return { name, label, node, height: terrain.height(node.x, node.z) };
}

// Keep the first thirteen indices stable for existing checkpoint saves.
// Sadr and Parkway now target the ramp foot and the crossing underneath
// the bridge, so a ground-level arrival or fast travel still works.
export const stops = [
  stop("Tajrish Square", -450, -201, "Tajrish"),
  stop("Valiasr Street", -969, -113, "Valiasr"),
  stop("Darband Street", -40, -368, "Darband St"),
  stop("Shariati Street", -22, 523, "Shariati"),
  stop("Sadr Expressway", 1160, 2054, "Sadr Expy"),
  stop("Imam Ali Expressway", 5185, 1518, "Imam Ali"),
  stop("Ajudaniyeh", 4755, -814),
  stop("Jamshidieh Park", 2859, -2125, "Jamshidieh"),
  stop("Qeytarieh", 1517, 1235),
  stop("Darband Square", -729, -1697, "Darband"),
  stop("Velenjak", -3200, -896),
  stop("Evin", -4254, 1365),
  stop("Parkway", -1634, 1556),
  ...destinations.map(({ name, district, x, z, height }) => ({
    name,
    label: "D" + district,
    node: { x, z },
    height,
  })),
];
