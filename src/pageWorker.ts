import { prepare } from "./pages";

// Parsing the OSM names and building cell indexes must not block rendering.
self.onmessage = async ({ data: { i, j, url } }) => {
  try {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw Error("Map data unavailable");
    const tile = prepare(i, j, await response.json());
    self.postMessage(tile, { transfer: [tile.heights] });
  } catch {
    self.postMessage({ i, j, error: true });
  }
};
