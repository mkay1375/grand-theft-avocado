import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Shape } from "./geometry";
import { paint } from "./art";
import { surface } from "./render";

const trim = surface("trim", "#ffffff", undefined, 0.42, 0.18);
const white = surface("reverse lights");
white.unlit = true;
white.emissiveColor.set(2, 2, 1.8);

// Lamp centres in the source models, before the body is scaled and turned.
const lamps = {
  saloon: [0.48, 0.87, -2.546],
  hatch: [0.59, 0.824, -2.002],
  classic: [0.526, 0.622, -2.46],
  sport: [0.46, 0.855, -2.406],
  compact: [0.526, 0.622, -2.46],
  pickup: [0.77, 0.756, -2.487],
  suv: [0.5, 1.087, -2.476],
  "rear-engine-sports-coupe": [0.37, 0.365, -2.118],
};

export function reverseLights(root: TransformNode, file: keyof typeof lamps) {
  const [x, y, z] = lamps[file];
  const lights = new Shape();
  for (const side of [-1, 1])
    lights.box("#ffffff", side * x, y, z, 0.115, 0.032, 0.012);
  const mesh = lights.mesh(white, false, false);
  mesh.parent = root;
  mesh.setEnabled(false);
  return mesh;
}

export function coupeTrim(chassis: TransformNode, brake: PBRMaterial) {
  // Third stop lamp at the base of the sloping rear glass.
  new Shape()
    .box("#ffffff", 0, 1.074, 1.306, 0.43, 0.019, 0.032)
    .mesh(brake, false, false).parent = chassis;
  const diffuser = new Shape()
    .box("#16181c", 0, 1.059, 1.306, 0.47, 0.037, 0.053)
    .box("#171a1e", 0, 0.224, 2.008, 0.94, 0.04, 0.154);
  for (const x of [-0.402, -0.285, 0.285, 0.402])
    diffuser.box("#292b2e", x, 0.218, 1.999, 0.017, 0.081, 0.192);
  diffuser.mesh(trim, false).parent = chassis;
  const badge = paint(512, 64, (c) => {
    c.fillStyle = "#191c22";
    c.fillRect(0, 0, 512, 64);
    c.fillStyle = "#e7eaed";
    c.font = "600 58px Inter";
    c.textAlign = "center";
    c.fillText("A   Z   A   R     G T", 256, 54);
  });
  new Shape()
    .box("#ffffff", 0, 0.675, 2.17, 0.39, 0.049, 0.012)
    .mesh(surface("Azar badge", "#ffffff", badge, 0.3, 0.5), false).parent =
    chassis;
}

const red = surface("red", "#ff1835"),
  blue = surface("blue", "#1766ff");
red.unlit = blue.unlit = true;
export function patrolTrim(chassis: TransformNode) {
  const rack = new Shape()
    .box("#1b1e22", 0, 1.486, 0, 1.19, 0.036, 0.236)
    .box("#e4e6eb", 0, 1.546, 0, 0.24, 0.084, 0.214);
  const blink = [];
  for (const side of [-1, 1]) {
    const x = side * 0.34;
    rack
      .box("#24252b", side * 0.45, 1.437, 0, 0.128, 0.084, 0.16)
      .box(side < 0 ? "#9e1121" : "#1a3b91", x, 1.546, 0, 0.45, 0.084, 0.214)
      .box("#126248", side * 0.873, 0.71, 0, 0.026, 0.166, 2.08)
      .box("#21735c", side * 0.873, 0.824, 0, 0.026, 0.018, 2.08);
    const light = new Shape();
    for (let i = -2; i <= 2; i++)
      light.box("#ffffff", x + i * 0.088, 1.546, 0, 0.081, 0.068, 0.219);
    const lamp = light.mesh(side < 0 ? red : blue, false, false);
    lamp.parent = chassis;
    blink.push(lamp);
  }
  rack.mesh(trim, false).parent = chassis;
  return blink;
}

const sign = surface(
  "taxi",
  "#ffffff",
  paint(256, 64, (c) => {
    c.fillStyle = "#ffca2a";
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#161821";
    c.font = "bold 58px sans-serif";
    c.textAlign = "center";
    c.fillText("TAXI", 128, 53);
    for (const x of [0, 224])
      for (let i = 0; i < 4; i++) c.fillRect(x + (i % 2) * 16, i * 16, 16, 16);
  }),
);
export function taxiTrim(chassis: TransformNode) {
  new Shape()
    .box("#232028", 0, 1.418, 0, 0.62, 0.054, 0.24)
    .box("#efae23", 0, 1.51, 0, 0.56, 0.132, 0.192)
    .mesh(trim, false).parent = chassis;
  const faces = new Shape();
  for (const side of [-1, 1]) {
    const x = side * 0.276,
      z = side * 0.097;
    faces.quad([-x, 1.446, z], [x, 1.446, z], [x, 1.574, z], [-x, 1.574, z]);
  }
  faces.mesh(sign, false).parent = chassis;
}
