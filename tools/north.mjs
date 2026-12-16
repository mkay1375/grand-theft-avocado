// Run with the JSON result of this Overpass query, saved as the first argument.
// [out:json][timeout:90];
// (way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(residential|unclassified|living_street)$"](35.773,51.38,35.836,51.502);
//  way["leisure"~"park|garden"](35.773,51.38,35.836,51.502););
// out geom;
import { readFileSync, writeFileSync } from "node:fs";
import { extract, northBounds, readWays } from "./osm.mjs";

const legacy = JSON.parse(readFileSync("public/roads.json"));
const { roads, parks } = extract(
  readWays(process.argv.slice(2)),
  legacy,
  northBounds,
);
writeFileSync("public/north.json", JSON.stringify({ roads, parks }));
console.log(
  roads.length,
  "new road segments,",
  parks.length,
  "parks and gardens",
);
