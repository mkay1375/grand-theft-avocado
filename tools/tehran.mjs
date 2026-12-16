// node tools/tehran.mjs /path/to/strip1.json /path/to/strip2.json ...
// Use the query in tools/north.mjs on overpass-api.de with these bounding
// boxes. Keep full geometry. Times are the 2026-12-16 UTC snapshots.
// 00:33:04  35.73,51.04,35.80,51.69
// 00:34:00  35.67,51.075,35.73,51.622
// 00:35:03  35.61,51.075,35.67,51.622
// 00:36:03  35.80,51.075,35.836,51.622 and 35.555,51.075,35.61,51.622
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extract, northBounds, readWays } from "./osm.mjs";

const ways = readWays(process.argv.slice(2));
const legacy = JSON.parse(readFileSync("public/roads.json"));
const north = JSON.parse(readFileSync("public/north.json"));
const bounds = [-32000, 16400, -3200, 27200];
const extension = extract(
  ways,
  legacy.concat(north.roads),
  bounds,
  northBounds,
);
mkdirSync("releases", { recursive: true });
writeFileSync("releases/extension.json", JSON.stringify(extension));
console.log(
  ways.length,
  "OSM ways,",
  extension.roads.length,
  "additional road segments,",
  extension.parks.length,
  "additional parks and gardens",
);
