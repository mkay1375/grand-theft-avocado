import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { smoothstep } from "./fades";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Shape, type Point } from "./geometry";
import { scene, surface } from "./render";

// The barrel points down local -Z. The origin is at the centre of the grip.
function pistol(parent: TransformNode, heavy: boolean) {
  const name = heavy ? "Nova" : "Pulse";
  const tip = heavy ? -0.216 : -0.156;
  const steel = heavy ? "#b3b8bd" : "#495361";
  const dark = "#23272e";
  const grip = heavy ? "#593326" : "#303439";
  const frame = new Shape()
    .box(dark, 0, 0.045, (tip + 0.072) / 2, 0.039, 0.023, 0.038 - tip)
    .box(dark, 0, 0.013, -0.056, 0.017, 0.047, 0.009)
    .box(dark, 0, -0.008, -0.038, 0.017, 0.008, 0.04)
    .box("#777c81", 0, 0.022, -0.034, 0.008, 0.028, 0.007)
    .box("#15191c", 0, -0.072, 0.017, 0.044, 0.013, 0.063);
  // Raked grip with inset panels and a flared magazine base.
  for (const s of [-1, 1]) {
    const x = s * 0.019;
    frame.quad(
      [x, -0.067, 0.017 + s * 0.028],
      [x, -0.067, 0.017 - s * 0.028],
      [x, 0.05, -0.009 - s * 0.028],
      [x, 0.05, -0.009 + s * 0.028],
      grip,
    );
    const z = s * 0.028;
    frame.quad(
      [-x, -0.067, z + 0.017],
      [x, -0.067, z + 0.017],
      [x, 0.05, z - 0.009],
      [-x, 0.05, z - 0.009],
      dark,
    );
    for (let i = 0; i < 8; i++)
      frame.box(
        dark,
        x,
        -0.058 + i * 0.009,
        0.015 - i * 0.002,
        0.002,
        0.002,
        0.042,
      );
    frame.box("#70777d", s * 0.02, 0.043, -0.009, 0.005, 0.007, 0.029);
  }
  if (heavy) frame.box(steel, 0, 0.044, tip + 0.049, 0.043, 0.025, 0.076);
  const body = frame.mesh(surface(name, "#ffffff", undefined, 0.54, 0.22));
  body.parent = parent;
  const metal = surface(name + " steel", "#ffffff", undefined, 0.31, 0.77);
  // A dark recessed bore surrounded by a steel crown.
  const barrel = new Shape();
  const ring = (i: number, r: number, z: number): Point => [
    Math.cos((i * Math.PI) / 8) * r,
    0.077 + Math.sin((i * Math.PI) / 8) * r,
    z,
  ];
  for (let i = 0; i < 16; i++) {
    const a = ring(i, 0.012, tip),
      b = ring(i + 1, 0.012, tip);
    barrel.quad(
      a,
      b,
      ring(i + 1, 0.012, tip + 0.073),
      ring(i, 0.012, tip + 0.073),
      "#737c84",
    );
    barrel.quad(b, a, ring(i, 0.007, tip), ring(i + 1, 0.007, tip), "#b9bdbe");
    barrel.quad(
      ring(i + 1, 0.007, tip),
      ring(i, 0.007, tip),
      [0, 0.077, tip],
      [0, 0.077, tip],
      "#08090a",
    );
  }
  barrel.mesh(metal).parent = body;

  const back = 0.052,
    front = tip + 0.007,
    half = heavy ? 0.024 : 0.02;
  const slide = new Shape()
    .box(steel, 0, 0.071, (back + front) / 2, half * 2, 0.03, back - front)
    .box(
      steel,
      0,
      0.09,
      (back + front) / 2,
      half * 2 - 0.014,
      0.008,
      back - front,
    )
    .box(dark, 0, 0.098, front + 0.016, 0.008, 0.01, 0.012)
    .box("#ffd794", 0, 0.099, front + 0.023, 0.005, 0.005, 0.002)
    .box("#15191c", 0, 0.073, back, 0.025, 0.022, 0.003)
    .box("#20252b", half, 0.079, -0.037, 0.002, 0.016, 0.045);
  for (const s of [-1, 1]) {
    const x = s * half;
    // Bevels catch the street reflections as the slide cycles.
    slide.quad(
      [x, 0.086, s > 0 ? back : front],
      [x, 0.086, s > 0 ? front : back],
      [x - s * 0.007, 0.094, s > 0 ? front : back],
      [x - s * 0.007, 0.094, s > 0 ? back : front],
      steel,
    );
    slide
      .box(dark, s * 0.012, 0.099, 0.04, 0.013, 0.012, 0.014)
      .box("#e8e4cd", s * 0.011, 0.1, 0.048, 0.004, 0.004, 0.002);
    for (let i = 0; i < 7; i++)
      slide.box(dark, x, 0.072, 0.043 - i * 0.006, 0.002, 0.025, 0.0025);
    if (heavy)
      for (let i = 0; i < 4; i++)
        slide.box(
          dark,
          x,
          0.078,
          front + 0.026 + i * 0.018,
          0.002,
          0.012,
          0.011,
        );
  }
  const moving = slide.mesh(metal, true, true, name + " slide");
  moving.parent = body;
  const muzzle = new TransformNode(name + " muzzle", scene);
  muzzle.parent = body;
  muzzle.position.set(0, 0.077, tip);
  return { body, moving, muzzle };
}

function arm(nodes: TransformNode[], side: number) {
  const joint = (part: string) =>
    nodes.find((n) => n.name === part + (side > 0 ? "_R" : "_L"))!;
  const upper = joint("UpperArm"),
    lower = joint("LowerArm"),
    hand = joint("Hand");
  const a = lower.position.length(),
    b = hand.position.length();
  // Rotate the rig's diagonal bind pose onto the barrel axis.
  const bind = Quaternion.FromEulerAngles(
    -Math.PI / 2,
    Math.PI,
    (side * 40 * Math.PI) / 180,
  );
  const inverse = bind.conjugate();
  // Curve the fingers of the player's copy only, leaving the thumb free.
  const palm = hand
    .getChildMeshes()
    .find((m) => m.name === (side > 0 ? "right" : "left")) as Mesh;
  palm.makeGeometryUnique();
  const points = palm.getVerticesData("position", true)!;
  for (let i = 0; i < points.length; i += 3) {
    const p = Vector3.FromArray(points, i).applyRotationQuaternionInPlace(bind);
    const trigger = smoothstep(p.y, 0.012, 0.024);
    const reach = -p.z - (side > 0 ? 0.076 + 0.024 * trigger : 0.068);
    if (reach <= 0 || (p.x * side < -0.022 && p.y > 0.033 && -p.z < 0.112))
      continue;
    // The shared portrait already bends the fingertips inward (relaxHand).
    // Remove that displacement before wrapping the palm around the grip.
    p.x += side * 3.6 * Math.max(0, -p.z - 0.085) ** 2;
    const r = side > 0 ? 0.026 : 0.033,
      angle = reach / r;
    const radius = r + side * p.x;
    p.x = side * (radius * Math.cos(angle) - r);
    p.z += reach - radius * Math.sin(angle);
    p.applyRotationQuaternionInPlace(inverse).toArray(points, i);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(points, palm.getIndices()!, normals, {
    useRightHandedSystem: true,
  });
  palm.setVerticesData("position", points);
  palm.setVerticesData("normal", normals);

  function rotate(
    node: TransformNode,
    parent: Quaternion,
    absolute: Quaternion,
  ) {
    node.rotationQuaternion = parent.conjugate().multiply(absolute);
  }
  function pose(shoulder: Vector3, wrist: Vector3, orientation: Quaternion) {
    // Solve the elbow on the intersection of the two arm-length spheres.
    const axis = wrist.subtract(shoulder);
    const reach = Math.min(a + b - 0.001, axis.length());
    axis.normalize();
    const bend = new Vector3(side * 0.65, -1, 0).applyRotationQuaternionInPlace(
      orientation,
    );
    bend.subtractInPlace(axis.scale(Vector3.Dot(axis, bend))).normalize();
    const d = (a * a - b * b + reach * reach) / (2 * reach);
    const elbow = axis
      .scale(d)
      .addInPlace(bend.scale(Math.sqrt(Math.max(0, a * a - d * d))));
    // Swing from the aimed pose, so turning around doesn't twist the
    // shoulders through a half-turn relative to the rest of the skeleton.
    const forward = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(
      orientation,
    );
    const palmRotation = orientation.multiply(bind);
    const along = (dir: Vector3) =>
      Quaternion.FromUnitVectorsToRef(
        forward,
        dir.normalize(),
        Quaternion.Identity(),
      ).multiply(palmRotation);
    const upperRotation = along(elbow.clone());
    const lowerRotation = along(axis.scale(reach).subtractInPlace(elbow));
    rotate(
      upper,
      (upper.parent as TransformNode).absoluteRotationQuaternion,
      upperRotation,
    );
    rotate(lower, upperRotation, lowerRotation);
    rotate(hand, lowerRotation, palmRotation);
  }
  return { upper, hand, inverse, pose };
}

export function sidearms(player: TransformNode) {
  const nodes = player.getChildTransformNodes();
  const right = arm(nodes, 1),
    left = arm(nodes, -1);
  const mount = new TransformNode("grip", scene);
  mount.parent = right.hand;
  mount.rotationQuaternion = right.inverse;
  const guns = [pistol(mount, false), pistol(mount, true)];
  for (const gun of guns) gun.body.position.set(-0.027, 0, -0.078);
  guns[1].body.setEnabled(false);
  return (
    selected: number,
    yaw: number,
    pitch: number,
    kick: number,
    slide: number,
  ) => {
    const gun = guns[selected];
    guns[1 - selected].body.setEnabled(false);
    gun.body.setEnabled(true);
    gun.moving.position.z = slide;
    const orientation = Quaternion.FromEulerAngles(kick - pitch, yaw, 0);
    const shoulder = (arm: typeof right) =>
      arm.upper.computeWorldMatrix(true).getTranslation();
    const r = shoulder(right),
      l = shoulder(left);
    const centre = Vector3.Center(r, l);
    const wrist = (x: number, y: number, z: number) =>
      new Vector3(x, y, z)
        .applyRotationQuaternionInPlace(orientation)
        .addInPlace(centre);
    right.pose(r, wrist(0.142, 0.043, -0.425 + kick * 0.23), orientation);
    left.pose(l, wrist(0.077, 0.024, -0.439 + kick * 0.23), orientation);
    return gun.muzzle.computeWorldMatrix(true).getTranslation();
  };
}
