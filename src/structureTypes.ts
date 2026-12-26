// Local metres. Offsets are relative to terrain at each endpoint. The
// surface interpolates between the two lifted endpoints, with a blend
// back to native terrain on approaches. Zero denotes an at-grade join.
export type StructureKind = "bridge" | "tunnel" | "ramp" | "foot";
export type Span = {
  x: number;
  z: number;
  u: number;
  v: number;
  w: number;
  name: string;
  oneWay: number;
  y0: number;
  y1: number;
  kind: StructureKind;
  // Connected non-ground endpoints share a key. A zero key joins the
  // original network at the corresponding rounded x/z coordinates.
  a: number;
  b: number;
};

// Replace the original flattened links without disturbing their indices
// (scenery generation and old saves depend on the original ordering).
export function replacements(spans: Span[]) {
  const key = (x: number, z: number, u: number, v: number) =>
    x < u || (x === u && z < v)
      ? x + "/" + z + "/" + u + "/" + v
      : u + "/" + v + "/" + x + "/" + z;
  const keys = new Set(
    spans.filter((s) => s.kind !== "foot").map((s) => key(s.x, s.z, s.u, s.v)),
  );
  return ([x, z, u, v]: import("./region").Road) => keys.has(key(x, z, u, v));
}
