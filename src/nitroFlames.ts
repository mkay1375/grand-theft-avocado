import { Constants } from "@babylonjs/core/Engines/constants";
import type { Visual } from "./models";
import { Shape } from "./geometry";
import { paint } from "./art";
import { blend, surface } from "./render";

// Closely spaced slices make a tapered plume with a bright core even
// when looking straight up the exhaust. Both jets share one mesh buffer.
export function nitroFlames() {
  const halo = paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#e0ffff");
    g.addColorStop(0.13, "#5beaff");
    g.addColorStop(0.28, "#0080ffce");
    g.addColorStop(0.55, "#003cff40");
    g.addColorStop(1, "#0022ff00");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const mat = blend(surface("nitro flame", "#ffffff", halo));
  mat.unlit = true;
  mat.backFaceCulling = false;
  mat.alphaMode = Constants.ALPHA_ADD;
  mat.albedoColor.set(0.36, 2.4, 5);
  const plume = new Shape();
  for (let i = 0; i < 40; i++) {
    const z = i / 40;
    const r = (0.15 + 0.18 * Math.sin(z * Math.PI)) * (1 - z);
    const y = 0.045 * z * z + 0.009 * Math.sin(24 * z);
    plume.quad([-r, y - r, z], [r, y - r, z], [r, y + r, z], [-r, y + r, z]);
    // Fade the last four vertices towards the tip.
    for (let j = plume.colors.length - 1; j >= plume.colors.length - 16; j -= 4)
      plume.colors[j] = 0.25 * (1 - z);
  }
  const left = plume.mesh(mat, false, false);
  left.hasVertexAlpha = true;
  const jets = [left, left.clone(left.name)];
  for (const jet of jets) jet.setEnabled(false);
  let current: Visual | null = null;
  return (car: Visual | null, time: number) => {
    if (car !== current) {
      current = car;
      for (const [i, jet] of jets.entries()) {
        jet.setEnabled(!!car);
        jet.parent = car?.chassis ?? null;
        if (car?.exhaust) {
          const [x, y, z] = car.exhaust;
          jet.position.set(i ? x : -x, y, z);
        }
      }
    }
    if (!car) return;
    for (const [i, jet] of jets.entries()) {
      const pulse = Math.sin(time * 48 + i * 2) + 0.5 * Math.sin(time * 81 + i);
      jet.scaling.z = 1.1 + 0.18 * pulse;
      jet.rotation.z = time * 13 + i;
    }
  };
}
