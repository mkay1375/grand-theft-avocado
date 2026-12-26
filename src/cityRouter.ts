import { edition } from "./atlas";
import type { Span } from "./structureTypes";
type Point = { x: number; z: number; layer: number };
let worker: Worker | undefined;
let active: Promise<Point[]> | undefined;
let latest = 0;

// Only one search can be in flight. If the player keeps moving while the
// graph downloads, skip obsolete queued positions and send the newest one.
export async function cityRoute(
  x: number,
  z: number,
  u: number,
  v: number,
  span?: Span,
): Promise<Point[]> {
  if (![x, z, u, v].every(Number.isFinite))
    throw Error("Invalid route position");
  const request = ++latest;
  if (active) {
    await active;
    if (request !== latest) return [];
  }
  const router = (worker ??= new Worker(
    new URL("./routeWorker.ts", import.meta.url),
    { type: "module" },
  ));
  active = new Promise<Point[]>((resolve, reject) => {
    router.onmessage = ({ data }: MessageEvent<Int32Array | string>) => {
      if (typeof data === "string") {
        reject(Error(data));
        return;
      }
      const path = [];
      for (let i = 0; i < data.length; i += 3)
        path.push({ x: data[i], z: data[i + 1], layer: data[i + 2] });
      resolve(path);
    };
    router.onerror = (event) => {
      event.preventDefault();
      reject(Error(event.message));
    };
    router.onmessageerror = () =>
      reject(Error("Invalid Tehran router response"));
    const url = new URL("./tehran/routes.bin?v=" + edition, document.baseURI)
      .href;
    router.postMessage({ url, x, z, u, v, span });
  });
  try {
    return await active;
  } catch (error) {
    router.terminate();
    worker = undefined;
    throw error;
  } finally {
    active = undefined;
  }
}
