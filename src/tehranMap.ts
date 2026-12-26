import { edition, extent, destinations, playable } from "./atlas";
import { address, page } from "./pages";
import type { Park, Road } from "./region";
import type { Point } from "./mapViewport";
import { inNorth } from "./streaming";
import { replaced } from "./roadSurface";
import regions from "../public/tehran/districts.json" with { type: "json" };

type District = { district: number; center: Point; rings: Park[] };
type Layer = { roads: Park[]; parks: Park[]; relief: string };
let data: Promise<[District[], Layer]> | undefined;

// Reuse the bundled district boundaries. A failed overview request leaves the
// route and the 22 checkpoint positions usable until the next pause.
export function loadMap() {
  async function read(name: string) {
    const response = await fetch("./tehran/" + name + ".json?v=" + edition, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error("Map unavailable");
    return response.json();
  }
  return (data ??= Promise.all([regions as District[], read("overview")]).catch(
    (error) => {
      data = undefined;
      throw error;
    },
  ));
}

// Cache geometry in metres so panning never has to re-index a street.
export function lanes(roads: Road[]) {
  const paths = [new Path2D(), new Path2D(), new Path2D()];
  const named: Road[] = [];
  for (const road of roads) {
    if (replaced(road)) continue;
    const [x, z, u, v, width] = road;
    if (width >= 10 && road[5]) named.push(road);
    const path = paths[width === 7 ? 0 : width === 10 ? 1 : 2];
    path.moveTo(x, z);
    path.lineTo(u, v);
  }
  return { paths, named };
}

// Request only street-level detail visible on the paused map. It must not
// move the simulation's streaming window or displace the player's terrain.
export function mapTiles<T>(
  redraw: () => void,
  margin: number,
  read: (
    i: number,
    j: number,
    signal: AbortSignal,
    retry: boolean,
  ) => Promise<T>,
) {
  type Tile = {
    request: AbortController;
    detail?: T;
    retry?: number;
  };
  const tiles = new Map<number, Tile>();
  async function load(i: number, j: number, tile: Tile, delay = 2000) {
    try {
      const signal = AbortSignal.any([
        tile.request.signal,
        AbortSignal.timeout(15000),
      ]);
      tile.detail = await read(i, j, signal, tile.retry !== undefined);
      if (!tile.request.signal.aborted) redraw();
    } catch {
      // Keep the arterial overview while retrying only tiles still on screen.
      if (!tile.request.signal.aborted)
        tile.retry = window.setTimeout(
          () => load(i, j, tile, Math.min(delay * 2, 30000)),
          delay,
        );
    }
  }
  return function visible(x = 0, z = 0, width = 0, height = 0) {
    const wanted = new Set<number>();
    // A building or segment centred on the next page can cross the seam.
    const dx = width / 2 + margin,
      dz = height / 2 + margin;
    if (width) {
      for (let i = page(x - dx); i <= page(x + dx); i++)
        for (let j = page(z - dz); j <= page(z + dz); j++) {
          const key = address(i, j);
          if (!playable.has(key)) continue;
          wanted.add(key);
          if (tiles.has(key)) continue;
          const tile = { request: new AbortController() };
          tiles.set(key, tile);
          void load(i, j, tile);
        }
    }
    for (const [key, tile] of tiles)
      if (!wanted.has(key)) {
        window.clearTimeout(tile.retry);
        tile.request.abort();
        tiles.delete(key);
      }
    return Array.from(wanted, (key) => tiles.get(key)!.detail);
  };
}

export function streetTiles(redraw: () => void) {
  // Segments are at most 300 m long and stored by midpoint.
  const tiles = mapTiles(redraw, 150, async (i, j, signal, retry) => {
    const response = await fetch(
      "./tehran/" + i + "_" + j + ".json?v=" + edition,
      { signal, cache: retry ? "reload" : "force-cache" },
    );
    if (!response.ok) throw Error("Street detail unavailable");
    return lanes((await response.json()).roads);
  });
  // Only streets, not footprints, are already resident in the north.
  return (x = 0, z = 0, width = 0, height = 0) =>
    inNorth(x, z, Math.max(width, height) / 2 + 150)
      ? tiles()
      : tiles(x, z, width, height);
}

let shaded: { dark: boolean; relief: HTMLCanvasElement } | undefined;
export function tehranMap(
  c: CanvasRenderingContext2D,
  dark: boolean,
  scale: number,
  arterials: boolean,
  layers?: [District[], Layer],
) {
  const [west, east, north, south] = extent;
  const line = (ring: Park) => {
    c.moveTo(...ring[0]);
    for (let i = 1; i < ring.length; i++) c.lineTo(...ring[i]);
  };
  if (layers) {
    const [districts, layer] = layers;
    // The overview has one 100 m sample per pixel. Driving uses the full
    // native terrain grid. Shade from the upper left for legible hills.
    if (!shaded || shaded.dark !== dark) {
      const relief = document.createElement("canvas");
      relief.width = (east - west) / 100;
      relief.height = (south - north) / 100;
      const ctx = relief.getContext("2d")!;
      const image = ctx.createImageData(relief.width, relief.height);
      const values = atob(layer.relief);
      for (let i = 0; i < values.length; i++) {
        const h = values.charCodeAt(i);
        const tint =
          i > relief.width && i % relief.width
            ? Math.min(
                35,
                Math.max(
                  -28,
                  (h - values.charCodeAt(i - relief.width - 1)) * 2,
                ),
              )
            : 0;
        image.data[4 * i] = (dark ? 22 + h * 0.11 : 231 - h * 0.24) + tint;
        image.data[4 * i + 1] = (dark ? 32 + h * 0.14 : 234 - h * 0.15) + tint;
        image.data[4 * i + 2] = (dark ? 39 + h * 0.1 : 234 - h * 0.24) + tint;
        image.data[4 * i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      shaded = { dark, relief };
    }
    c.drawImage(shaded.relief, west, north, east - west, south - north);
    c.fillStyle = dark ? "#237353" : "#87c79d";
    for (const p of layer.parks) {
      c.beginPath();
      line(p);
      c.fill();
    }
    if (arterials) {
      c.beginPath();
      for (const r of layer.roads) line(r);
      c.lineWidth = Math.min(6, 1.8 + scale * 12) / scale;
      c.strokeStyle = dark ? "#899da7" : "#81949e";
      c.stroke();
    }
    c.save();
    c.setLineDash([9 / scale, 6 / scale]);
    c.strokeStyle = dark ? "#c4f1dd" : "#27574f";
    c.lineWidth = 2.3 / scale;
    c.beginPath();
    for (const d of districts) for (const ring of d.rings) line(ring);
    c.stroke();
    c.restore();
  }
}
export function labels(
  c: CanvasRenderingContext2D,
  scale: number,
  markers: Point[],
  layers?: [District[], Layer],
) {
  const centers = destinations.map(
    ({ district, x, z }) =>
      layers?.[0].find((r) => r.district === district)?.center ?? { x, z },
  );
  const occupied = [...markers, ...centers];
  c.font = "700 " + 32 / scale + "px Inter";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const [i, { district }] of destinations.entries()) {
    const p = centers[i];
    const gap = 56 / scale;
    let x = p.x,
      y = p.z;
    // Keep the number clear of markers and neighbours on small screens.
    if (occupied.some((n) => n !== p && Math.hypot(x - n.x, y - n.z) < gap)) {
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        const u = p.x + Math.cos(a) * gap * 1.15,
          v = p.z + Math.sin(a) * gap * 1.15;
        if (occupied.some((n) => n !== p && Math.hypot(u - n.x, v - n.z) < gap))
          continue;
        x = u;
        y = v;
        occupied[markers.length + i] = { x, z: y };
        break;
      }
    }
    c.beginPath();
    c.arc(x, y, 24 / scale, 0, Math.PI * 2);
    c.fillStyle = "#193537";
    c.fill();
    c.strokeStyle = "#d9f0e6";
    c.lineWidth = 2 / scale;
    c.stroke();
    c.fillStyle = "#f1fff8";
    c.fillText(String(district), x, y + 1 / scale);
  }
  return occupied;
}
