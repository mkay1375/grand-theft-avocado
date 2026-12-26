import type { FootprintGrid } from "./footprintData";
import { address, cellIndex, page, span, type Page } from "./pages";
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
  private destination?: {
    pending: Set<number>;
    done: () => void;
    fail: () => void;
  };
  private x = Infinity;
  private z = Infinity;
  private nextCheck = Infinity;
  revision = 0;

  constructor(
    private terrain: ReturnType<typeof heightField>,
    private home: Map<number, FootprintGrid>,
  ) {}

  grid(i: number, j: number) {
    const k = address(Math.floor(i / 10), Math.floor(j / 10));
    return this.home.get(k) ?? this.pages.get(k)?.footprints;
  }
  alleys(i: number, j: number) {
    return this.grid(i, j)?.alleys[cellIndex(i, j)];
  }
  private loaded(k: number) {
    return this.home.has(k) || this.pages.has(k);
  }

  // The original map is always resident, so recovery never needs a request.
  ready(x: number, z: number, r: number) {
    if (!edition) return true;
    for (let i = page(x - r); i <= page(x + r); i++)
      for (let j = page(z - r); j <= page(z + r); j++)
        if (!this.loaded(address(i, j))) return false;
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
          this.destination?.fail();
        };
      }
      this.loading.set(address(i, j), { i, j });
      const url = new URL(
        "./tehran/" + i + "_" + j + ".json?v=" + edition,
        document.baseURI,
      );
      // Do not reuse a cached error or malformed height page on retry.
      const retry = this.retry.delete(address(i, j));
      this.worker.postMessage({
        i,
        j,
        url: url.href,
        base: document.baseURI,
        retry,
      });
    }
  }
  private finish(result: Result) {
    const { i, j } = result,
      k = address(i, j);
    this.loading.delete(k);
    const travel = this.destination?.pending.has(k)
      ? this.destination
      : undefined;
    if (travel || this.distance(i, j) <= retention) {
      try {
        if ("error" in result) throw Error("Unavailable map page");
        this.terrain.install(i, j, result.heights);
        this.pages.set(k, result);
        this.revision++;
        if (travel) {
          travel.pending.delete(k);
          if (!travel.pending.size) travel.done();
        }
      } catch {
        travel?.fail();
        const when = performance.now() + 2500;
        this.retry.set(k, when);
        this.nextCheck = Math.min(when, this.nextCheck);
      }
    }
    this.pump();
  }

  private evict() {
    for (const [k, { i, j }] of this.pages)
      if (this.distance(i, j) > retention) {
        this.pages.delete(k);
        this.terrain.remove(i, j);
        this.revision++;
      }
  }

  // While paused, borrow the worker queue without moving the eviction
  // centre. The player can resume at the origin even after a failed trip.
  async preload(x: number, z: number, r: number, signal: AbortSignal) {
    signal.throwIfAborted();
    this.destination?.fail();
    this.evict();
    if (this.ready(x, z, r)) return;
    const pending = new Set<number>();
    this.queue.length = 0;
    for (let i = page(x - r); i <= page(x + r); i++)
      for (let j = page(z - r); j <= page(z + r); j++) {
        const key = address(i, j);
        if (this.loaded(key)) continue;
        pending.add(key);
        if (!this.loading.has(key)) this.queue.push({ i, j });
      }
    return new Promise<void>((resolve, reject) => {
      const done = (error?: Error) => {
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        this.destination = undefined;
        this.queue.length = 0;
        // Rebuild the normal queue at whichever position resumes play.
        this.nextCheck = 0;
        if (error) {
          this.evict();
          reject(error);
        } else resolve();
      };
      const abort = () => done(signal.reason);
      const fail = () => done(Error("Could not load streets. Try again."));
      const timeout = setTimeout(fail, 20000);
      signal.addEventListener("abort", abort, { once: true });
      this.destination = { pending, done, fail };
      try {
        this.pump();
      } catch {
        // Constructing a worker can fail synchronously.
        fail();
      }
    });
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
    this.evict();
    // Avoid downloading a whole ring of streets while parked at spawn.
    // Begin fetching well before the vehicle reaches the 800 m safety margin.
    if (Math.max(Math.abs(x), Math.abs(z)) < 650) return;
    for (let i = page(x - reach); i <= page(x + reach); i++)
      for (let j = page(z - reach); j <= page(z + reach); j++) {
        const k = address(i, j);
        if (this.loaded(k) || this.loading.has(k)) continue;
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
