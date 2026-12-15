// Shared by the offline panorama renderer and the in-game dome.
// Give the northern ridges and low sky more of the texture's resolution.
export function azimuth(u: number) {
  const angle = (2 * u - 1) * Math.PI;
  return angle - 0.5 * Math.sin(angle);
}
export function elevation(v: number) {
  const angle = (1 - v) * Math.PI;
  return (angle - 0.5 * Math.sin(angle)) / 2;
}

export const toSun = [-0.43, 1, 0.74] as const;
export const horizon = "#efdabf";
export const skyIntensity = 4;
