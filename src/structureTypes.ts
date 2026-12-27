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
  // Road class before widening a through carriageway. Routing keeps
  // the street priority it had in the original map.
  roadWidth?: number;
  // Vertical corrections in metres, equally spaced along the chord
  // (including both endpoints). The original offsets stay reproducible.
  lift?: number[];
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

// Maximum longitudinal shift per metre of lateral offset at a road
// join. The offline fitter reserves this extra reach over surface streets.
export const maxRoadSkew = 0.8;

export function deckLift(s: Span, t: number) {
  if (!s.lift) return 0;
  const at = Math.max(0, Math.min(1, t)) * (s.lift.length - 1);
  const i = Math.min(Math.floor(at), s.lift.length - 2);
  const f = at - i;
  return (1 - f) * s.lift[i] + f * s.lift[i + 1];
}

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
