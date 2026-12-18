import { clamp } from "./city";
import { wheelPixels } from "./wheel";

export type Point = { x: number; z: number };

// Keep one transform for drawing and picking. Pointer positions are in CSS
// pixels, the canvas in drawing pixels, and the center in local metres.
export function mapViewport(
  canvas: HTMLCanvasElement,
  mark: (point: Point) => void,
  redraw: () => void,
) {
  const { width, height } = canvas;
  const center = { x: width / 2, z: height / 2 };
  let limits: number[], minimum: number;
  const view = { x: 0, z: 0, scale: 1, cursor: false };
  const world = (p: Point) => ({
    x: view.x + (p.x - center.x) / view.scale,
    z: view.z + (p.z - center.z) / view.scale,
  });
  function screen(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * width) / rect.width,
      z: ((e.clientY - rect.top) * height) / rect.height,
    };
  }
  function move(x: number, z: number, scale: number) {
    view.x = clamp(x, limits[0], limits[1]);
    view.z = clamp(z, limits[2], limits[3]);
    view.scale = scale;
    redraw();
  }
  function fit() {
    const [west, east, north, south] = limits;
    minimum = Math.min(
      (width - 112) / (east - west),
      (height - 112) / (south - north),
    );
    move((west + east) / 2, (north + south) / 2, minimum);
  }
  function show(bounds: number[], player: Point, opening: boolean) {
    const offscreen =
      Math.abs(player.x - view.x) * view.scale > center.x - 30 ||
      Math.abs(player.z - view.z) * view.scale > center.z - 30;
    const changed = bounds !== limits;
    limits = bounds;
    if (changed || (opening && offscreen)) fit();
    else redraw();
  }
  // Keep the world point under the cursor (or pinch midpoint) stationary
  // through zooms. A drag is the same operation with a scale factor of 1.
  function zoom(factor: number, from = center, to = from) {
    const anchor = world(from);
    const scale = clamp(view.scale * factor, minimum, 3);
    if (factor < 1 && scale === minimum) return fit();
    move(
      anchor.x - (to.x - center.x) / scale,
      anchor.z - (to.z - center.z) / scale,
      scale,
    );
  }
  function pick(screenPoint: Point) {
    const p = world(screenPoint);
    if (
      p.x >= limits[0] &&
      p.x <= limits[1] &&
      p.z >= limits[2] &&
      p.z <= limits[3]
    )
      mark(p);
  }

  canvas.onwheel = (e) => {
    e.preventDefault();
    const { dx, dy } = wheelPixels(e, canvas);
    if (!e.ctrlKey && !e.metaKey && Math.abs(dx) > Math.abs(dy)) {
      const rect = canvas.getBoundingClientRect();
      return move(
        view.x + (dx * width) / rect.width / view.scale,
        view.z + (dy * height) / rect.height / view.scale,
        view.scale,
      );
    }
    zoom(Math.exp(-clamp(dy, -300, 300) / 300), screen(e));
  };
  const pointers = new Map<number, PointerEvent>();
  let tap: PointerEvent | undefined;
  const distance = (a: PointerEvent, b: PointerEvent) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    tap = pointers.size ? undefined : e;
    pointers.set(e.pointerId, e);
    view.cursor = false;
    redraw();
  };
  canvas.onpointermove = (e) => {
    const previous = pointers.get(e.pointerId);
    if (!previous || (tap && distance(tap, e) < 5)) return;
    tap = undefined;
    pointers.set(e.pointerId, e);
    const from = screen(previous),
      to = screen(e);
    const other = [...pointers.values()].find((p) => p !== e);
    if (!other) return zoom(1, from, to);
    const fixed = screen(other);
    const midpoint = (p: Point) => ({
      x: (fixed.x + p.x) / 2,
      z: (fixed.z + p.z) / 2,
    });
    zoom(
      Math.max(10, distance(other, e)) /
        Math.max(10, distance(other, previous)),
      midpoint(from),
      midpoint(to),
    );
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (!pointers.delete(e.pointerId)) return;
        if (tap && e.type === "pointerup" && distance(tap, e) < 5)
          pick(screen(e));
        tap = undefined;
      };

  canvas.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 100 / view.scale;
    switch (e.key) {
      case "ArrowUp":
        move(view.x, view.z - step, view.scale);
        break;
      case "ArrowDown":
        move(view.x, view.z + step, view.scale);
        break;
      case "ArrowLeft":
        move(view.x - step, view.z, view.scale);
        break;
      case "ArrowRight":
        move(view.x + step, view.z, view.scale);
        break;
      case "+":
      case "=":
        zoom(1.5);
        break;
      case "-":
        zoom(1 / 1.5);
        break;
      case "Home":
        fit();
        break;
      case "Enter":
        if (!e.repeat) pick(center);
        break;
      default:
        return;
    }
    e.preventDefault();
    view.cursor = true;
    redraw();
  };
  canvas.onblur = () => {
    view.cursor = false;
    redraw();
  };
  function close() {
    pointers.clear();
    tap = undefined;
    view.cursor = false;
  }
  return {
    view,
    show,
    fit,
    zoom,
    close,
    locate: (p: Point) => move(p.x, p.z, Math.max(0.8, view.scale)),
  };
}
