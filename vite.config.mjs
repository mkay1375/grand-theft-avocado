import { hash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { defineConfig, normalizePath } from "vite";

// Vite copies public/ as-is. Keep the existing paths for tooling and offline
// data preparation, but let each file invalidate its own browser cache entry.
export default defineConfig(({ command }) => {
  if (command !== "build") return {};
  const files = globSync(
    [
      "{art,shops,walls}/*.{glb,hdr,webp}",
      "voices/*.mp3",
      "roads.json",
      "north.json",
      "structures.json",
      "terrain.bin",
      "tehran/index.json",
      "licenses.txt",
    ],
    { cwd: "public" },
  );
  const versions = {};
  for (const file of files.map(normalizePath).sort()) {
    versions[file] = hash("sha256", readFileSync("public/" + file)).slice(
      0,
      16,
    );
  }

  // The loading screen and the download links share URLs with the game.
  function versionLinks(source) {
    return source.replace(
      /(href="\.\/|url\("\/)([^"]+)"/g,
      (match, prefix, path) =>
        versions[path] ? prefix + path + "?v=" + versions[path] + '"' : match,
    );
  }
  return {
    define: { __ASSET_VERSIONS__: JSON.stringify(versions) },
    plugins: [
      {
        name: "version-public-assets",
        enforce: "pre",
        transformIndexHtml: { order: "pre", handler: versionLinks },
        transform(source, id) {
          if (id.endsWith("/src/style.css")) return versionLinks(source);
        },
      },
    ],
  };
});
