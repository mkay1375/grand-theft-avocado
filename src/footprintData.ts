import type { Thing, Road } from "./city";
import { mappedIcons, salehMinarets } from "./mappedIcons";
import versions from "./footprintIndex.json" with { type: "json" };

const hashes: Record<number, string> = versions;
type Ring = [number, number][];
type RecordRow = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  (number[][] | null)?,
  string?,
];
type Source = [number, number, RecordRow[], Road[], string];
const uses: Thing["use"][] = [
  undefined,
  "home",
  "commercial",
  "industrial",
  "public",
  "religious",
];
export type FootprintGrid = {
  buildings: Thing[][];
  alleys: Road[][];
  open: Uint8Array;
};

function unpack(row: RecordRow): Thing {
  const [
    mapId,
    east,
    south,
    width,
    depth,
    angle,
    height,
    usage,
    shape,
    placeName,
  ] = row;
  const footprint = shape?.map((r) => {
    const ring: Ring = [];
    for (let k = 0; k < r.length; k += 2)
      ring.push([(east + r[k]) / 10, (south + r[k + 1]) / 10]);
    return ring;
  });
  return {
    kind: "building",
    mapId,
    x: east / 10,
    z: south / 10,
    w: width / 10,
    d: depth / 10,
    a: angle / 10000,
    // Positive heights are measured in decimetres, negative values count
    // storeys. Zero leaves the district designer in charge of height.
    h: height < 0 ? -height * 3.45 : height / 10,
    style: 0,
    y: 0,
    hp: 280,
    use: salehMinarets.has(mapId) ? "religious" : uses[usage],
    landmark: salehMinarets.has(mapId) ? "minaret" : undefined,
    footprint,
    placeName,
  };
}

export function decodeFootprints(i: number, j: number, source: Source) {
  const [a, b, rows, lanes, mask] = source;
  if (i !== a || j !== b || !Array.isArray(lanes))
    throw Error("Wrong building page");
  const open = Uint8Array.from(atob(mask), (c) => c.charCodeAt(0));
  if (open.length !== 5000) throw Error("Invalid open-space mask");
  const lots = rows.map(unpack);
  for (const icon of mappedIcons)
    if (Math.floor(icon.x / 2000) === i && Math.floor(icon.z / 2000) === j)
      lots.push({ ...icon });
  return { lots, lanes, open };
}

export async function readFootprints(
  i: number,
  j: number,
  signal?: AbortSignal,
  base?: string,
  retry = false,
) {
  const version = hashes[i * 1000 + j];
  if (!version)
    return {
      lots: [] as Thing[],
      lanes: [] as Road[],
      open: new Uint8Array(5000),
    };
  const path = "./footprints/" + i + "_" + j + ".bin?v=" + version;
  const response = await fetch(base ? new URL(path, base) : path, {
    signal: signal ?? AbortSignal.timeout(15000),
    cache: retry ? "reload" : "force-cache",
  });
  if (!response.ok || !response.body) throw Error("Building data unavailable");
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  return decodeFootprints(i, j, await new Response(stream).json());
}

export function indexFootprints(
  i: number,
  j: number,
  { lots, lanes, open }: ReturnType<typeof decodeFootprints>,
): FootprintGrid {
  const buildings: Thing[][] = Array.from({ length: 100 }, () => []);
  const alleys: Road[][] = Array.from({ length: 100 }, () => []);
  const bucket = (x: number, z: number) =>
    (Math.floor(x / 200) - 10 * i) * 10 + Math.floor(z / 200) - 10 * j;
  for (const lot of lots) buildings[bucket(lot.x, lot.z)].push(lot);
  for (const r of lanes)
    alleys[bucket((r[0] + r[2]) / 2, (r[1] + r[3]) / 2)].push(r);
  return { buildings, alleys, open };
}

// Four permanently resident tiles cover Shariati, Tajrish and recovery.
// All other buildings have the same lifetime as the corresponding DEM tile.
export async function startupFootprints() {
  return new Map(
    await Promise.all(
      [
        [-1, -1],
        [-1, 0],
        [0, -1],
        [0, 0],
      ].map(
        async ([i, j]) =>
          [
            i * 1000 + j,
            indexFootprints(i, j, await readFootprints(i, j)),
          ] as const,
      ),
    ),
  );
}
