// Match the worker's paired downloads in synchronous simulation tests.
import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { runnerImport } from "vite";
const {
  module: { decodeFootprints, indexFootprints },
} = await runnerImport("./src/footprintData.ts");
export function footprintFixture(i, j) {
  const file = new URL(`../public/footprints/${i}_${j}.bin`, import.meta.url);
  return existsSync(file)
    ? indexFootprints(
        i,
        j,
        decodeFootprints(i, j, JSON.parse(gunzipSync(readFileSync(file)))),
      )
    : undefined;
}
