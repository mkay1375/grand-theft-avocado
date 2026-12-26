import type { Span } from "./structureTypes";
import type { Point } from "./mapViewport";

// The radar keeps local paths with its street cache. The pause map reuses
// the same symbols and colours on a single set of citywide paths.
export function structurePaths(spans: Span[]) {
  const bridge = new Path2D(),
    tunnel = new Path2D(),
    foot = new Path2D();
  const underground = new Set<number>();
  let last = 0;
  for (const s of spans) {
    const below =
      s.kind === "tunnel" || (s.kind === "ramp" && (s.y0 < 0 || s.y1 < 0));
    const path = s.kind === "foot" ? foot : below ? tunnel : bridge;
    if (below) {
      if (s.a) underground.add(s.a);
      if (s.b) underground.add(s.b);
    }
    // Continue each tunnel so dashes don't restart at every bend.
    if (!below || !last || last !== s.a) path.moveTo(s.x, s.z);
    path.lineTo(s.u, s.v);
    last = below ? s.b : 0;
  }
  return { bridge, tunnel, foot, underground };
}

const colours = (dark: boolean) =>
  dark
    ? { bridge: "#73dec1", tunnel: "#d5b2ff", foot: "#ffbb89", edge: "#16282e" }
    : {
        bridge: "#197462",
        tunnel: "#6c4a9e",
        foot: "#a94b20",
        edge: "#f4f8f5",
      };

export function drawStructures(
  c: CanvasRenderingContext2D,
  paths: ReturnType<typeof structurePaths>,
  dark: boolean,
  scale: number,
) {
  const colors = colours(dark);
  c.save();
  const width = Math.max(9, 5 / scale);
  const edge = 3 / scale;
  const stroke = (path: Path2D, color: string, w: number) => {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke(path);
  };
  stroke(paths.tunnel, colors.edge, width + edge);
  c.lineCap = "butt";
  c.setLineDash([16 / scale, 7 / scale]);
  stroke(paths.tunnel, colors.tunnel, width);
  c.setLineDash([]);
  c.lineCap = "round";
  stroke(paths.bridge, colors.edge, width + edge);
  stroke(paths.bridge, colors.bridge, width);
  if (scale >= 0.45) {
    stroke(paths.foot, colors.edge, width * 0.45 + edge);
    stroke(paths.foot, colors.foot, width * 0.45);
  }
  c.restore();
}

// The route's opaque centre would otherwise hide which level to take.
// Preserve its waypoint colour and extend the map symbol on either side.
export function routeCasing(
  c: CanvasRenderingContext2D,
  paths: ReturnType<typeof structurePaths>,
  dark: boolean,
  scale: number,
  player: Point,
  route: (Point & { layer?: number })[],
) {
  const colors = colours(dark);
  const bridge = new Path2D(),
    tunnel = new Path2D();
  let previous: Point & { layer?: number } = player;
  let last: Path2D | undefined;
  for (const n of route) {
    const key = n.layer || previous.layer;
    const line = key
      ? paths.underground.has(key)
        ? tunnel
        : bridge
      : undefined;
    if (line !== last) line?.moveTo(previous.x, previous.z);
    line?.lineTo(n.x, n.z);
    last = line;
    previous = n;
  }
  c.save();
  c.lineWidth = 24 / scale;
  c.strokeStyle = colors.bridge;
  c.stroke(bridge);
  c.strokeStyle = colors.tunnel;
  c.lineCap = "butt";
  c.setLineDash([16 / scale, 7 / scale]);
  c.stroke(tunnel);
  c.restore();
}

export function structureKey(
  c: CanvasRenderingContext2D,
  height: number,
  dark: boolean,
  scale: number,
) {
  const colors = colours(dark);
  c.save();
  c.translate(32, height - 84);
  c.fillStyle = dark ? "#132127f2" : "#f4f8f5f2";
  c.beginPath();
  c.roundRect(0, 0, scale >= 0.45 ? 710 : 464, 60, 15);
  c.fill();
  c.font = "600 26px Inter";
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillStyle = dark ? "#f3f8fa" : "#152932";
  function key(
    x: number,
    color: string,
    text: string,
    width: number,
    dash: number[] = [],
  ) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.lineCap = dash.length ? "butt" : "round";
    c.moveTo(x, 30);
    c.lineTo(x + 45, 30);
    c.stroke();
    c.fillText(text, x + 60, 31);
  }
  key(22, colors.bridge, "Bridge / ramp", 9);
  key(294, colors.tunnel, "Tunnel", 9, [12, 5]);
  if (scale >= 0.45) key(478, colors.foot, "Footbridge", 5);
  c.restore();
}
