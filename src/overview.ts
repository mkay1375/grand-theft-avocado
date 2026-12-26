import { extent } from "./atlas";
import {
  loadMap,
  tehranMap,
  labels,
  streetTiles,
  mapTiles,
  lanes,
} from "./tehranMap";
import {
  buildingMargin,
  buildingTile,
  drawBuildings,
  type Place,
} from "./mapBuildings";
import { mapNames } from "./mapNames";
import { bounds, parks, roads, terrain } from "./city";
import { stops } from "./routes";
import { spans } from "./roadSurface";
import {
  drawStructures,
  routeCasing,
  structureKey,
  structurePaths,
} from "./structureMap";
import { mapViewport, type Point } from "./mapViewport";

function northRelief(dark: boolean) {
  const [west, east, north, south] = bounds;
  // Shade the relief from the same height field used by the car.
  const relief = document.createElement("canvas");
  relief.width = Math.ceil((east - west) / 25);
  relief.height = Math.ceil((south - north) / 25);
  const surface = relief.getContext("2d")!;
  const pixels = surface.createImageData(relief.width, relief.height);
  let index = 0;
  for (let j = 0; j < relief.height; j++)
    for (let i = 0; i < relief.width; i++) {
      const x = west + (i + 0.5) * 25,
        z = north + (j + 0.5) * 25;
      const y = terrain.height(x, z);
      const hill = Math.max(0, Math.min(1, (y - 60) / 350));
      const light = Math.min(
        32,
        Math.max(
          -26,
          (terrain.height(x + 15, z + 15) - terrain.height(x - 15, z - 15)) *
            1.6,
        ),
      );
      const tint = light * (0.15 + hill);
      pixels.data[index++] = (dark ? 25 + 29 * hill : 220 - 54 * hill) + tint;
      pixels.data[index++] = (dark ? 34 + 41 * hill : 229 - 33 * hill) + tint;
      pixels.data[index++] = (dark ? 41 + 36 * hill : 232 - 52 * hill) + tint;
      pixels.data[index++] = 255;
    }
  surface.putImageData(pixels, 0, 0);

  return { dark, relief };
}

type Display = {
  player: Point & { a: number };
  route: Point[];
  stage: number;
  city: boolean;
  pin?: Point;
};

export function createOverview(
  canvas: HTMLCanvasElement,
  mark: (point: Point) => void,
) {
  const c = canvas.getContext("2d")!;
  const theme = matchMedia("(prefers-color-scheme: dark)");
  const viewport = mapViewport(canvas, mark, redraw);
  const tiles = streetTiles(redraw);
  const buildings = mapTiles(redraw, buildingMargin, buildingTile);
  let layers: Awaited<ReturnType<typeof loadMap>> | undefined;
  let northShade: ReturnType<typeof northRelief> | undefined;
  let streets: ReturnType<typeof lanes> | undefined;
  let structures: ReturnType<typeof structurePaths> | undefined;
  const namedSpans = spans.filter(
    (s) => s.name && s.w >= 10 && (s.kind === "bridge" || s.kind === "tunnel"),
  );
  let display: Display | undefined;
  let frame = 0;

  // All inputs, routes and async layers paint the latest viewport together.
  function redraw() {
    if (display && !frame) frame = requestAnimationFrame(draw);
  }
  theme.addEventListener("change", redraw);
  new ResizeObserver(redraw).observe(canvas);

  function show(
    player: Display["player"],
    route: Point[],
    stage: number,
    city: boolean,
    pin?: Point,
  ) {
    const opening = !display;
    display = { player, route, stage, city, pin };
    viewport.show(city ? extent : bounds, player, opening);
    if (city && !layers)
      void loadMap().then(
        (data) => {
          layers = data;
          redraw();
        },
        () => {
          /* The route and district markers still work offline. */
        },
      );
  }
  function close() {
    display = undefined;
    viewport.close();
    tiles();
    buildings();
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function draw() {
    frame = 0;
    if (!display) return;
    const { player, route, stage, city, pin } = display;
    const view = viewport.view;
    const ratio = Math.max(1, Math.min(1.55, 540 / canvas.clientWidth));
    const width = canvas.width / ratio,
      height = canvas.height / ratio;
    const scale = view.scale / ratio;
    const dx = width / 2 - view.x * scale,
      dz = height / 2 - view.z * scale;
    const dark = theme.matches;
    const ink = dark ? "#f3f8fa" : "#152932",
      outline = dark ? "#132127" : "#f4f8f5";
    c.save();
    c.scale(ratio, ratio);
    c.lineJoin = c.lineCap = "round";
    c.fillStyle = dark ? "#162027" : "#e7eaea";
    c.fillRect(0, 0, width, height);
    c.save();
    c.translate(dx, dz);
    c.scale(scale, scale);
    const detailed = city && view.scale >= 0.45;
    const pages = detailed
      ? tiles(view.x, view.z, width / scale, height / scale)
      : tiles();
    if (city) {
      tehranMap(c, dark, scale, !detailed || pages.includes(undefined), layers);
    } else {
      if (northShade?.dark !== dark) northShade = northRelief(dark);
      const [west, east, north, south] = bounds;
      c.drawImage(northShade.relief, west, north, east - west, south - north);
      c.fillStyle = dark ? "#255946" : "#9dd3ad";
      for (const ring of parks) {
        c.beginPath();
        for (const [x, z] of ring) c.lineTo(x, z);
        c.fill();
      }
    }
    // The locate button opens at 0.8 drawing pixels per metre. At broader
    // scales leave both the footprint data and its labels out of the map.
    const neighborhood = view.scale >= 0.8;
    let places: Place[] = [];
    if (neighborhood) {
      c.save();
      if (!city) {
        const [west, east, north, south] = bounds;
        c.beginPath();
        c.rect(west, north, east - west, south - north);
        c.clip();
      }
      const w = width / scale,
        h = height / scale;
      places = drawBuildings(
        c,
        buildings(view.x, view.z, w, h),
        view,
        w,
        h,
        scale,
        dark,
      );
      c.restore();
      if (!city)
        places = places.filter(
          ({ x, z }) =>
            x >= bounds[0] &&
            x <= bounds[1] &&
            z >= bounds[2] &&
            z <= bounds[3],
        );
    } else buildings();
    if (!city || detailed) {
      streets ??= lanes(roads);
      const colors = dark
        ? [neighborhood ? "#627781" : "#495c65", "#738690", "#a9bbbe"]
        : ["#fff", "#a4b3bb", "#7c939c"];
      for (const [i, color] of colors.entries()) {
        c.lineWidth = Math.max([7, 10, 12][i], [1.5, 2.6, 4][i] / scale);
        c.strokeStyle = color;
        c.stroke(streets.paths[i]);
        for (const page of pages) if (page) c.stroke(page.paths[i]);
      }
    }
    // At city fit, a short bridge is a single pixel. Add the level key
    // with the more detailed street network as the player zooms in.
    const levels = !city || view.scale >= 0.12;
    if (levels) {
      structures ??= structurePaths(spans);
      c.save();
      if (!city) {
        const [west, east, north, south] = bounds;
        c.beginPath();
        c.rect(west, north, east - west, south - north);
        c.clip();
      }
      drawStructures(c, structures, dark, scale);
      routeCasing(c, structures, dark, scale, player, route);
      c.restore();
    }
    const names =
      view.scale >= 0.6
        ? mapNames(c, dark, width, height, dx, dz, scale)
        : undefined;
    c.beginPath();
    c.moveTo(player.x, player.z);
    let previous: Point = player;
    for (const n of route) {
      c.lineTo(n.x, n.z);
      names?.routeSegment(previous, n);
      previous = n;
    }
    c.lineWidth = 14 / scale;
    c.strokeStyle = "#152128";
    c.stroke();
    c.lineWidth = 8 / scale;
    c.strokeStyle = pin ? "#42d9ff" : "#ffcb32";
    c.stroke();
    if (city) {
      const markers = [player, stops[stage].node];
      if (pin) markers.push(pin, { x: pin.x, z: pin.z - 31 / scale });
      const positions = labels(c, scale, markers, layers);
      for (const p of positions)
        names?.reserve(dx + p.x * scale, dz + p.z * scale, 64, 64);
    }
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
        names?.reserve(
          dx + x * scale,
          dz + z * scale,
          c.measureText(name).width + 12,
          44,
        );
      }
      if (scale > 0.12) {
        park("Sa’dabad", -992, -1110);
        park("Golabdarreh", -113, -2370);
        park("Mellat", -2170, 2960);
      }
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
        names?.reserve(x, z, 48, 48);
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
        if (names) {
          const w = c.measureText(label).width;
          names.reserve(
            u + (i === 1 ? -w / 2 : i === 2 ? w / 2 : 0),
            v,
            w + 16,
            50,
          );
        }
      }
    }
    if (names && streets) {
      names.reserve(152, 60, 270, 100);
      names.reserve(width - 72, 74, 70, 114);
      names.reserve(dx + player.x * scale, dz + player.z * scale, 72, 72);
      if (pin)
        names.reserve(dx + pin.x * scale, dz + pin.z * scale - 27, 60, 70);
      if (view.cursor) names.reserve(width / 2, height / 2, 36, 36);
      if (levels) names.reserve(387, height - 54, 710, 60);
      names.draw([streets, ...pages], places, namedSpans);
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
    const metres = [5000, 2000, 1000, 500, 200, 100, 50].find(
      (m) => m * scale < 220,
    )!;
    const units = metres >= 1000 ? metres / 1000 + " km" : metres + " m";
    c.strokeText(units, 53 + 0.5 * metres * scale, 56);
    c.fillText(units, 53 + 0.5 * metres * scale, 56);
    c.fillRect(53, 82, scale * metres, 6);
    c.save();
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
    if (pin) {
      const x = dx + pin.x * scale,
        z = dz + pin.z * scale;
      c.beginPath();
      c.arc(x, z - 31, 22, 0.75 * Math.PI, 2.25 * Math.PI);
      c.lineTo(x, z);
      c.closePath();
      c.lineWidth = 6;
      c.strokeStyle = "#111d24";
      c.fillStyle = "#42d9ff";
      c.stroke();
      c.fill();
      c.beginPath();
      c.arc(x, z - 31, 8, 0, 2 * Math.PI);
      c.fillStyle = "#111d24";
      c.fill();
    }
    if (levels) structureKey(c, height, dark, scale);
    if (view.cursor) {
      c.beginPath();
      c.arc(width / 2, height / 2, 10, 0, 2 * Math.PI);
      c.strokeStyle = "#111d24";
      c.lineWidth = 9;
      c.stroke();
      c.strokeStyle = "white";
      c.lineWidth = 4;
      c.stroke();
    }
    c.restore();
  }
  return {
    show,
    close,
    zoom: (factor: number) => viewport.zoom(factor),
    fit: viewport.fit,
    locate: () => {
      if (display) viewport.locate(display.player);
    },
  };
}
