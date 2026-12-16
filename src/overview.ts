import { extent } from "./atlas";
import { loadMap, tehranMap, labels } from "./tehranMap";
import { bounds, parks, roads, terrain } from "./city";
import { stops } from "./routes";

let request = 0;
// Draw the full street network only while paused. Keep metres square
// and leave a margin for the player at any edge of the district.
export function overview(
  canvas: HTMLCanvasElement,
  player: { x: number; z: number; a: number },
  route: { x: number; z: number }[],
  stage: number,
  city = false,
) {
  const current = ++request;
  const draw = (layers?: Awaited<ReturnType<typeof loadMap>>) => {
    const c = canvas.getContext("2d")!;
    const { width, height } = canvas;
    const [west, east, north, south] = city ? extent : bounds;
    const scale = Math.min(
      (width - 112) / (east - west),
      (height - 112) / (south - north),
    );
    const dx = (width - (west + east) * scale) / 2,
      dz = (height - (north + south) * scale) / 2;
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    const ink = dark ? "#f3f8fa" : "#152932",
      outline = dark ? "#132127" : "#f4f8f5";
    c.save();
    c.lineJoin = c.lineCap = "round";

    if (city) {
      c.fillStyle = dark ? "#162027" : "#e7eaea";
      c.fillRect(0, 0, width, height);
      c.save();
      c.translate(dx, dz);
      c.scale(scale, scale);
      tehranMap(c, dark, scale, layers);
    } else {
      // Shade the relief from the same height field used by the car.
      const relief = document.createElement("canvas");
      relief.width = width / 4;
      relief.height = height / 4;
      const surface = relief.getContext("2d")!;
      const pixels = surface.createImageData(relief.width, relief.height);
      let index = 0;
      for (let j = 0; j < relief.height; j++)
        for (let i = 0; i < relief.width; i++) {
          const x = (i * 4 + 2 - dx) / scale,
            z = (j * 4 + 2 - dz) / scale;
          const y = terrain.height(x, z);
          const hill = Math.max(0, Math.min(1, (y - 60) / 350));
          const light = Math.min(
            32,
            Math.max(
              -26,
              (terrain.height(x + 15, z + 15) -
                terrain.height(x - 15, z - 15)) *
                1.6,
            ),
          );
          const tint = light * (0.15 + hill);
          pixels.data[index++] =
            (dark ? 25 + 29 * hill : 220 - 54 * hill) + tint;
          pixels.data[index++] =
            (dark ? 34 + 41 * hill : 229 - 33 * hill) + tint;
          pixels.data[index++] =
            (dark ? 41 + 36 * hill : 232 - 52 * hill) + tint;
          pixels.data[index++] = 255;
        }
      surface.putImageData(pixels, 0, 0);
      c.drawImage(relief, 0, 0, width, height);

      c.save();
      c.translate(dx, dz);
      c.scale(scale, scale);
      c.fillStyle = dark ? "#255946" : "#9dd3ad";
      for (const ring of parks) {
        c.beginPath();
        for (const [x, z] of ring) c.lineTo(x, z);
        c.fill();
      }
      const colors = dark
        ? ["#46565f", "#738690", "#a9bbbe"]
        : ["#f9fbfc", "#a4b3bb", "#7c939c"];
      for (const [i, w] of [7, 10, 12].entries()) {
        c.beginPath();
        for (const [x, z, u, v, roadWidth] of roads)
          if (roadWidth === w) {
            c.moveTo(x, z);
            c.lineTo(u, v);
          }
        c.lineWidth = [10, 18, 27][i];
        c.strokeStyle = colors[i];
        c.stroke();
      }
    }
    c.beginPath();
    c.moveTo(player.x, player.z);
    for (const n of route) c.lineTo(n.x, n.z);
    c.lineWidth = city ? 14 / scale : 105;
    c.strokeStyle = "#152128";
    c.stroke();
    c.lineWidth = city ? 8 / scale : 62;
    c.strokeStyle = "#ffcb32";
    c.stroke();
    if (city) labels(c, scale, stops[stage].node, player, layers);
    c.restore();

    c.textBaseline = "middle";
    c.textAlign = "center";
    if (city) {
      const { x, z } = stops[stage].node;
      c.beginPath();
      c.arc(dx + x * scale, dz + z * scale, 17, 0, 2 * Math.PI);
      c.fillStyle = "#ffcb32";
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = "#111d24";
      c.stroke();
    } else {
      c.font = "600 28px Inter";
      c.lineWidth = 8;
      c.strokeStyle = outline;
      c.fillStyle = dark ? "#a9e2bf" : "#235d47";
      function park(name: string, x: number, z: number) {
        c.strokeText(name, dx + x * scale, dz + z * scale);
        c.fillText(name, dx + x * scale, dz + z * scale);
      }
      park("Sa’dabad", -992, -1110);
      park("Golabdarreh", -113, -2370);
      park("Mellat", -2170, 2960);
      c.font = "600 34px Inter";
      // Separate the cluster of four central stops, labelling the two
      // street-level markers there only when they are the destination.
      for (const [i, { node: n, label }] of stops.entries()) {
        if (!("id" in n)) continue;
        const x = dx + n.x * scale,
          z = dz + n.z * scale;
        const active = i === stage;
        c.beginPath();
        c.arc(x, z, active ? 17 : 9, 0, 2 * Math.PI);
        c.lineWidth = 7;
        c.strokeStyle = "#111d24";
        c.stroke();
        c.fillStyle = active ? "#ffcb32" : "#f6fcff";
        c.fill();
        if (!active && (i === 2 || i === 3)) continue;
        c.textAlign = i === 1 ? "right" : i === 2 ? "left" : "center";
        const u = x + (i === 1 ? -26 : i === 2 ? 28 : 0);
        const v =
          z +
          ([1, 2].includes(i) ? 0 : [3, 4, 5, 11, 12].includes(i) ? 45 : -49);
        c.strokeStyle = active ? "#111d24" : outline;
        c.fillStyle = active ? "#ffcf3d" : ink;
        c.lineWidth = 11;
        c.strokeText(label, u, v);
        c.fillText(label, u, v);
      }
    }
    c.font = "600 34px Inter";
    c.textAlign = "center";
    c.strokeStyle = outline;
    c.fillStyle = ink;
    c.lineWidth = 9;
    c.strokeText("N", width - 72, 101);
    c.fillText("N", width - 72, 101);
    c.beginPath();
    c.moveTo(width - 72, 31);
    c.lineTo(width - 53, 73);
    c.lineTo(width - 72, 66);
    c.lineTo(width - 91, 73);
    c.closePath();
    c.stroke();
    c.fill();
    c.font = "600 29px Inter";
    const km = city ? 5 : 1;
    c.strokeText(km + " km", 53 + 500 * km * scale, 56);
    c.fillText(km + " km", 53 + 500 * km * scale, 56);
    c.fillRect(53, 82, scale * km * 1000, 6);
    c.translate(dx + player.x * scale, dz + player.z * scale);
    c.rotate(-player.a);
    c.lineWidth = 10;
    c.strokeStyle = "#111d24";
    c.fillStyle = "#ccfc54";
    c.beginPath();
    c.moveTo(0, -29);
    c.lineTo(19, 21);
    c.lineTo(0, 14);
    c.lineTo(-19, 21);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  };
  draw();
  if (city)
    void loadMap().then(
      (layers) => {
        if (request === current && canvas.closest("dialog")?.open) draw(layers);
      },
      () => {
        /* Continue to show the route and fallback markers. */
      },
    );
}
