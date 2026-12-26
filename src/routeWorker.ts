import { cityGraph } from "./cityGraph";

let path: ReturnType<typeof cityGraph> | undefined;
self.onmessage = async ({ data: { url, x, z, u, v, span } }) => {
  try {
    if (!path) {
      const response = await fetch(url, { signal: AbortSignal.timeout(45000) });
      if (!response.ok || !response.body)
        throw Error("Tehran routes unavailable (" + response.status + ")");
      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      path = cityGraph(await new Response(stream).arrayBuffer());
    }
    const points = path(x, z, u, v, span);
    self.postMessage(points, { transfer: [points.buffer] });
  } catch (error) {
    self.postMessage(String(error));
  }
};
