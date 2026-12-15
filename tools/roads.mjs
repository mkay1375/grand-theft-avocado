// Source https://api.openstreetmap.org/api/0.6/map.json?bbox=51.415,35.791,51.444,35.814
import fs from "node:fs";
const data = JSON.parse(fs.readFileSync(process.argv[2])).elements;
const nodes = new Map(
  data
    .filter((n) => n.lat)
    .map((n) => [
      n.id,
      [
        Math.round((n.lon - 51.434) * 90200),
        Math.round((35.805 - n.lat) * 111000),
      ],
    ]),
);
const roads = [];
for (const w of data) {
  const type = w.tags?.highway;
  if (
    !w.nodes ||
    ![
      "primary",
      "secondary",
      "tertiary",
      "primary_link",
      "secondary_link",
      "tertiary_link",
      "residential",
      "unclassified",
      "living_street",
      "trunk",
      "trunk_link",
    ].includes(type)
  )
    continue;
  const width =
    type === "primary" || type === "trunk"
      ? 12
      : ["secondary", "tertiary"].includes(type)
        ? 10
        : 7;
  const pts = w.nodes.map((i) => nodes.get(i));
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1],
      [u, v] = pts[i];
    if (
      Math.hypot(u - x, v - z) < 1 ||
      Math.max(x, u) < -1710 ||
      Math.min(x, u) > 900 ||
      Math.max(z, v) < -990 ||
      Math.min(z, v) > 1550
    )
      continue;
    roads.push([
      x,
      z,
      u,
      v,
      width,
      w.tags["name:en"] || w.tags.name || "",
      Number(w.tags.oneway === "yes"),
    ]);
  }
}
console.log(roads.length);
fs.writeFileSync("public/roads.json", JSON.stringify(roads));
