import { prepare } from "./pages";

// Parsing the OSM names and building cell indexes must not block rendering.
self.onmessage = async ({ data: { i, j, url, retry } }) => {
  try {
    const response = await fetch(url, {
      cache: retry ? "reload" : "force-cache",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("Map data unavailable");
    const tile = prepare(i, j, await response.json());
    self.postMessage(tile, { transfer: [tile.heights] });
  } catch {
    self.postMessage({ i, j, error: true });
  }
};
