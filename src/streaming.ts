import { address, page, span, type Page } from "./pages";
import { bounds } from "./region";
import { edition, playable } from "./atlas";
import type { heightField } from "./terrain";

export const inNorth = (x: number, z: number, r = 0) =>
  x - r >= bounds[0] &&
  x + r <= bounds[1] &&
  z - r >= bounds[2] &&
  z + r <= bounds[3];
export const inside = (x: number, z: number) =>
  inNorth(x, z) || playable.has(address(page(x), page(z)));
const retention = 3200;
const reach = 1900;

type Request = { i: number; j: number };
type Result = Page | (Request & { error: true });

export class Streaming {
  private pages = new Map<number, Page>();
  private loading = new Map<number, Request>();
  private retry = new Map<number, number>();
  private queue: Request[] = [];
  private worker?: Worker;
  private x = Infinity;
  private z = Infinity;
  private nextCheck = Infinity;
  revision = 0;

  constructor(private terrain: ReturnType<typeof heightField>) {}

  // The original map is always resident, so recovery never needs a request.
  ready(x: number, z: number, r: number) {
    if (!edition || inNorth(x, z, r)) return true;
    for (let i = page(x - r); i <= page(x + r); i++)
      for (let j = page(z - r); j <= page(z + r); j++)
        if (!this.pages.has(address(i, j))) return false;
    return true;
  }
  cell(i: number, j: number) {
    const a = Math.floor(i / 10),
      b = Math.floor(j / 10);
    return this.pages.get(address(a, b))?.cells[(i - a * 10) * 10 + j - b * 10];
  }
  parks(x: number, z: number) {
    const i = page(x),
      j = page(z);
    return this.pages.get(address(i, j))?.green[
      (Math.floor(x / 200) - i * 10) * 10 + Math.floor(z / 200) - j * 10
    ];
  }

  private distance(i: number, j: number) {
    return (
      Math.max(
        Math.abs((i + 0.5) * span - this.x),
        Math.abs((j + 0.5) * span - this.z),
      ) -
      span / 2
    );
  }
  // Limit concurrent fetches and discard late responses after recovery.
  private pump() {
    while (this.queue.length && this.loading.size < 3) {
      const { i, j } = this.queue.shift()!;
      if (!this.worker) {
        this.worker = new Worker(new URL("./pageWorker.ts", import.meta.url), {
          type: "module",
        });
        this.worker.onmessage = ({ data }: MessageEvent<Result>) =>
          this.finish(data);
        this.worker.onerror = (event) => {
          event?.preventDefault();
          this.worker?.terminate();
          this.worker = undefined;
          this.loading.clear();
          this.nextCheck = performance.now() + 2500;
        };
      }
      this.loading.set(address(i, j), { i, j });
      const url = new URL(
        "./tehran/" + i + "_" + j + ".json?v=" + edition,
        document.baseURI,
      );
      // Do not reuse a cached error or malformed height page on retry.
      const retry = this.retry.delete(address(i, j));
      this.worker.postMessage({ i, j, url: url.href, retry });
    }
  }
  private finish(result: Result) {
    const { i, j } = result,
      k = address(i, j);
    this.loading.delete(k);
    if (this.distance(i, j) <= retention) {
      try {
        if ("error" in result) throw Error("Unavailable map page");
        this.terrain.install(i, j, result.heights);
        this.pages.set(k, result);
        this.revision++;
      } catch {
        const when = performance.now() + 2500;
        this.retry.set(k, when);
        this.nextCheck = Math.min(when, this.nextCheck);
      }
    }
    this.pump();
  }

  update(x: number, z: number) {
    if (!edition) return;
    const now = performance.now();
    if (
      Math.abs(this.x - x) < 40 &&
      Math.abs(this.z - z) < 40 &&
      now < this.nextCheck
    )
      return;
    this.x = x;
    this.z = z;
    this.nextCheck = Infinity;
    this.queue.length = 0;
    for (const [k, { i, j }] of this.pages)
      if (this.distance(i, j) > retention) {
        this.pages.delete(k);
        this.terrain.remove(i, j);
        this.revision++;
      }
    if (inNorth(x, z, reach)) return;
    for (let i = page(x - reach); i <= page(x + reach); i++)
      for (let j = page(z - reach); j <= page(z + reach); j++) {
        const k = address(i, j);
        if (this.pages.has(k) || this.loading.has(k)) continue;
        const when = this.retry.get(k);
        if (when && when > now) this.nextCheck = Math.min(this.nextCheck, when);
        else this.queue.push({ i, j });
      }
    this.queue.sort(
      (a, b) => this.distance(a.i, a.j) - this.distance(b.i, b.j),
    );
    this.pump();
  }
}
