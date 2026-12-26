import { readFootprints, indexFootprints } from "./footprintData";
import { prepare } from "./pages";

// Parsing the OSM names and building cell indexes must not block rendering.
self.onmessage = async ({ data: { i, j, url, base, retry } }) => {
  try {
    const signal = AbortSignal.timeout(15000);
    const [response, data] = await Promise.all([
      fetch(url, {
        cache: retry ? "reload" : "force-cache",
        signal,
      }),
      readFootprints(i, j, signal, base, retry),
    ]);
    if (!response.ok) throw Error("Map data unavailable");
    const tile = prepare(i, j, await response.json());
    tile.footprints = indexFootprints(i, j, data);
    self.postMessage(tile, { transfer: [tile.heights] });
  } catch {
    self.postMessage({ i, j, error: true });
  }
};
