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
