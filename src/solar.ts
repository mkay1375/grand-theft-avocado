import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { smoothstep } from "./fades";
import { toSun } from "./panorama";

// The orbit passes through the light direction used to paint the Alborz.
// East is +X and the midday sun is above the southern horizon (+Z).
const noon = new Vector3(0, toSun[1], toSun[2]).normalize();
const hour = new URLSearchParams(location.search).get("hour");
const start =
  hour?.trim() && +hour >= 0 && +hour < 24
    ? ((+hour - 12) * Math.PI) / 12
    : Math.atan2(-toSun[0], Math.hypot(toSun[1], toSun[2]));
const period = 20 * 60;

export const solar = { sun: new Vector3(), day: 0, night: 0, twilight: 0 };

export function updateSolar(seconds: number) {
  const angle = start + (seconds / period) * 2 * Math.PI;
  noon.scaleToRef(Math.cos(angle), solar.sun);
  solar.sun.x = -Math.sin(angle);
  const height = solar.sun.y;
  solar.day = smoothstep(height, -0.15, 0.32);
  solar.night = 1 - smoothstep(height, -0.09, 0.12);
  solar.twilight =
    smoothstep(height, -0.22, 0) * (1 - smoothstep(height, 0, 0.42));
}
updateSolar(0);
