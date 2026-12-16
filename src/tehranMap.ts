import { edition, extent, destinations } from "./atlas";
import type { Park } from "./region";

type Point = { x: number; z: number };
type District = { district: number; center: Point; rings: Park[] };
type Layer = { roads: Park[]; parks: Park[]; relief: string };
let data: Promise<[District[], Layer]> | undefined;

// These layers are only used during pause. A failed request leaves the
// route and the 22 checkpoint positions usable until the next pause.
export function loadMap() {
  async function read(name: string) {
    const response = await fetch("./tehran/" + name + ".json?v=" + edition, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error("Map unavailable");
    return response.json();
  }
  return (data ??= Promise.all([read("districts"), read("overview")]).catch(
    (error) => {
      data = undefined;
      throw error;
    },
  ));
}

export function tehranMap(
  c: CanvasRenderingContext2D,
  dark: boolean,
  scale: number,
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
              Math.max(-28, (h - values.charCodeAt(i - relief.width - 1)) * 2),
            )
          : 0;
      image.data[4 * i] = (dark ? 22 + h * 0.11 : 231 - h * 0.24) + tint;
      image.data[4 * i + 1] = (dark ? 32 + h * 0.14 : 234 - h * 0.15) + tint;
      image.data[4 * i + 2] = (dark ? 39 + h * 0.1 : 234 - h * 0.24) + tint;
      image.data[4 * i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    c.drawImage(relief, west, north, east - west, south - north);
    c.fillStyle = dark ? "#237353" : "#87c79d";
    for (const p of layer.parks) {
      c.beginPath();
      line(p);
      c.fill();
    }
    c.beginPath();
    for (const r of layer.roads) line(r);
    c.lineWidth = 1.8 / scale;
    c.strokeStyle = dark ? "#899da7" : "#81949e";
    c.stroke();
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
  destination: Point,
  player: Point,
  layers?: [District[], Layer],
) {
  const centers = destinations.map(
    ({ district, x, z }) =>
      layers?.[0].find((r) => r.district === district)?.center ?? { x, z },
  );
  const occupied = [player, destination, ...centers];
  c.font = "700 " + 32 / scale + "px Inter";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const [i, { district }] of destinations.entries()) {
    const p = centers[i];
    const gap = 56 / scale;
    let x = p.x,
      y = p.z;
    // Keep the district number clear of the car, the goal and nearby labels.
    if ([player, destination].some((n) => Math.hypot(x - n.x, y - n.z) < gap)) {
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        const u = p.x + Math.cos(a) * gap * 1.15,
          v = p.z + Math.sin(a) * gap * 1.15;
        if (occupied.some((n) => n !== p && Math.hypot(u - n.x, v - n.z) < gap))
          continue;
        x = u;
        y = v;
        occupied.push({ x, z: y });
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
}
