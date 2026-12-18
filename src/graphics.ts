export type Quality = "auto" | "low" | "medium" | "high";
const qualityKey = "avocado.quality";
const fpsKey = "avocado.fps";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function preset(value: string | null) {
  if (
    value === "auto" ||
    value === "low" ||
    value === "medium" ||
    value === "high"
  )
    return value;
}

// A link can force a lighter renderer before WebGL starts, without changing
// this browser's saved preference.
export const quality: Quality =
  preset(new URLSearchParams(location.search).get("quality")) ??
  preset(read(qualityKey)) ??
  "auto";
export let showFps = read(fpsKey) === "true";

export function setShowFps(on: boolean) {
  showFps = on;
  try {
    localStorage.setItem(fpsKey, String(on));
  } catch {
    // Keep the toggle working for this session.
  }
}

export function restartWithQuality(next: Quality) {
  const url = new URL(location.href);
  try {
    localStorage.setItem(qualityKey, next);
    url.searchParams.delete("quality");
  } catch {
    url.searchParams.set("quality", next);
  }
  if (url.href === location.href) location.reload();
  else location.replace(url.href);
}

// Auto varies only the drawing buffer and visible scenery. GPU resources
// and antialiasing are chosen once when the engine starts.
const touchAuto = quality === "auto" && matchMedia("(pointer: coarse)").matches;
const detail = [
  { maxPixels: 450000, drawDistance: 200, lodScale: 2 },
  { maxPixels: touchAuto ? 800000 : 1000000, drawDistance: 300, lodScale: 1.3 },
  { maxPixels: 2350000, drawDistance: 390, lodScale: 1 },
];
let level = quality === "low" ? 0 : quality === "high" ? 2 : 1;
export const graphics = {
  ...detail[level],
  shadowSize: ([0, 1024, 2048] as const)[level],
  rich: level === 2,
  antialias: level !== 0,
  wind: level !== 0,
};

let slow = 0,
  fast = 0;
// One sample per second of play. A zero breaks both streaks on pause.
export function adjustQuality(fps: number) {
  if (quality !== "auto") return false;
  slow = fps > 0 && fps < 30 ? slow + 1 : 0;
  fast = fps > 55 ? fast + 1 : 0;
  if (slow >= 3 && level > 0) level--;
  else if (fast >= 6 && level < (touchAuto ? 1 : 2)) level++;
  else return false;
  slow = fast = 0;
  Object.assign(graphics, detail[level]);
  return true;
}
