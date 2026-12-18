import { hash } from "node:crypto";
import { readFileSync } from "node:fs";

// Check browser requests against the source bytes independently of Vite.
export function expectedAsset(path) {
  const bytes = readFileSync(new URL("../public/" + path, import.meta.url));
  return path + "?v=" + hash("sha256", bytes).slice(0, 16);
}
