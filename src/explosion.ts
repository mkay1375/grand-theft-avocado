import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Geometry } from "@babylonjs/core/Meshes/geometry";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { paint, random } from "./art";
import { terrain } from "./city";
import { camera, scene, texture } from "./render";
import { graphics } from "./graphics";
import vertexSource from "./explosion.vert.glsl?raw";
import fragmentSource from "./explosion.frag.glsl?raw";

const rand = random(913);
const noise = texture(
  paint(128, 128, (c) => {
    const pixels = c.createImageData(128, 128);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = rand() * 255;
      pixels.data[i + 3] = 255;
    }
    c.putImageData(pixels, 0, 0);
  }),
);

// Each quad stores its launch vector in position, its corners in UV and
// the effect type and a random seed in UV2. Only age changes per tick.
function particles() {
  const data = new VertexData();
  const positions: number[] = [],
    indices: number[] = [],
    corners: number[] = [],
    seeds: number[] = [];
  function quad(kind: number, x = 0, y = 0, z = 0) {
    const at = positions.length / 3,
      seed = rand();
    for (let i = 0; i < 4; i++) {
      positions.push(x, y, z);
      seeds.push(kind, seed);
    }
    corners.push(-1, -1, 1, -1, 1, 1, -1, 1);
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  quad(0); // Light on the road
  const puffs = graphics.rich ? 14 : 8;
  for (let i = 0; i < puffs; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i / puffs);
    quad(1, Math.cos(a) * r, 1 - r + rand() * 0.35, Math.sin(a) * r);
  }
  quad(2); // Flash
  for (let i = 0; i < (graphics.rich ? 54 : 24); i++) {
    const a = rand() * Math.PI * 2,
      speed = 5 + rand() * 14;
    quad(3, Math.cos(a) * speed, 1 + rand() * 11, Math.sin(a) * speed);
  }
  data.positions = positions;
  data.indices = indices;
  data.uvs = corners;
  data.uvs2 = seeds;
  return data;
}

const geometry = new Geometry(Geometry.RandomId(), scene, particles());
const pool = Array.from({ length: graphics.rich ? 4 : 2 }, () => {
  const material = new ShaderMaterial(
    "explosion",
    scene,
    { vertexSource, fragmentSource },
    {
      attributes: ["position", "uv", "uv2"],
      uniforms: ["worldView", "projection", "age", "slope"],
      samplers: ["noiseMap"],
      defines: scene.imageProcessingConfiguration.applyByPostProcess
        ? ["LINEAR_OUTPUT"]
        : [],
      needAlphaBlending: true,
    },
  );
  material.setTexture("noiseMap", noise);
  material.backFaceCulling = false;
  const mesh = new Mesh("explosion", scene);
  geometry.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return {
    mesh,
    material,
    age: 0,
    sound: undefined as AudioBufferSourceNode | undefined,
  };
});
let next = 0;

// Synthesize one short crack and a deeper, low-pass rumble for all wrecks.
let boom: AudioBuffer | undefined;
function play(context: AudioContext, distance: number) {
  if (!boom) {
    boom = context.createBuffer(1, 22050, 22050);
    const samples = boom.getChannelData(0);
    let low = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / boom.sampleRate,
        white = rand() * 2 - 1;
      low += (white - low) * 0.045;
      samples[i] =
        white * 0.24 * Math.exp(-32 * t) + low * 1.6 * Math.exp(-5 * t);
    }
  }
  const source = context.createBufferSource(),
    gain = context.createGain();
  source.buffer = boom;
  gain.gain.value = 0.85 / (1 + distance / 16);
  source.connect(gain).connect(context.destination);
  source.start();
  return source;
}

export function explode(
  { x, z, a }: { x: number; z: number; a: number },
  context?: AudioContext,
) {
  const slot = pool[next];
  next = (next + 1) % pool.length;
  slot.mesh.position.set(x, terrain.height(x, z), z);
  slot.mesh.rotation.y = a;
  const { right, forward } = terrain.incline(x, z, a);
  slot.material.setVector2("slope", new Vector2(right, -forward));
  slot.age = 0;
  slot.material.setFloat("age", 0);
  slot.mesh.setEnabled(true);
  slot.sound?.stop();
  slot.sound =
    context &&
    play(context, Vector3.Distance(slot.mesh.position, camera.position));
}

export function updateExplosions(dt: number) {
  for (const slot of pool) {
    if (!slot.mesh.isEnabled()) continue;
    slot.age += dt;
    if (slot.age >= 2.4) slot.mesh.setEnabled(false);
    else slot.material.setFloat("age", slot.age);
  }
}

export function silenceExplosions() {
  for (const slot of pool) {
    slot.sound?.stop();
    slot.sound = undefined;
  }
}

export function clearExplosions() {
  silenceExplosions();
  for (const slot of pool) slot.mesh.setEnabled(false);
}
