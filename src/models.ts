import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Axis, Space } from "@babylonjs/core/Maths/math.axis";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import {
  blend,
  color,
  loadModel,
  probe,
  scene,
  shadow,
  surface,
  texture,
} from "./render";
import { Shape, type Point } from "./geometry";
import { coupeTrim, reverseLights, patrolTrim, taxiTrim } from "./carTrim";
import { carPaint, paintUVs } from "./carPaint";
import { plate, contact } from "./art";
import { suspension } from "./suspension";
import { Rollover } from "./rollover";
import { detail } from "./districts";
import { solar } from "./solar";
import { clamp } from "./city";
import { RoadSurface } from "./roadSurface";
import { preparePortraits, facialDetail, spectacles } from "./portraits";
import { playerPortrait } from "./playerPortrait";
import { tailor, jacket } from "./tailoring";

export type Pose = {
  v: number;
  a: number;
  steer: number; // centre steering angle in radians
  brake: boolean;
  handbrake?: boolean;
  distance: number;
  visibility?: number;
  time: number;
  dt: number;
  occupant: "player" | "traffic" | null;
};
export type Visual = {
  road: RoadSurface;
  body: TransformNode;
  chassis?: TransformNode;
  exhaust?: Point;
  handling?: { mass: number; power: number; grip: number; wheelbase: number };
  breakWheels?: () => void;
  updateBrokenWheels?: (dt: number) => void;
  restoreWheels?: () => void;
  resetSuspension?: () => void;
  suspension?: ReturnType<typeof suspension>;
  rollover?: Rollover;
  model: string;
  animate: (pose: Pose) => void;
};
const types = [
  // Model, name, XYZ scale, mass (kg), wheel power (kW), grip (m/s²).
  ["saloon", "SEPEHR TAXI", 0.95, 0.98, 0.94, 1480, 94, 8.5],
  ["hatch", "SHABNAM", 0.91, 0.97, 0.92, 1130, 97, 9.2],
  ["classic", "ARYA", 0.96, 1, 0.955, 1280, 74, 7.8],
  ["sport", "DARVAN S", 0.97, 1, 0.96, 1570, 235, 10.3],
  ["compact", "SABA", 0.87, 0.97, 0.833, 965, 60, 8.2],
  ["pickup", "NILOU", 1, 1, 1.02, 1790, 104, 7.6],
  ["suv", "ALBORZ", 0.97, 1, 0.96, 2130, 187, 8.4],
  ["saloon", "SEPEHR", 0.94, 1, 0.94, 1490, 129, 8.9],
  ["rear-engine-sports-coupe", "AZAR GT", 1, 1, 1, 1450, 315, 11.4],
] as const;
// Model roof heights in metres before each variant's vertical scale.
const roof: Record<(typeof types)[number][0], number> = {
  saloon: 1.5,
  hatch: 1.5,
  classic: 1.47,
  sport: 1.45,
  compact: 1.55,
  pickup: 1.9,
  suv: 1.85,
  "rear-engine-sports-coupe": 1.26,
};
const outfits = [
  "casual-woman",
  "business-man",
  "casual-man",
  "business-woman",
  "casual-man",
  "casual-woman",
  "construction-worker",
];
// Tailpipe centres before applying each vehicle's scale, in chassis axes.
const tailpipes: Record<(typeof types)[number][0], Point> = {
  saloon: [0.53, 0.34, 2.53],
  hatch: [0.42, 0.3, 2.02],
  classic: [0.55, 0.21, 2.48],
  compact: [0.55, 0.21, 2.48],
  pickup: [0.55, 0.21, 2.48],
  sport: [0.48, 0.33, 2.41],
  suv: [0.58, 0.38, 2.46],
  "rear-engine-sports-coupe": [0.116, 0.325, 2.18],
};
const assets = new Map<string, AssetContainer>();
const files = [...new Set([...types.map((t) => t[0]), ...outfits])];
export async function fetchActors(names: string[], ready?: () => void) {
  await Promise.all(
    names.map(async (name) => {
      const asset = await loadModel(name);
      if (name === "portraits") preparePortraits(asset);
      if (outfits.includes(name)) tailor(asset, name);
      assets.set(name, asset);
      ready?.();
    }),
  );
}
export const firstCast = [
  "portraits",
  "rear-engine-sports-coupe",
  "casual-man",
  "casual-woman",
  "saloon",
  "hatch",
  "classic",
  "sport",
  "business-man",
  "business-woman",
];
export const restCast = files.filter((name) => !firstCast.includes(name));

const contactMat = blend(surface("occlusion", "#ffffff", contact()));
contactMat.unlit = true;
const footMat = surface("foot shadow");
footMat.albedoTexture = contactMat.albedoTexture;
blend(footMat);
footMat.unlit = true;
footMat.alpha = 0.56;
function vehicleBody(name: string) {
  const body = new TransformNode(name, scene);
  const shade = new Shape()
    .flat(0, 0.043, 0, 3.61, 6.58)
    .mesh(contactMat, false, false, "contact");
  shade.parent = body;
  return { body, shade };
}
function instance(file: string, parent: TransformNode) {
  const model = assets
    .get(file)!
    .instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
  const root = model.rootNodes[0] as TransformNode;
  root.parent = parent;
  root.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.PI, 0);
  for (const mesh of root.getChildMeshes()) {
    mesh.receiveShadows = true;
    // The GT's inward-facing door lining casts through the outer panel.
    if (file === "rear-engine-sports-coupe" && mesh.material?.name === "Skin")
      continue;
    if (
      mesh.material &&
      !/Glass|Lens|LED|Plate|Mirror|Screens|Belt|Bolt|Spring|Disc|Wiper|Caliper|Tread|Cap|Sole|Strap/.test(
        mesh.material.name,
      )
    )
      shadow?.addShadowCaster(mesh, false);
  }
  return { root, model };
}
const playerShirt = "#232933";
let playerDriver: TransformNode | undefined;

// Only one vehicle carries the player. Move one detailed seated rig between
// cabins and leave the lightweight traffic drivers on their own seats.
function driverSeat(parent: TransformNode, index: number) {
  const seat = new TransformNode("seated driver", scene);
  seat.parent = parent;
  const coupe = index === 8;
  const pickup = index === 5;
  seat.scaling.setAll(coupe ? 0.82 : 0.88);
  seat.position.set(
    -0.365,
    coupe ? -0.32 : pickup || index === 6 ? -0.145 : -0.24,
    pickup ? -0.204 : 0.14,
  );
  const traffic = seated(seat, false);
  return (occupant: Pose["occupant"]) => {
    seat.setEnabled(!!occupant);
    if (!occupant) return;
    traffic.setEnabled(occupant === "traffic");
    if (occupant === "player") {
      playerDriver ??= seated(seat, true);
      if (playerDriver.parent !== seat) playerDriver.parent = seat;
    }
    if (playerDriver?.parent === seat)
      playerDriver.setEnabled(occupant === "player");
  };
}

function seated(seat: TransformNode, player: boolean) {
  const { root } = instance("casual-man", seat);
  if (player) {
    const close = dress(root, "casual-man", playerShirt, -1, false);
    close(true);
  }
  for (const node of root.getChildTransformNodes()) {
    const s = node.name.endsWith("_R") ? 1 : -1;
    const pose = (x: number, y = 0, z = 0) =>
      (node.rotationQuaternion = Quaternion.FromEulerAngles(x, y, z));
    if (node.name.startsWith("UpperLeg")) pose(-1.43);
    if (node.name.startsWith("LowerLeg")) pose(1.09);
    if (node.name.startsWith("Foot")) pose(-0.18);
    if (node.name.startsWith("UpperArm")) pose(-0.72, 0, s * 0.67);
    if (node.name.startsWith("LowerArm")) pose(-0.91, s * 0.58);
    if (node.name === "Spine") pose(0.11);
  }
  return root;
}
let plates: ReturnType<typeof texture>;
export function car(hex: string, index = 8, police = false): Visual {
  const [file, name, sx, sy, sz, mass, power, grip] = types[index];
  const [tx, ty, tz] = tailpipes[file];
  const { body, shade } = vehicleBody(name),
    frame = new TransformNode("rollover", scene),
    chassis = new TransformNode("suspension", scene);
  frame.parent = body;
  chassis.parent = frame;
  const { root } = instance(file, chassis);
  root.scaling.set(sx, sy, sz);
  const nodes = root.getChildTransformNodes();
  const levels = nodes.filter((n) => /^Detail[012]$/.test(n.name));
  const wheels = nodes
    .filter((n) => /^Wheel_[FR][LR]$/.test(n.name))
    .map((wheel) => {
      const level = levels.indexOf(wheel.parent as TransformNode);
      const pivot = new TransformNode("axle", scene);
      pivot.parent = frame;
      pivot.position.set(
        -wheel.position.x * sx,
        wheel.position.y * sy,
        -wheel.position.z * sz,
      );
      wheel.parent = pivot;
      wheel.position.setAll(0);
      // Scaling the body length must not turn a circular tyre into an oval.
      wheel.scaling.set(sx, sy, sy);
      wheel.rotationQuaternion = Quaternion.FromEulerAngles(
        0,
        wheel.name.endsWith("R") ? 0 : Math.PI,
        0,
      );
      const front = wheel.name.startsWith("Wheel_F");
      const corner = (front ? 0 : 2) + Number(wheel.name.endsWith("R"));
      return {
        wheel,
        pivot,
        level,
        front,
        corner,
        radius: pivot.position.y,
        spin: 0,
      };
    });

  const wheelbase =
    wheels.find((w) => !w.front)!.pivot.position.z -
    wheels.find((w) => w.front)!.pivot.position.z;
  const steeringWheel = nodes.find((n) => n.name === "Steering_Wheel");
  const steeringRest = steeringWheel?.rotationQuaternion?.clone();
  let stop: PBRMaterial | undefined;
  const paintColor = police
    ? "#eeeeeb"
    : index === 5
      ? "#1352a9"
      : index === 0
        ? "#f9b817"
        : hex;
  const paint = carPaint(
    paintColor,
    ["classic", "compact", "pickup"].includes(file),
  );
  for (const mesh of root.getChildMeshes()) {
    const m = mesh.material as PBRMaterial | null;
    if (!m) continue;
    if (m.name.startsWith("Paint")) {
      paintUVs(mesh as Mesh);
      mesh.material = paint;
    } else if (m.name === "Glass" || m.name === "Mirror") {
      if (probe) m.reflectionTexture = probe.cubeTexture;
      m.roughness = 0.09;
      if (m.name === "Glass") {
        m.alpha = 0.56;
        m.metallic = 0;
      }
    } else if (m.name === "Brake" || m.name === "LED_Red") {
      stop ??= m.clone("brake lights");
      stop.roughness = 0.25;
      stop.metallic = 0.08;
      mesh.material = stop;
    } else if (m.name === "Plate") {
      // Clear the curved hatch where the simplified panel covers the digits.
      if (file === "hatch") mesh.scaling.z = 1.005;
      plates ??= texture(plate());
      m.albedoTexture = plates;
    }
  }
  const seat = driverSeat(chassis, index);
  const reverse = reverseLights(root, file);
  const blink = police ? patrolTrim(chassis) : [];
  if (index === 0) taxiTrim(chassis);
  if (index === 8 && stop) coupeTrim(chassis, stop);
  const inverse = Quaternion.Identity(),
    surfaceRotation = Quaternion.Identity();
  const localRotation = (shade.rotationQuaternion = Quaternion.Identity());
  let coverage = 1;
  function projectShadow(clearance: number, pitch = 0, roll = 0) {
    // Keep the patch attached for pooling and fades, but cancel the car's
    // airborne pose in local space so the patch follows the road beneath.
    if (!clearance) {
      shade.position.setAll(0);
      localRotation.set(0, 0, 0, 1);
      shade.scaling.setAll(1);
      shade.visibility = coverage;
      return;
    }
    const yaw = body.rotation.y;
    Quaternion.FromEulerVectorToRef(body.rotation, inverse).conjugateInPlace();
    shade.position
      .set(0, -clearance, 0)
      .rotateByQuaternionToRef(inverse, shade.position);
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, surfaceRotation);
    inverse.multiplyToRef(surfaceRotation, localRotation);
    // Soften and spread the patch continuously, including on Low where
    // the sun shadow map is disabled. Preserve each actor's spawn fade.
    const spread = clearance / (1 + clearance);
    shade.scaling.set(1 + 0.32 * spread, 1, 1 + 0.22 * spread);
    shade.visibility = coverage * (1 - 0.83 * spread);
  }
  const road = new RoadSurface();
  const halfTrack = Math.max(
    ...wheels.map((w) => Math.abs(w.pivot.position.x)),
  );
  const rollover = new Rollover(frame, halfTrack + 0.16, (roof[file] * sy) / 2);
  const ride = suspension(
    body,
    chassis,
    wheels,
    road.height,
    projectShadow,
    rollover,
  );
  let previous = 0,
    lastLevel = -2;
  const loose: {
    wheel: TransformNode;
    pivot: TransformNode;
    rest: Quaternion;
    radius: number;
    velocity: Vector3;
    fallAxis: Vector3;
    lean: number;
    spin: number;
  }[] = [];
  function selectLevel(level: number) {
    if (level === lastLevel || loose.length) return;
    for (const node of levels) node.setEnabled(node.name === "Detail" + level);
    for (const w of wheels) w.pivot.setEnabled(w.level === level);
    lastLevel = level;
  }
  return {
    road,
    body,
    chassis,
    exhaust: [tx * sx, ty * sy, tz * sz],
    handling: { mass, power: police ? 196 : power, grip, wheelbase },
    breakWheels() {
      if (loose.length) return;
      if (lastLevel === -2) selectLevel(wheels[0].level);
      // Leave the suspension pivots in place. Only the two diagonally
      // opposite tyres in the visible model leave their axles.
      for (const { wheel, pivot, level, corner, front, radius } of wheels) {
        if (level !== lastLevel || (corner !== 0 && corner !== 3)) continue;
        const rest = wheel.rotationQuaternion!.clone();
        wheel.setParent(null);
        const axle = wheel.getDirection(Axis.X).normalize();
        const fallAxis = new Vector3(-axle.z, 0, axle.x).normalize();
        const velocity = axle.scale(3.2).addInPlace(fallAxis.scale(2.5));
        velocity.y = front ? 5.2 : 4.1;
        loose.push({
          wheel,
          pivot,
          rest,
          radius,
          velocity,
          fallAxis,
          lean: Math.asin(axle.y),
          spin: 2.5 / radius,
        });
      }
    },
    updateBrokenWheels(dt) {
      for (const part of loose) {
        if (!part.spin) continue;
        const { wheel, velocity, fallAxis, radius } = part;
        const p = wheel.position;
        velocity.y -= 14 * dt;
        velocity.scaleAndAddToRef(dt, p);
        const tilt = Math.min(1.35 * dt, Math.PI / 2 - part.lean);
        part.lean += tilt;
        wheel.rotate(Axis.X, part.spin * dt);
        wheel.rotate(fallAxis, tilt, Space.WORLD);
        // As the tyre tips onto its side the hub settles at half its width.
        const floor =
          road.height(p.x, p.z) + 0.11 + (radius - 0.11) * Math.cos(part.lean);
        if (p.y > floor) continue;
        p.y = floor;
        velocity.scaleInPlace(0.52);
        velocity.y = Math.abs(velocity.y);
        part.spin *= 0.72;
        if (velocity.y < 0.2 && !tilt) part.spin = 0;
      }
    },
    restoreWheels() {
      for (const { wheel, pivot, rest } of loose) {
        wheel.parent = pivot;
        wheel.position.setAll(0);
        wheel.scaling.set(sx, sy, sy);
        wheel.rotationQuaternion = rest;
      }
      loose.length = 0;
    },
    resetSuspension() {
      previous = 0;
      coverage = 1;
      ride.reset();
      projectShadow(0);
    },
    suspension: ride,
    rollover,
    model: police ? "PATROL" : name,
    animate({
      time,
      dt,
      v,
      brake,
      handbrake,
      steer,
      distance,
      occupant,
      visibility = 1,
    }) {
      coverage = visibility;
      selectLevel(levels.length ? Math.min(detail(distance), 2) : -1);
      const level = lastLevel;
      seat(level <= 0 ? occupant : null);
      const accel = clamp((v - previous) / dt, -21, 14);
      previous = v;
      const curvature = Math.tan(steer) / wheelbase;
      const lateral = clamp(v * v * curvature, -grip, grip);
      // The outside suspension compresses under lateral load.
      const roll =
        -lateral * (file === "suv" || file === "pickup" ? 0.0045 : 0.0028);
      ride.update(dt, accel, roll, level);

      // Ackermann steering. Each tyre traces a different circle about the
      // turn centre, including the GT's larger rear wheels. Keep LODs in sync.
      for (const w of wheels) {
        const { x } = w.pivot.position;
        const along = 1 + x * curvature;
        const across = w.front ? wheelbase * curvature : 0;
        if (!rollover.active && (w.front || !handbrake))
          w.spin -= (v * dt * Math.hypot(along, across)) / w.radius;
        if (w.level === level)
          w.pivot.rotation.set(w.spin, Math.atan2(across, along), 0);
      }
      if (steeringWheel && steeringRest)
        steeringWheel.rotationQuaternion = steeringRest.multiply(
          Quaternion.FromEulerAngles(0, 0, -steer * 10),
        );
      // Share the rear lenses with the running lights. Braking stays brighter.
      const tail = occupant ? solar.night : 0;
      stop?.emissiveColor.set(
        brake ? 4.2 : 0.12 + 0.86 * tail,
        brake ? 0.065 : 0.003 + 0.012 * tail,
        0.002,
      );
      reverse.setEnabled(!!occupant && !rollover.active && v < -0.1);
      blink.forEach((lamp, i) =>
        lamp.setEnabled(Math.sin(time * 16) > 0 === (i === 0)),
      );
    },
  };
}

// A draped scarf follows the head joint, leaving a shaped opening at the face.
function scarf(head: TransformNode, tint: string) {
  const wrap = new Shape();
  const rings = [
    [-0.191, 0.186, 0.185, 0],
    [-0.165, 0.184, 0.181, 0.008],
    [-0.13, 0.167, 0.169, 0.07],
    [-0.09, 0.132, 0.148, 0.14],
    [-0.03, 0.103, 0.13, 0.31],
    [0.006, 0.098, 0.124, 0.41],
    [0.065, 0.095, 0.124, 0.7],
    [0.124, 0.096, 0.124, 0.62],
    [0.158, 0.09, 0.109, 0.47],
    [0.18, 0.073, 0.088, 0.29],
    [0.201, 0.05, 0.059, 0.0],
    [0.213, 0.025, 0.032, 0],
    [0.217, 0.003, 0.004, 0],
  ];
  const pt = (k: number, j: number): Point => {
    const [y, rx, rz, gap] = rings[k],
      a = gap + ((Math.PI - gap) * j) / 24,
      d =
        1 +
        (0.008 + 0.041 * Math.max(0, 1 - k / 6)) * Math.sin(10 * a + k * 0.34);
    return [
      rx * Math.sin(a) * d,
      y -
        Math.max(0, 1 - k / 5) *
          (0.085 * Math.cos(a) ** 4 + 0.033 * Math.sin(a)),
      rz * Math.cos(a) * d - 0.014,
    ];
  };
  for (let k = 0; k < rings.length - 1; k++)
    for (let j = 0; j < 48; j++)
      wrap.quad(pt(k, j), pt(k, j + 1), pt(k + 1, j + 1), pt(k + 1, j), tint);
  const m = surface("scarf");
  m.backFaceCulling = false;
  wrap.mesh(m).parent = head;
}
// Close-up anatomy shares geometry across the pool. At a distance the
// source rig's lighter head and hands take over.
function closeUp(
  root: TransformNode,
  file: string,
  older: boolean,
  id: number,
) {
  const female = file.endsWith("-woman");
  const parts = root.getChildMeshes();
  const skin = parts.find((m) => m.material?.name.startsWith("Skin_")) as Mesh;
  const face = parts.find((m) => m.material?.name.startsWith("Face_"))!;
  const pigment = (skin.material as PBRMaterial).albedoColor;
  const bones = root.getChildTransformNodes();
  const head = bones.find((n) => n.name === "Head")!;
  const attach = (name: string, parent: TransformNode) => {
    const original = assets
      .get("portraits")!
      .meshes.find((m) => m.name === name) as Mesh;
    const mesh = original.clone(name, parent, true)!;
    mesh.receiveShadows = true;
    shadow?.addShadowCaster(mesh, false);
    return mesh;
  };
  const portrait = attach(female ? "woman" : older ? "older" : "adult", head);
  portrait.scaling.set(1.075, female ? 1.01 : 1.04, female ? 1.09 : 1.06);
  portrait.position.z = female ? 0.003 : 0.008;
  const complexion = surface("complexion");
  complexion.albedoTexture =
    id < 0
      ? playerPortrait(
          portrait,
          parts.find((m) => m.material?.name.startsWith("Hair_")) as Mesh,
        )
      : facialDetail(portrait, !female && !older && id % 3 === 1);
  complexion.albedoColor.set(
    pigment.r / 0.638,
    pigment.g / 0.309,
    pigment.b / 0.178,
  );
  portrait.material = complexion;
  if (older || id % 7 === 5) spectacles(portrait);
  const arms = skin.clone("forearms", skin.parent, true)!;
  // The source wrist seam is perpendicular to the forearm in bind pose.
  const positions = skin.getVerticesData("position")!,
    indices = skin.getIndices()!;
  const keep = [];
  const wrist = bones.find((n) => n.name === "Hand_L")!;
  wrist.computeWorldMatrix(true);
  const joint = wrist.getAbsolutePosition();
  const local = Vector3.TransformCoordinates(
    joint,
    root.computeWorldMatrix(true).clone().invert(),
  );
  for (let i = 0; i < indices.length; i += 3) {
    const outside = [indices[i], indices[i + 1], indices[i + 2]].every((j) => {
      const x = Math.abs(positions[j * 3]),
        y = positions[j * 3 + 1];
      return x > 0.38 && (x - local.x) * 0.643 - (y - local.y) * 0.766 > -0.001;
    });
    // Remove the original ears as the high-detail head includes them.
    const j = indices[i] * 3;
    const ear =
      Math.abs(positions[j]) > 0.053 &&
      positions[j + 1] > (female ? 1.49 : 1.57);
    if (!outside && !ear) keep.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  arms.makeGeometryUnique();
  arms.setIndices(keep);
  shadow?.addShadowCaster(arms, false);
  const left = attach("left", wrist),
    right = attach(
      "right",
      bones.find((n) => n.name === "Hand_R")!,
    );
  for (const hand of [left, right]) {
    hand.material = skin.material;
    hand.scaling.setAll(female ? 0.91 : 1.02);
    hand.position.set((hand === left ? 1 : -1) * 0.003, 0.012, 0);
  }
  return (on: boolean) => {
    for (const mesh of [portrait, left, right, arms]) mesh.setEnabled(on);
    face.setEnabled(!on);
    skin.setEnabled(!on);
  };
}

function dress(
  root: TransformNode,
  file: string,
  hex: string,
  id: number,
  older: boolean,
) {
  const suit = ["#3f4959", "#484c53", "#293349", "#514d44"][Math.abs(id) % 4];
  const complexion =
    id < 0
      ? "#ca8d76"
      : [
          "#e0ad8e",
          "#cf9270",
          "#be8261",
          "#8f563e",
          "#ba7957",
          "#d69c78",
          "#a96f51",
        ][id % 7];
  const hairColor =
    id < 0
      ? "#100f17"
      : older
        ? "#938984"
        : ["#281b16", "#34261e", "#171411", "#39251c", "#562e22"][id % 5];
  const meshes = root.getChildMeshes();
  const head = root.getChildTransformNodes().find((n) => n.name === "Head")!;
  head.position.y -= file.endsWith("-woman") ? 0.026 : 0.019;
  const covered = file.endsWith("-woman") && id % 4 !== 1;
  const skin = meshes.find((m) => m.material?.name.startsWith("Skin_"))!
    .material as PBRMaterial;
  const tint = color(complexion);
  for (const m of meshes) {
    const mat = m.material as PBRMaterial | null;
    if (!mat) continue;
    const hair = mat.name.startsWith("Hair_");
    if ((covered && hair) || mat.name.startsWith("Tie_")) {
      m.setEnabled(false);
    } else if (file === "business-man" && mat.name === "Shirt_White") {
      m.material = jacket(
        suit,
        ["#5a3553", "#782935", "#324568", "#533032"][id % 4],
      );
    } else if (mat === skin || mat.name.startsWith("Face_")) {
      // The distant face already has the source skin colour baked in.
      const copy = mat.clone(mat.name);
      if (mat === skin) copy.albedoColor = tint;
      else {
        const original = skin.albedoColor;
        copy.albedoColor.set(
          tint.r / original.r,
          tint.g / original.g,
          tint.b / original.b,
        );
      }
      m.material = copy;
    } else if (
      (hair && mat.name !== "Hair_Tie") ||
      /^(Tee|Knit|Suit)/.test(mat.name)
    ) {
      const copy = mat.clone(mat.name);
      copy.albedoColor = color(
        hair ? hairColor : mat.name.startsWith("Suit") ? suit : hex,
      );
      if (hair) copy.roughness = 0.79;
      m.material = copy;
    }
  }
  if (covered)
    scarf(head, ["#3b3d56", "#7e3842", "#203637", "#bd9363"][id % 4]);
  return closeUp(root, file, older, id);
}

export function person(hex = playerShirt, id = -1): Visual {
  const file =
    id < 0 ? "casual-man" : outfits[id < 18 ? id % 6 : id % outfits.length];
  const body = new TransformNode(file, scene);
  const { root, model } = instance(file, body);
  const older = id >= 0 && !file.endsWith("-woman") && id % 5 === 1;
  const width = id < 0 ? 1 : 0.94 + ((id * 7) % 9) * 0.034;
  root.scaling.set(width, id < 0 ? 1 : 0.935 + ((id * 5) % 8) * 0.016, width);
  const meshes = root.getChildMeshes();
  const close = dress(root, file, hex, id, older);
  const groups = model.animationGroups;
  const clips = ["Idle", "Walk", "Run"].map((key) =>
    groups.find((a) => a.name === key)!,
  );
  const trim = meshes.filter((m) =>
    /Strap|Steel|Sole|Reflective/.test(m.material?.name || ""),
  );
  // Idle has no knee or ankle tracks, so bring them back to bind pose
  // explicitly. Otherwise a raised foot stays frozen when the actor stops.
  const shins = root
    .getChildTransformNodes()
    .filter((n) => /^(Foot|LowerLeg)_/.test(n.name));
  const road = new RoadSurface();
  const ground = footContact(body, root, id < 0 ? 0 : -0.04, road);
  const rest = Quaternion.Identity();
  const hips = Vector3.Zero();
  let phase = 0.37 * (id + 1),
    previousClip = -1,
    transition = 0,
    lastTime = -1,
    heading = 0,
    turn = 0;
  return {
    road,
    body,
    model: file,
    animate({ v, a, distance, time, dt }) {
      const lod = detail(distance);
      const angle =
        lastTime < 0
          ? 0
          : Math.atan2(Math.sin(a - heading), Math.cos(a - heading));
      heading = a;
      turn += (clamp(angle / dt, -5, 5) - turn) * dt * 10;
      const moving = Math.abs(v);
      const which =
        moving > 2.55 ? 2 : moving > 0.15 || Math.abs(turn) > 0.72 ? 1 : 0;
      // One cycle covers two steps. Taller actors cover more ground.
      const speed = moving / root.scaling.y;
      phase +=
        dt *
        (which === 0
          ? 0.25
          : which === 1
            ? clamp(speed / 1.48, 0.64, 1.45)
            : clamp(speed / 3.05, 1.04, 2.1));
      if (time - lastTime < (lod === 0 ? 0 : lod === 1 ? 0.041 : 0.099)) return;
      // Blend only during clip changes. Constant smoothing shortens the
      // stride and makes planted feet slide at higher speeds.
      if (previousClip !== which) {
        transition = lastTime < 0 ? 0 : 0.16;
        previousClip = which;
      }
      const elapsed = time - lastTime;
      const mix = transition > 0 ? Math.min(1, elapsed / transition) : 1;
      transition = Math.max(0, transition - elapsed);
      lastTime = time;
      if (which === 0) {
        for (const node of shins) {
          if (node.rotationQuaternion)
            Quaternion.SlerpToRef(
              node.rotationQuaternion,
              rest,
              mix,
              node.rotationQuaternion,
            );
        }
      }
      close(lod === 0);
      for (const m of trim) m.setEnabled(lod === 0);
      const clip = clips[which];
      const frame = clip.from + (phase % 1) * (clip.to - clip.from);
      for (const track of clip.targetedAnimations) {
        const node = track.target as TransformNode;
        const key = track.animation.targetProperty;
        const value = track.animation.evaluate(frame);
        if (key === "rotationQuaternion") {
          let target = value as Quaternion;
          if (
            which === 1 &&
            /^(UpperLeg|LowerLeg|Foot)_/.test(node.name) &&
            speed < 1.12
          ) {
            target = Quaternion.Slerp(
              rest,
              target,
              Math.max(0.32, speed / 1.12),
            );
          } else if (node.name === "Head") {
            const glance =
              (which === 2 ? 0.035 : 0.26) *
              Math.sin(1.48 * time + id) *
              Math.max(0, Math.sin(time * 0.64 + id));
            target = target.multiply(
              Quaternion.FromEulerAngles(
                older ? -0.035 : 0,
                glance + turn * 0.088,
                0,
              ),
            );
          } else if (node.name === "Spine") {
            target = target.multiply(
              Quaternion.FromEulerAngles(
                older ? 0.1 : 0,
                turn * 0.051,
                0.016 * Math.sin(time * 1.8 + id) - turn * 0.013,
              ),
            );
          }
          node.rotationQuaternion ??= Quaternion.Identity();
          Quaternion.SlerpToRef(
            node.rotationQuaternion,
            target,
            mix,
            node.rotationQuaternion,
          );
        } else if (key === "position") {
          // Shift weight onto the supporting leg, or settle to one side at rest.
          const shift =
            which === 0
              ? 0.016 * Math.sin(time * 1.12 + id)
              : (which === 1 ? 0.022 : 0.011) * -Math.cos(phase * 2 * Math.PI);
          hips.copyFrom(value);
          hips.x += shift;
          Vector3.LerpToRef(node.position, hips, mix, node.position);
        }
      }
      ground(which === 2);
    },
  };
}

// Sample heel and toe through each leg in local space. Only lift a
// running pose out of the ground, preserving the airborne part of a stride.
function footContact(
  body: TransformNode,
  root: TransformNode,
  floor: number,
  road: RoadSurface,
) {
  const feet = root
    .getChildTransformNodes()
    .filter((n) => n.name.startsWith("Foot_"));
  const point = Vector3.Zero();
  const soles = feet.map((foot) => {
    const chain: TransformNode[] = [];
    let ankle = 0;
    for (let n = foot; n !== root; n = n.parent as TransformNode) {
      chain.push(n);
      ankle += n.position.y;
    }
    const shade = new Shape()
      .flat(0, 0, 0, 0.36, 0.55)
      .mesh(footMat, false, false, "contact");
    shade.parent = root.parent;
    return { ankle, chain, shade, height: 0 };
  });
  return (running: boolean) => {
    const { x, z } = body.position;
    const slope = road.incline(x, z, body.rotation.y);
    let lowest = running ? 0 : Infinity;
    for (const sole of soles) {
      const { ankle, chain, shade } = sole;
      sole.height = Infinity;
      shade.position.set(0, floor + 0.018, 0);
      for (const z of [-0.078, 0.195]) {
        point.set(0, -ankle, z);
        for (const node of chain) {
          if (node.rotationQuaternion)
            point.applyRotationQuaternionInPlace(node.rotationQuaternion);
          point.addInPlace(node.position);
        }
        // The glTF root faces back along the actor's local Z axis.
        const side = -point.x * root.scaling.x;
        const forward = point.z * root.scaling.z;
        const rise = slope.right * side + slope.forward * forward;
        sole.height = Math.min(sole.height, point.y * root.scaling.y - rise);
        shade.position.x += side * 0.5;
        shade.position.z -= forward * 0.5;
        shade.position.y += rise * 0.5;
      }
      shade.rotation.set(slope.pitch, 0, slope.roll);
      lowest = Math.min(lowest, sole.height);
    }
    root.position.y = floor - lowest;
    for (const { height, shade } of soles) {
      const strength = 1 - (height - lowest) * 5;
      shade.setEnabled(strength > 0);
      shade.scaling.setAll(Math.max(0.01, strength));
    }
  };
}
