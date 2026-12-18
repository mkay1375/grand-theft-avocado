declare const __ASSET_VERSIONS__: Record<string, string>;

const versions = import.meta.env.DEV ? null : __ASSET_VERSIONS__;

export function assetUrl(path: string) {
  if (!versions) return "./" + path;
  const version = versions[path];
  if (!version) throw Error("Missing asset version for " + path);
  return "./" + path + "?v=" + version;
}
