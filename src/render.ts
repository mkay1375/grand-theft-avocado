import { assetUrl } from "./assets";
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { HDRCubeTexture } from "@babylonjs/core/Materials/Textures/hdrCubeTexture";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/loaders/glTF/2.0/glTFLoader";
import "@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_clearcoat";
import { ReflectionProbe } from "@babylonjs/core/Probes/reflectionProbe";
import { ImageProcessingPostProcess } from "@babylonjs/core/PostProcesses/imageProcessingPostProcess";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import "@babylonjs/core/Rendering/prePassRendererSceneComponent";
import "@babylonjs/core/Rendering/geometryBufferRendererSceneComponent";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import { graphics } from "./graphics";
import { horizon } from "./panorama";
import { solar, updateSolar } from "./solar";
import { smoothstep } from "./fades";

export const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
export const mobile = matchMedia("(pointer: coarse)").matches;
export const engine = new Engine(
  canvas,
  graphics.antialias,
  {
    alpha: false,
    stencil: true,
    powerPreference: "high-performance",
    // The western districts are over 20 km from the map origin. Subtract
    // the eye before projection so millimetre gaps (e.g. plates) survive.
    useLargeWorldRendering: true,
  },
  false,
);
export const scene = new Scene(engine);
scene.useRightHandedSystem = true;
const actorCenters = new WeakMap<Node, Vector3>();
export function actorBody(name: string) {
  const root = new TransformNode(name, scene);
  actorCenters.set(root, root.position);
  return root;
}
// Babylon normally tests material readiness and updates LOD records even
// for disabled actors and unused scenery batches. Keep their meshes out of
// that pass. Refill in scene order so enabling a batch takes effect at once.
const candidates = { data: [] as AbstractMesh[], length: 0 };
scene.getActiveMeshCandidates = () => {
  let count = 0;
  let previous: Node | undefined;
  let outside = false;
  // Off-camera actors still cast sun shadows on higher presets.
  const planes = !graphics.shadowSize && scene.frustumPlanes;
  for (const mesh of scene.meshes) {
    if (!mesh.isEnabled() || !mesh.isVisible) continue;
    if (planes && mesh.parent && mesh.name !== "contact") {
      // Cull the whole rig before updating every wheel, panel and bone.
      // Follow current parents as drivers and loose wheels can move between
      // roots. Contact shadows can stay on the ground far below a jumper.
      let root = mesh.parent;
      while (root.parent) root = root.parent;
      if (root !== previous) {
        previous = root;
        // Six metres covers the longest vehicle and its exhaust jets.
        const center = actorCenters.get(root);
        outside = !!center && planes.some((p) => p.dotCoordinate(center) < -6);
      }
      if (outside) continue;
    }
    candidates.data[count++] = mesh;
  }
  candidates.data.length = candidates.length = count;
  return candidates;
};
scene.skipPointerMovePicking =
  scene.skipPointerDownPicking =
  scene.skipPointerUpPicking =
    true;
export const camera = new FreeCamera("chase", new Vector3(0, 2, 6), scene);
// Give distant facade details and paint on the road more depth precision.
camera.minZ = 0.32;
camera.maxZ = 920;
let baseFov = 0;
export function resize() {
  const ratio = Math.min(
    devicePixelRatio,
    1.5,
    Math.sqrt(graphics.maxPixels / (innerWidth * innerHeight)),
  );
  engine.setSize(
    Math.round(innerWidth * ratio),
    Math.round(innerHeight * ratio),
  );
  // Keep the same haze at the edge of the visible district at every range.
  scene.fogDensity = 0.00355 * (390 / graphics.drawDistance);
  camera.fov = baseFov =
    ((59 +
      21 * Math.max(0, Math.min(1, (0.85 - innerWidth / innerHeight) / 0.4))) *
      Math.PI) /
    180;
}
let widening = 0;
export function boostCamera(dt: number, active: boolean, driving: boolean) {
  const target = active ? 0.16 : 0;
  widening += (target - widening) * (1 - Math.exp(-dt * (active ? 8 : 5)));
  if (!driving || widening < 0.0001) widening = 0;
  camera.fov = baseFov + widening;
}
resize();
window.addEventListener("resize", resize);
export const color = (hex: string) => Color3.FromHexString(hex).toLinearSpace();
scene.fogMode = Scene.FOGMODE_EXP2;
const dayFog = Color3.FromHexString(horizon);
const duskFog = Color3.FromHexString("#ffa87e");
const nightFog = Color3.FromHexString("#435075");
scene.clearColor.set(0.24, 0.51, 0.76, 1);
scene.imageProcessingConfiguration.toneMappingEnabled = true;
scene.imageProcessingConfiguration.toneMappingType =
  ImageProcessingConfiguration.TONEMAPPING_ACES;
scene.imageProcessingConfiguration.exposure = 1.18;

export const daylight = new Promise<void>((resolve, reject) => {
  scene.environmentTexture = new HDRCubeTexture(
    assetUrl("art/urban_street_04_1k.hdr"),
    scene,
    128,
    false,
    true,
    false,
    true,
    resolve,
    (msg, e) => reject(e ?? Error(msg)),
  );
});
const sunlight = new Vector3();
const daylightColor = color("#ffe7c6");
const goldenHour = color("#ff9960");
const moonlight = color("#94baff");
export const sun = new DirectionalLight(
  "sun and moon",
  solar.sun.negate(),
  scene,
);
sun.shadowFrustumSize = 86;
sun.shadowMinZ = 1;
sun.shadowMaxZ = 238;
const resolution = graphics.shadowSize;
export const shadow = resolution ? new ShadowGenerator(resolution, sun) : null;
const texel = resolution ? sun.shadowFrustumSize / resolution : 0;
if (shadow) {
  shadow.usePercentageCloserFiltering = true;
  shadow.filteringQuality =
    resolution === 1024
      ? ShadowGenerator.QUALITY_LOW
      : ShadowGenerator.QUALITY_MEDIUM;
  shadow.bias = 0.00017;
  // Offset grazing surfaces by the filter radius to keep diagonal shadow
  // bands off curved body panels. The 1024 map uses a smaller kernel.
  shadow.normalBias = texel * (resolution === 1024 ? 0.75 : 1.5);
  shadow.transparencyShadow = true;
  shadow.enableSoftTransparentShadow = true;
  // Babylon renders an explicit caster list without frustum culling. Test
  // against the sun's view, including off-camera objects that cast into it.
  const casters: AbstractMesh[] = [];
  const planes = Frustum.GetPlanes(shadow.getTransformMatrix());
  shadow.getShadowMap()!.getCustomRenderList = (_, meshes, count) => {
    if (!meshes) return null;
    Frustum.GetPlanesToRef(shadow.getTransformMatrix(), planes);
    casters.length = 0;
    for (let i = 0; i < count; i++) {
      const mesh = meshes[i];
      if (
        mesh.isEnabled() &&
        (mesh.alwaysSelectAsActiveMesh || mesh.isInFrustum(planes))
      )
        casters.push(mesh);
    }
    return casters;
  };
}
const right = new Vector3(),
  vertical = new Vector3(),
  center = new Vector3();
export function moveSun(
  x: number,
  y: number,
  z: number,
  time = 0,
  enclosure = 0,
) {
  updateSolar(time);
  const { sun: direction, day, twilight } = solar;
  const height = direction.y;
  // Share the directional light and its one shadow map. Both sources fade
  // to zero at the horizon, where the direction switches to the opposite arc.
  const lunar = height < 0;
  direction.scaleToRef(lunar ? 1 : -1, sun.direction);
  if (lunar) sun.diffuse.copyFrom(moonlight);
  else Color3.LerpToRef(daylightColor, goldenHour, twilight, sun.diffuse);
  sun.intensity = lunar
    ? 0.59 * smoothstep(-height, 0, 0.25)
    : 4.8 * smoothstep(height, 0, 0.38);
  scene.environmentIntensity = 0.15 + 1.09 * day;
  Color3.LerpToRef(nightFog, dayFog, day, scene.fogColor);
  Color3.LerpToRef(
    scene.fogColor,
    duskFog,
    twilight * smoothstep(height, -0.15, 0.04),
    scene.fogColor,
  );

  if (enclosure) {
    sun.intensity *= 1 - enclosure;
    scene.environmentIntensity +=
      (0.46 - scene.environmentIntensity) * enclosure;
    Color3.LerpToRef(scene.fogColor, nightFog, enclosure, scene.fogColor);
  }
  if (!shadow) return;
  sun.direction.scaleToRef(-118, sunlight);
  Vector3.CrossToRef(Vector3.UpReadOnly, sunlight, right);
  right.normalize();
  Vector3.CrossToRef(sunlight, right, vertical);
  vertical.normalize();
  center.set(x, y, z);
  for (const axis of [right, vertical]) {
    const offset = Vector3.Dot(center, axis);
    axis.scaleAndAddToRef(Math.round(offset / texel) * texel - offset, center);
  }
  center.addToRef(sunlight, sun.position);
}
const hdrPipeline =
  graphics.rich &&
  engine.getCaps().drawBuffersExtension &&
  engine.getCaps().textureHalfFloatRender;
if (hdrPipeline) {
  // Keep both views linear. Otherwise every probe capture toggles image
  // processing twice and Babylon invalidates materials across the whole city.
  new ImageProcessingPostProcess(
    "tone mapping",
    { size: 1, textureType: Engine.TEXTURETYPE_HALF_FLOAT },
    camera,
  );
  const ao = new SSAO2RenderingPipeline(
    "street AO",
    scene,
    { ssaoRatio: 0.5, blurRatio: 0.5 },
    [camera],
  );
  ao.textureSamples = 4;
  ao.samples = 8;
  ao.radius = 0.94;
  ao.totalStrength = 0.88;
  ao.base = 0.08;
  ao.expensiveBlur = false;
}
// Glass and mirrors reflect a local capture of the actual block. Refresh on travel,
// excluding moving actors and small details from the six extra views.
export const capture: AbstractMesh[] = [];
export const probe = graphics.rich
  ? new ReflectionProbe("street", 128, scene, true, hdrPipeline, hdrPipeline)
  : null;
if (probe) {
  probe.renderList = capture;
  probe.refreshRate = 0;
}
const lastCapture = new Vector3();
let lastX = Infinity,
  lastZ = Infinity;
export function draw(x: number, y: number, z: number) {
  // Refresh parked reflections too, at most once per 2 degrees of sky motion.
  if (
    probe &&
    (Math.hypot(lastX - x, lastZ - z) > 12 ||
      Vector3.Dot(lastCapture, solar.sun) < Math.cos(Math.PI / 90))
  ) {
    lastCapture.copyFrom(solar.sun);
    lastX = x;
    lastZ = z;
    probe.position.set(x, y + 1.3, z);
    probe.cubeTexture.resetRefreshCounter();
  }
  engine.beginFrame();
  scene.render();
  engine.endFrame();
}
export const loadModel = (file: string) =>
  LoadAssetContainerAsync(assetUrl(`art/${file}.glb`), scene);
const anisotropy = graphics.rich ? 8 : 4;
export function texture(source: HTMLCanvasElement) {
  const map = new DynamicTexture("surface", source, scene, true);
  map.wrapU = map.wrapV = Texture.WRAP_ADDRESSMODE;
  map.anisotropicFilteringLevel = anisotropy;
  map.update(false);
  return map;
}
export function surface(
  name: string,
  hex = "#ffffff",
  map?: HTMLCanvasElement,
  roughness = 0.81,
  metallic = 0,
) {
  const m = new PBRMaterial(name, scene);
  m.albedoColor = color(hex);
  m.metallic = metallic;
  m.roughness = roughness;
  if (map) m.albedoTexture = texture(map);
  return m;
}
export function mapped(name: string, tint = "#ffffff") {
  const m = surface(name, tint);
  const fetchMap = (type: string) =>
    new Texture(assetUrl(`art/${name}_${type}_1k.webp`), scene, false, false);
  m.albedoTexture = fetchMap("diff");
  m.albedoTexture.anisotropicFilteringLevel = anisotropy;
  m.bumpTexture = fetchMap("nor_gl");
  m.bumpTexture.level = 0.64;
  return m;
}
export function blend(m: PBRMaterial) {
  if (m.albedoTexture) {
    m.albedoTexture.hasAlpha = true;
    m.useAlphaFromAlbedoTexture = true;
  }
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  return m;
}
