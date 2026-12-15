import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import R from "@dimforge/rapier3d-compat";
import { random, sky } from "./art";
import {
  city,
  asphaltOverhang,
  dist,
  roads,
  bounds,
  clamp,
  near,
  things,
  type Thing,
} from "./city";
import { car, person } from "./models";
import { touchControls } from "./mobile";
import { along, point, sidewalks, type Sidewalk } from "./sidewalks";
import { closest, network, route, type Node } from "./routes";
const el = (s: string) => document.getElementById(s)!;
const canvas = el("game") as HTMLCanvasElement;
const touchScreen = matchMedia("(pointer: coarse)").matches;
const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(59, 1, 0.08, 1700);
function resize() {
  const maxRatio = touchScreen
    ? Math.min(1.5, Math.sqrt(800_000 / (innerWidth * innerHeight)))
    : 1.5;
  const ratio = Math.min(maxRatio, devicePixelRatio);
  renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio);
  camera.aspect = innerWidth / innerHeight;
  // Give the chase camera room to look around a car in portrait.
  camera.fov = 59 + 21 * clamp((0.85 - camera.aspect) / 0.4, 0, 1);
  camera.updateProjectionMatrix();
}
resize();
window.addEventListener("resize", resize);
scene.fog = new T.FogExp2("#e9d8bd", 0.0048);
const sun = new T.DirectionalLight("#ffdfaa", 3.74);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(touchScreen ? 1024 : 2048);
Object.assign(sun.shadow.camera, {
  left: -57,
  right: 57,
  top: 57,
  bottom: -57,
  near: 1,
  far: 320,
});
sun.shadow.normalBias = 0.035;
sun.shadow.bias = -0.00015;
// Quantize in the light's image plane so static scenery always lands on
// the same shadow texels, even when the chase camera swings around.
const sunlight = new T.Vector3(-68, 51, -55).multiplyScalar(2);
const lightRight = new T.Vector3().crossVectors(sun.up, sunlight).normalize();
const lightUp = new T.Vector3().crossVectors(sunlight, lightRight).normalize();
const texel =
  (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
function moveSun(x: number, z: number) {
  const center = sun.target.position.set(x, 0, z);
  for (const axis of [lightRight, lightUp]) {
    const offset = axis.dot(center);
    center.addScaledVector(axis, Math.round(offset / texel) * texel - offset);
  }
  sun.position.addVectors(center, sunlight);
}
scene.add(sun, sun.target, new T.HemisphereLight("#c0d8ff", "#b4a694", 1.19));
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.43;
await Promise.all([
  R.init(),
  document.fonts.load("700 36px Vazirmatn", "سلام"),
  document.fonts.load("600 18px Inter"),
]);
const backdrop = sky(scene),
  stream = city(scene);
import { actorFade } from "./fades";
let arrived = 0;
const rand = random(72);
const world = new R.World({ x: 0, y: 0, z: 0 }),
  events = new R.EventQueue(true);
world.timestep = 1 / 60;
const up = (a: number) => ({
  x: 0,
  y: Math.sin(a / 2),
  z: 0,
  w: Math.cos(a / 2),
});
const vec = (x: number, z: number, y = 0) => ({ x, y, z });
const sin = Math.sin,
  cos = Math.cos;
type Actor = {
  body: T.Group;
  rb: R.RigidBody;
  c: R.Collider;
  x: number;
  z: number;
  a: number;
  v: number;
  hp: number;
  chassis?: T.Group;
  tires?: T.Group[];
  limbs?: T.Group[];
  police: boolean;
  active: boolean;
  ai: boolean;
  goal: Node;
  prev: Node;
  walk?: { path: Sidewalk; dir: number };
  panic: number;
  wait: number;
  age: number;
  fade?: ReturnType<typeof actorFade>;
};
const actors: Actor[] = [],
  hits = new Map<number, Actor | Thing>();
function spawn(
  x: number,
  z: number,
  a: number,
  model: ReturnType<typeof car> | ReturnType<typeof person>,
  ai = true,
  police = false,
) {
  const auto = "tires" in model;
  const rb = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, 0, z)
      .setRotation(up(a))
      .enabledTranslations(true, false, true)
      .lockRotations()
      .setCcdEnabled(true),
  );
  const shape = auto
    ? R.ColliderDesc.cuboid(1, 0.68, 2.25).setTranslation(0, 0.71, 0)
    : R.ColliderDesc.capsule(0.57, 0.3).setTranslation(0, 0.87, 0);
  const c = world.createCollider(
    shape
      .setMass(auto ? 1400 : 78)
      .setFriction(0.3)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),
    rb,
  );
  scene.add(model.body);
  const goal = closest(x, z);
  const actor: Actor = {
    ...model,
    rb,
    c,
    x,
    z,
    a,
    ai,
    police,
    active: true,
    goal,
    prev: goal,
    v: 0,
    panic: 0,
    wait: 0,
    age: 0,
    fade: ai ? actorFade(model.body) : undefined,
    hp: 100,
  };
  actors.push(actor);
  hits.set(c.handle, actor);
  return actor;
}
const hero = spawn(-22, 523, -0.05, car("#e52617"), false);
const player = spawn(0, 0, 0, person("#232933"), false);
let driver: Actor | null = hero;
function enable(o: Actor, on: boolean) {
  o.active = o.body.visible = on;
  o.rb.setEnabled(on);
}
enable(player, false);
function place(o: Actor, x: number, z: number, a: number) {
  o.x = x;
  o.z = z;
  o.a = a;
  o.v = 0;
  if (o.chassis) o.chassis.rotation.set(0, 0, 0);
  o.wait = 0;
  o.panic = 0;
  o.age = 0;
  o.rb.setTranslation(vec(x, z), true);
  o.rb.setRotation(up(a), true);
  o.rb.setLinvel(vec(0, 0), true);
  enable(o, true);
}
const palette = [
  "#e6a51a",
  "#efe9d9",
  "#3a5567",
  "#e7e5df",
  "#d6d5d4",
  "#2e353f",
  "#a5452c",
  "#f0b22f",
];
const cars = Array.from({ length: 14 }, (_, i) =>
  spawn(0, 0, 0, car(palette[i % 8], false, false)),
);
const cops = Array.from({ length: 5 }, () =>
  spawn(0, 0, 0, car("#edf1ea", true, false), true, true),
);
const people = Array.from({ length: 25 }, (_, i) =>
  spawn(0, 0, 0, person(palette[(i + 2) % 8])),
);
for (const o of actors.slice(2)) enable(o, false);
function assign(o: Actor, x: number, z: number, a: number) {
  place(o, x, z, a);
  o.hp = 100;
  o.ai = true;
  let n = closest(x - 19 * sin(a), z - 19 * cos(a), true);
  const dx = n.x - x,
    dz = n.z - z;
  if (-dx * sin(a) - dz * cos(a) < 2 && n.next.length) {
    o.prev = n;
    n = n.next.reduce((best, p) =>
      p.x * sin(a) + p.z * cos(a) < best.x * sin(a) + best.z * cos(a)
        ? p
        : best,
    );
  } else o.prev = closest(x + 14 * sin(a), z + 14 * cos(a), true);
  o.goal = n;
}
assign(cars[0], -17.3, 501, -0.05);
cars[0].goal = closest(-20, 471);
assign(cars[1], -30, 493, 3.09);
assign(cars[2], -24, 465, -0.05);
assign(cars[3], -34, 462, 3.09);
const paths = sidewalks(roads, asphaltOverhang, things);
function placePedestrian(o: Actor, path: Sidewalk, distance: number) {
  const { x, z } = point(path, distance);
  if (actors.some((b) => b.active && dist(b.x, b.z, x, z) < 3)) return;
  const dir = rand() < 0.5 ? -1 : 1;
  place(o, x, z, Math.atan2(-dir * path.dx, -dir * path.dz));
  o.walk = { path, dir };
  o.hp = 100;
}
// Seed both sidewalks ahead of the starting car.
for (let i = 0; i < 8; i++) {
  const target = { x: i % 2 ? -40 : -14, z: 515 - i * 5 - rand() * 3 };
  let best = 5;
  let nearest: Sidewalk | undefined;
  for (const path of paths) {
    const p = point(path, along(path, target));
    const d = dist(p.x, p.z, target.x, target.z);
    if (d < best) {
      nearest = path;
      best = d;
    }
  }
  if (nearest) placePedestrian(people[i], nearest, along(nearest, target));
}
const colliders = new Map<Thing, R.Collider>();
function loadPhysics(x: number, z: number) {
  for (const [t, c] of colliders)
    if (t.hp <= 0 || dist(t.x, t.z, x, z) > 165) {
      hits.delete(c.handle);
      world.removeCollider(c, true);
      colliders.delete(t);
    }
  for (const t of things) {
    if (
      t.hp <= 0 ||
      Math.abs(t.x - x) > 148 ||
      Math.abs(t.z - z) > 148 ||
      colliders.has(t)
    )
      continue;
    const c = world.createCollider(
      R.ColliderDesc.cuboid(t.w / 2, t.h / 2, t.d / 2)
        .setTranslation(t.x, t.h / 2, t.z)
        .setRotation(up(t.a)),
    );
    colliders.set(t, c);
    hits.set(c.handle, t);
  }
}
const falling: {
  parts: [T.InstancedMesh, number, T.Matrix4][];
  age: number;
  height: number;
}[] = [];
const wrecks: { model: T.Group; age: number; vehicle: boolean }[] = [];
const debris: { mesh: T.Mesh; v: T.Vector3; ttl: number }[] = [];
const chip = new T.BoxGeometry(),
  stone = new T.MeshStandardMaterial({ color: "#827669" }),
  spark = new T.MeshBasicMaterial({ color: "#ffbe4e" });
function burst(x: number, z: number, count: number, scale: number, y = 1) {
  for (let i = 0; i < count; i++) {
    const mesh = new T.Mesh(chip, i % 3 ? stone : spark);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar((0.2 + rand()) * scale);
    scene.add(mesh);
    debris.push({
      mesh,
      v: new T.Vector3((rand() - 0.5) * 8, rand() * 8, (rand() - 0.5) * 8),
      ttl: 1 + rand() * 2,
    });
  }
}
function fragments(dt: number) {
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i];
    f.age += dt;
    const drop = Math.min(f.height + 4, 10 * f.age * f.age);
    for (const [m, index, origin] of f.parts) {
      const transform = origin.clone();
      transform.elements[13] -= drop;
      if (drop === f.height + 4) transform.makeScale(0, 0, 0);
      m.setMatrixAt(index, transform);
      m.instanceMatrix.needsUpdate = true;
    }
    if (drop === f.height + 4) falling.splice(i, 1);
  }
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i];
    w.age += dt;
    if (w.vehicle) {
      w.model.rotation.z = Math.min(1.7, w.age * 3);
      w.model.position.y = Math.min(1, w.age * 2);
    } else {
      w.model.rotation.x = -Math.min(1.57, w.age * 5);
      w.model.position.y = Math.min(0.18, w.age);
    }
    if (w.age > 4) w.model.position.y -= (w.age - 4) * 3;
    if (w.age > 5) {
      scene.remove(w.model);
      wrecks.splice(i, 1);
    }
  }

  for (let i = debris.length - 1; i >= 0; i--) {
    const p = debris[i];
    p.ttl -= dt;
    p.v.y -= 18 * dt;
    p.mesh.position.addScaledVector(p.v, dt);
    p.mesh.rotation.x += dt * 4;
    p.mesh.rotation.y += dt * 5;
    if (p.mesh.position.y < 0.13) {
      p.mesh.position.y = 0.13;
      p.v.multiplyScalar(0.5);
      p.v.y = Math.abs(p.v.y);
    }
    if (p.ttl < 0) {
      scene.remove(p.mesh);
      debris.splice(i, 1);
    }
  }
}
const reward = 500_000;
let t = 0,
  lastCrime = -99,
  wanted = 0,
  cash = 1_250_000,
  msgUntil = 0,
  gun = 0,
  cool = 0,
  look = -0.05,
  pitch = 0.146,
  drag = false,
  paused = false,
  muted = false,
  failed = 0;
let context: AudioContext | undefined,
  motor: OscillatorNode | undefined,
  gain: GainNode | undefined;
function audio() {
  if (context || muted) return;
  context = new AudioContext();
  motor = context.createOscillator();
  gain = context.createGain();
  gain.gain.value = 0;
  motor.type = "triangle";
  motor.connect(gain);
  gain.connect(context.destination);
  motor.start();
}
function sound(freq: number, duration = 0.18) {
  if (!context || muted) return;
  const osc = context.createOscillator(),
    g = context.createGain(),
    now = context.currentTime;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.25, now + duration);
  g.gain.setValueAtTime(0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(g);
  g.connect(context.destination);
  osc.start();
  osc.stop(now + duration);
}
function message(s: string) {
  el("message").textContent = s;
  msgUntil = t + 2.6;
}
function crime(n: number) {
  lastCrime = t;
  wanted = Math.min(5, wanted + n);
  for (const p of people) if (p.active) p.panic = 6;
}
let siren: OscillatorNode | undefined, sirenGain: GainNode | undefined;
function patrolAudio(f: Actor) {
  if (!context) return;
  if (!siren || !sirenGain) {
    siren = context.createOscillator();
    sirenGain = context.createGain();
    sirenGain.gain.value = 0;
    siren.connect(sirenGain);
    sirenGain.connect(context.destination);
    siren.start();
  }
  const closest = Math.min(
    ...cops
      .filter((o) => o.active && o.ai)
      .map((o) => dist(o.x, o.z, f.x, f.z)),
  );
  sirenGain.gain.setTargetAtTime(
    muted ? 0 : 0.023 * clamp(1 - closest / 105, 0, 1),
    context.currentTime,
    0.05,
  );
  siren.frequency.setTargetAtTime(
    665 + 235 * sin(t * 5),
    context.currentTime,
    0.04,
  );
}
const keys = new Set<string>();
function recover() {
  arrived = t;
  enable(player, false);
  player.hp = 100;
  hero.hp = 100;
  if (driver && driver !== hero) {
    driver.ai = true;
    enable(driver, false);
  }
  for (const o of actors.slice(2))
    if (o.police || dist(o.x, o.z, -22, 523) < 8) enable(o, false);
  place(hero, -22, 523, -0.05);
  hero.ai = false;
  driver = hero;
  look = -0.05;
  pitch = 0.146;
  failed = 0;
  wanted = 0;
  loadPhysics(-22, 523);
  message("Shariati Street");
}
function enter() {
  if (driver) {
    const o = driver;
    if (Math.abs(o.v) > 9) {
      message("Slow down to exit");
      return;
    }
    for (const side of [-1, 1]) {
      const x = o.x + side * cos(o.a) * 1.78,
        z = o.z - side * sin(o.a) * 1.78;
      if (
        world.intersectionWithShape(
          vec(x, z, 0.9),
          up(0),
          new R.Capsule(0.56, 0.31),
        )
      )
        continue;
      o.chassis!.rotation.set(0, 0, 0);
      place(player, x, z, o.a);
      driver = null;
      look = o.a;
      pitch = 0.09;
      return;
    }
    message("Both doors blocked");
  } else {
    const o = actors
      .filter(
        (p) =>
          p.active &&
          p.hp > 0 &&
          p.tires &&
          dist(p.x, p.z, player.x, player.z) < 4.4,
      )
      .sort(
        (a, b) =>
          dist(a.x, a.z, player.x, player.z) -
          dist(b.x, b.z, player.x, player.z),
      )[0];
    if (!o) {
      message("Move closer to a car");
      return;
    }
    if (o.ai) crime(o.police ? 2 : 1);
    o.ai = false;
    driver = o;
    enable(player, false);
    look = o.a;
    pitch = 0.146;
  }
}
function damage(o: Actor | Thing, amount: number) {
  if (o.hp <= 0) return;
  o.hp = Math.max(0, o.hp - amount);
  if (o.hp > 0) return;
  if ("parts" in o) {
    updateAt = 0;
    falling.push({
      age: 0,
      height: o.h,
      parts: o.parts.map(([m, i]) => {
        const origin = new T.Matrix4();
        m.getMatrixAt(i, origin);
        return [m, i, origin];
      }),
    });
    save();
    burst(o.x, o.z, 30, o.kind === "building" ? 2 : 0.6);
  } else if (o === player || o === driver) {
    failed = t + 1.6;
    message(o === driver ? "Wrecked" : "Down");
    burst(o.x, o.z, 24, 0.4);
  } else {
    // Wrecks outlive their source actor and must not inherit its next fade.
    o.fade?.(1);
    const model = o.body.clone();
    model.getObjectByName("contact")!.visible = false;
    scene.add(model);
    wrecks.push({ model, age: 0, vehicle: !!o.tires });
    if (o.tires) burst(o.x, o.z, 18, 0.38);
    o.wait = 9;
    enable(o, false);
  }
}
const blaster = new T.Mesh(
  new T.BoxGeometry(0.115, 0.145, 0.41),
  new T.MeshStandardMaterial({ color: "#4b525b" }),
);
player.body.add(blaster);
blaster.position.set(0.303, 1.41, -0.754);
function fire() {
  if (driver || t < cool || failed) return;
  cool = t + (gun ? 0.57 : 0.19);
  crime(0.26);
  sound(gun ? 260 : 560);
  const dir = camera.getWorldDirection(new T.Vector3()),
    start = camera.position.clone().addScaledVector(dir, 3.1);
  const hit = world.castRay(
    new R.Ray(start, dir),
    125,
    true,
    undefined,
    undefined,
    player.c,
  );
  const end = start.addScaledVector(dir, hit?.timeOfImpact ?? 125);
  const beam = new T.Mesh(
    new T.BoxGeometry(0.034, 0.034, 1),
    new T.MeshBasicMaterial({ color: gun ? 0x63c7ff : 0xfdf088 }),
  );
  const pos = blaster.getWorldPosition(new T.Vector3());
  beam.position.lerpVectors(pos, end, 0.5);
  beam.scale.z = pos.distanceTo(end);
  beam.lookAt(end);
  scene.add(beam);
  setTimeout(() => {
    scene.remove(beam);
    beam.geometry.dispose();
    beam.material.dispose();
  }, 85);
  if (hit) {
    const target = hits.get(hit.collider.handle);
    if (target) {
      damage(target, gun ? 80 : 26);
      burst(end.x, end.z, 7, 0.13, end.y);
    }
  }
}
const menu = el("menu") as HTMLDialogElement;
const touch = touchControls({
  pause,
  interact: () => {
    if (!failed) enter();
  },
  swap: () => {
    if (!failed) gun = 1 - gun;
  },
  fire,
  look: turnCamera,
  audio,
});
let lookPointer: number | undefined,
  lastX = 0,
  lastY = 0;
function releaseInput() {
  keys.clear();
  touch.clear();
  lookPointer = undefined;
  drag = false;
}
function toggleSound() {
  muted = !muted;
  if (!muted) audio();
  const label = muted ? "Sound off" : "Sound on";
  el("sound").textContent = label;
  message(label);
}
function pause() {
  paused = !paused;
  releaseInput();
  if (paused) {
    overview();
    menu.showModal();
    if (gain) gain.gain.value = 0;
    if (sirenGain)
      sirenGain.gain
        .cancelScheduledValues(0)
        .setValueAtTime(0, context!.currentTime);
  } else menu.close();
}
menu.oncancel = (e) => {
  e.preventDefault();
  pause();
};
el("resume").onclick = pause;
el("recover").onclick = () => {
  pause();
  recover();
};
el("sound").onclick = toggleSound;
window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "Escape" || e.code === "KeyH") {
    e.preventDefault();
    pause();
    return;
  }
  if (paused) return;
  audio();
  keys.add(e.code);
  if (e.code === "KeyM") toggleSound();
  if (e.code === "KeyR") recover();
  if (failed) return;
  if (e.code === "KeyF") enter();
  if (e.code === "Digit1" || e.code === "Digit2")
    gun = Number(e.code === "Digit2");
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", releaseInput);
window.addEventListener("resize", releaseInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !paused) pause();
});
// Touch browsers may grant audio activation only on release.
window.addEventListener("pointerup", () => {
  if (context?.state === "suspended") void context.resume();
});
function turnCamera(dx: number, dy: number) {
  look -= dx * 0.005;
  pitch = clamp(pitch + dy * 0.003, -0.42, 0.51);
}
canvas.onpointerdown = (e) => {
  if (drag || paused) return;
  audio();
  canvas.setPointerCapture(e.pointerId);
  lookPointer = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  drag = true;
  if (!driver && e.pointerType === "mouse" && e.button === 0) fire();
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    (e) => {
      if (e.pointerId === lookPointer) {
        lookPointer = undefined;
        drag = false;
      }
    };
canvas.onpointermove = (e) => {
  if (lookPointer !== e.pointerId || paused) return;
  turnCamera(e.clientX - lastX, e.clientY - lastY);
  lastX = e.clientX;
  lastY = e.clientY;
};
const down = (key: string, button?: string) =>
  Number(keys.has(key) || (button !== undefined && touch.held(button)));
const delta = (a: number) => Math.atan2(sin(a), cos(a));
function drive(o: Actor, dt: number) {
  const throttle = down("KeyW", "gas") - down("KeyS", "brake"),
    hand = down("Space", "handbrake"),
    steer = clamp(down("KeyA") - down("KeyD") - touch.x, -1, 1);
  const v = o.rb.linvel();
  let f = -v.x * sin(o.a) - v.z * cos(o.a),
    side = v.x * cos(o.a) - v.z * sin(o.a);
  f +=
    dt *
    (throttle * (throttle * f < 0 ? 21 : 10) -
      f * 0.137 -
      0.0035 * f * Math.abs(f) -
      clamp(f, -1, 1) * (0.95 + hand * 14));
  f = clamp(f, -12, 52);
  const turn =
    (steer * dt * clamp(f / 5, -1, 1) * (1.57 + hand * 0.78)) /
    (1 + 0.024 * Math.abs(f));
  side = (side + f * turn) * Math.exp(-dt * (hand ? 2.3 : 11));
  o.a += turn;
  o.chassis!.rotation.set(
    clamp((f - o.v) * 0.08, -0.033, 0.033),
    0,
    turn * f * 0.099,
  );
  o.tires?.forEach((w) => (w.rotation.order = "YXZ"));
  if (o.tires) for (const i of [0, 2]) o.tires[i].rotation.y = steer * 0.36;
  o.v = f;
  o.rb.setLinvel(
    vec(-sin(o.a) * f + cos(o.a) * side, -cos(o.a) * f - sin(o.a) * side),
    true,
  );
  if (!drag) {
    look += delta(o.a - look) * dt * 6;
    pitch += (0.146 - pitch) * dt * 4;
  }
}
function walk(o: Actor) {
  if (touch.held("fire")) fire();
  const forward = down("KeyW") - down("KeyS") - touch.y,
    side = down("KeyD") - down("KeyA") + touch.x,
    sprint = down("ShiftLeft") || Math.hypot(touch.x, touch.y) > 0.95,
    speed = (sprint ? 7 : 3.7) / Math.max(1, Math.hypot(forward, side));
  o.a = look;
  o.v = speed * Math.hypot(forward, side);
  o.rb.setLinvel(
    vec(
      (-sin(look) * forward + cos(look) * side) * speed,
      (-cos(look) * forward - sin(look) * side) * speed,
    ),
    true,
  );
}
function populate(f: Actor) {
  const pool = network.filter((n) => {
    const d = dist(f.x, f.z, n.x, n.z);
    return d > 42 && d < 118;
  });
  const nearby = paths.filter((path) => {
    const p = point(path, along(path, f));
    return dist(p.x, p.z, f.x, f.z) < 118;
  });
  for (const o of actors.slice(2)) {
    if (o === driver) continue;
    if (!o.ai && dist(o.x, o.z, f.x, f.z) > 150) o.ai = true;
    if (!o.ai) continue;
    if (o.police && cops.indexOf(o) >= Math.ceil(wanted)) {
      if (o.active) enable(o, false);
      continue;
    }
    if (o.active && dist(o.x, o.z, f.x, f.z) < recycleDistance) continue;
    enable(o, false);
    if (o.wait > 0) continue;
    if (!o.tires) {
      for (let i = 0; i < 8 && !o.active && nearby.length; i++) {
        const path = nearby[Math.floor(rand() * nearby.length)];
        const distance = rand() * path.length;
        const { x, z } = point(path, distance);
        const d = dist(x, z, f.x, f.z);
        if (d > 42 && d < 118) placePedestrian(o, path, distance);
      }
      continue;
    }
    const valid = pool.filter((n) => n.main);
    const n = (valid.length ? valid : pool)[
      Math.floor(rand() * (valid.length || pool.length))
    ];
    if (!n) continue;
    const exits = n.traffic.length ? n.traffic : n.next;
    const m = o.police
        ? (route(n, closest(f.x, f.z))[1] ?? exits[0])
        : (exits.find((p) => p.main) ?? exits[0]),
      a = Math.atan2(n.x - m.x, n.z - m.z);
    if (actors.some((b) => b.active && dist(b.x, b.z, n.x, n.z) < 6)) continue;
    assign(o, n.x, n.z, a);
    o.prev = n;
    o.goal = m;
  }
}
function pedestrian(o: Actor, f: Actor, dt: number) {
  const walk = o.walk!,
    path = walk.path;
  const distance = along(path, o);
  const fleeing = o.panic > 0 && dist(o.x, o.z, f.x, f.z) < 20;
  if (fleeing) {
    const away = (o.x - f.x) * path.dx + (o.z - f.z) * path.dz;
    if (Math.abs(away) > 0.01) walk.dir = Math.sign(away);
  } else if (distance < 0.15) walk.dir = 1;
  else if (distance > path.length - 0.15) walk.dir = -1;
  o.panic -= dt;
  const angle = Math.atan2(-walk.dir * path.dx, -walk.dir * path.dz);
  o.a += clamp(delta(angle - o.a), -dt * 7, dt * 7);
  const remaining = walk.dir > 0 ? path.length - distance : distance;
  const speed = Math.abs(delta(angle - o.a)) > 1 ? 0 : fleeing ? 4 : 1.25;
  o.v = Math.min(speed, remaining / dt);
  const next = point(path, distance + walk.dir * o.v * dt);
  o.rb.setLinvel(vec((next.x - o.x) / dt, (next.z - o.z) / dt), true);
}
function autopilot(o: Actor, f: Actor, dt: number) {
  if (o.walk) return pedestrian(o, f, dt);
  const d = dist(o.x, o.z, f.x, f.z);
  let g = o.goal;
  const chase = o.police && d < 50;
  if (dist(o.x, o.z, g.x, g.z) < 5) {
    const exits = g.traffic.length ? g.traffic : g.next;
    const next = exits.filter((n) => n !== o.prev);
    o.prev = g;
    if (o.police && !chase)
      o.goal = route(g, closest(f.x, f.z))[1] ?? g.next[0];
    else {
      const options = next.length ? next : exits;
      o.goal = options.reduce((best, n) => {
        const cost = (p: Node) =>
          Math.abs(delta(Math.atan2(g.x - p.x, g.z - p.z) - o.a)) +
          (!p.main ? 2 : 0);
        return cost(n) < cost(best) ? n : best;
      });
    }
    g = o.goal;
  }
  const target = chase ? f : g;
  const goalAngle = Math.atan2(o.x - target.x, o.z - target.z);
  o.a += clamp(delta(goalAngle - o.a), -dt * 2.45, dt * 2.45);
  const free =
    o.police ||
    !actors.some(
      (b) =>
        b !== o &&
        b.active &&
        dist(o.x - 4.8 * sin(o.a), o.z - 4.8 * cos(o.a), b.x, b.z) < 3,
    );
  const speed = o.police ? 14 + Math.ceil(wanted) * 2 : free ? 8.8 : 0;
  o.v += clamp(speed - o.v, -dt * 13, dt * 6);
  o.rb.setLinvel(vec(-sin(o.a) * o.v, -cos(o.a) * o.v), true);
  if (o.police && d < 5.5 && !failed) {
    damage(f, dt * 12);
    lastCrime = t;
  }
}
const recycleDistance = 145;
let updateAt = 0;
function step(dt: number) {
  t += dt;
  if (failed && t > failed) recover();
  const f = driver ?? player;
  if (wanted > 0 && t - lastCrime > 9) wanted = Math.max(0, wanted - dt * 0.42);
  if (t > updateAt) {
    updateAt = t + 0.38;
    loadPhysics(f.x, f.z);
    populate(f);
  }
  for (const o of actors) {
    o.wait -= dt;
    if (!o.active) continue;
    if (o === f && !failed) {
      if (driver) drive(o, dt);
      else walk(o);
    } else if (o.ai) autopilot(o, f, dt);
    else {
      o.v *= 0.94;
      o.rb.setLinvel(vec(-sin(o.a) * o.v, -cos(o.a) * o.v), true);
    }
    o.rb.setRotation(up(o.a), true);
  }
  world.step(events);
  events.drainCollisionEvents((a, b, begin) => {
    if (!begin) return;
    const p = hits.get(a),
      q = hits.get(b),
      other = p === f ? q : q === f ? p : null;
    // Separate pedestrians meeting head-on before they get stuck together.
    if (p && q && "walk" in p && "walk" in q && p.walk && q.walk) {
      p.walk.dir *= -1;
      q.walk.dir *= -1;
    }
    if (!other || failed) return;
    if (Math.abs(f.v) < 1 && !("police" in other && other.police)) return;
    const impact =
      Math.abs(f.v) + ("rb" in other ? Math.abs(other.v) * 0.55 : 0);
    if (impact < 4.5) return;
    damage(f, impact * 0.61);
    damage(other, impact * 3.2);
    if ("rb" in other && !other.police) crime(other.tires ? 0.5 : 1);
    else if ("kind" in other && other.hp === 0) crime(0.5);
    burst(
      f.x + clamp(other.x - f.x, -2, 2),
      f.z + clamp(other.z - f.z, -2, 2),
      8,
      0.12,
    );
    sound(126);
  });
  for (const o of actors)
    if (o.active) {
      const { x, z } = o.rb.translation();
      o.x = x;
      o.z = z;
      if (o.walk) {
        // A vehicle can push a dynamic body off its sidewalk in one step.
        const path = o.walk.path;
        const p = point(path, along(path, o));
        if (dist(x, z, p.x, p.z) > 0.16) {
          o.x = p.x;
          o.z = p.z;
          o.rb.setTranslation(vec(o.x, o.z), true);
        }
      }
      if (
        o === f &&
        (x < bounds[0] || x > bounds[1] || z < bounds[2] || z > bounds[3])
      ) {
        place(
          o,
          clamp(x, bounds[0] + 3, bounds[1] - 3),
          clamp(z, bounds[2] + 3, bounds[3] - 3),
          o.a + Math.PI,
        );
        look = o.a;
        message("District boundary");
      }
      o.body.position.set(o.x, 0, o.z);
      if (o.fade) {
        o.age += dt;
        const distance = dist(o.x, o.z, f.x, f.z);
        const visibility = Math.min(
          T.MathUtils.smoothstep(o.age, 0, 0.65),
          1 - T.MathUtils.smoothstep(distance, 122, recycleDistance),
        );
        o.fade(o.ai ? visibility : 1);
      }
      o.body.rotation.y = o.a;
      if (o.police)
        for (const lamp of o.chassis!.children)
          if (lamp.name === "red" || lamp.name === "blue")
            lamp.visible = (lamp.name === "red") === sin(t * 16) > 0;
      o.tires?.forEach((w) => (w.rotation.x -= (o.v * dt) / 0.36));
      o.limbs?.forEach(
        (w, i) =>
          (w.rotation.x =
            o === player && i === 3
              ? 1.57
              : Math.sin(t * 9) *
                Math.min(1, Math.abs(o.v) * 0.33) *
                ([1, 2].includes(i) ? 1 : -1)),
      );
    }
  fragments(dt);
}
const stops: [string, number, number][] = [
  ["Tajrish Square", -450, -201],
  ["Valiasr Street", -969, -113],
  ["Darband Street", -40, -368],
  ["Shariati Street", -22, 523],
];
let stage = 0,
  path: Node[] = [],
  nextRoute = 0,
  street = "Shariati Street";
const saveKey = "avocado.tehran.v1";
function save() {
  try {
    localStorage.setItem(
      saveKey,
      JSON.stringify({
        cash,
        currency: "IRR",
        stage,
        broken: things.flatMap((o, i) => (o.hp <= 0 ? [i] : [])),
      }),
    );
  } catch {
    /* Private browsing may disable persistence. */
  }
}
try {
  const progress = JSON.parse(localStorage.getItem(saveKey) ?? "null");
  if (
    progress &&
    stops[progress.stage] &&
    Number.isFinite(progress.cash) &&
    Array.isArray(progress.broken)
  ) {
    stage = progress.stage;
    // Older saves used 1,250 starting units and a 500-unit reward.
    const legacy = progress.currency === undefined;
    cash = legacy ? progress.cash * 1000 : progress.cash;
    for (const i of progress.broken) {
      const o = things[i];
      if (!o) continue;
      o.hp = 0;
      for (const [mesh, index] of o.parts) {
        mesh.setMatrixAt(index, new T.Matrix4().makeScale(0, 0, 0));
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (legacy) save();
  }
} catch {
  /* Ignore incomplete saves. */
}
el("reset").onclick = () => {
  try {
    localStorage.removeItem(saveKey);
  } catch {}
  location.reload();
};
function rials(amount: number) {
  return amount.toLocaleString("en-US") + " IRR";
}
function updateBalance() {
  el("cash").textContent = rials(cash);
  el("task").textContent = "Reach " + stops[stage][0] + " for " + rials(reward);
}
updateBalance();
const goal = () => closest(stops[stage][1], stops[stage][2], true);
function navigate(f: Actor) {
  const g = goal();
  path = route(closest(f.x, f.z), g);
  let min = Infinity;
  for (const r of roads) {
    if (Math.abs(r[0] - f.x) > 210 || Math.abs(r[1] - f.z) > 210) continue;
    const d = near(f.x, f.z, r);
    if (d < min && r[5]) {
      street = r[5];
      min = d;
    }
  }
  if (dist(g.x, g.z, f.x, f.z) < 19) {
    cash += reward;
    stage = (stage + 1) % stops.length;
    save();
    updateBalance();
    message("Earned " + rials(reward) + " • Next stop " + stops[stage][0]);
    sound(900);
  }
  el("street").innerHTML = "";
  el("street").append(street, " ");
  const district = document.createElement("small");
  district.textContent = " / TEHRAN";
  el("street").append(district);
  nextRoute = t + 0.5;
}
const map = el("map") as HTMLCanvasElement,
  ctx = map.getContext("2d")!;
function radar(f: Actor) {
  const c = ctx;
  c.fillStyle = "#192025eb";
  c.fillRect(0, 0, 460, 300);
  c.save();
  c.translate(230, 185);
  c.scale(1.47, 1.47);
  c.rotate(look);
  c.translate(-f.x, -f.z);
  c.lineJoin = c.lineCap = "round";
  for (const w of [7, 10, 12]) {
    c.beginPath();
    for (const [x, z, u, v, width] of roads) {
      if (width !== w || Math.abs(x - f.x) > 350 || Math.abs(z - f.z) > 350)
        continue;
      c.moveTo(x, z);
      c.lineTo(u, v);
    }
    c.strokeStyle = w === 7 ? "#596368" : "#889398";
    c.lineWidth = w * 0.85;
    c.stroke();
  }
  c.beginPath();
  c.moveTo(f.x, f.z);
  for (const n of path) c.lineTo(n.x, n.z);
  c.lineWidth = 5;
  c.strokeStyle = "#ffcb32";
  c.stroke();
  const g = path.at(-1);
  if (g) {
    c.fillStyle = "#ffcb32";
    c.fillRect(g.x - 6, g.z - 6, 12, 12);
  }
  for (const o of cops)
    if (o.active && o.ai) {
      c.fillStyle = "#ff5049";
      c.beginPath();
      c.arc(o.x, o.z, 5, 0, 7);
      c.fill();
    }
  c.restore();
  c.fillStyle = "white";
  c.strokeStyle = "#11191b";
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(230, 162);
  c.lineTo(247, 201);
  c.lineTo(230, 194);
  c.lineTo(213, 201);
  c.closePath();
  c.stroke();
  c.fill();
  c.beginPath();
  const nx = 230 + 199 * sin(look),
    nz = 150 - 118 * cos(look);
  c.arc(nx, nz, 20, 0, 7);
  c.fillStyle = "#11181e";
  c.fill();
  c.font = "600 22px Inter";
  c.fillStyle = "white";
  c.textAlign = "center";
  c.fillText("N", nx, nz + 8);
}
function overview() {
  const c = (el("overview") as HTMLCanvasElement).getContext("2d")!;
  const f = driver ?? player;
  c.fillStyle = "#192025";
  c.fillRect(0, 0, 1000, 1000);
  c.save();
  c.translate(655, 397);
  c.scale(0.37, 0.37);
  c.lineJoin = c.lineCap = "round";
  for (const w of [7, 10, 12]) {
    c.beginPath();
    for (const [x, z, u, v, width] of roads)
      if (width === w) {
        c.moveTo(x, z);
        c.lineTo(u, v);
      }
    c.lineWidth = w === 7 ? 4 : 9;
    c.strokeStyle = w === 7 ? "#495256" : "#7b898c";
    c.stroke();
  }
  c.lineWidth = 17;
  c.strokeStyle = "#ffcb32";
  c.beginPath();
  c.moveTo(f.x, f.z);
  for (const n of path) c.lineTo(n.x, n.z);
  c.stroke();
  c.font = "600 44px Inter";
  c.lineWidth = 15;
  c.strokeStyle = "#12161c";
  for (const [i, [name, x, z]] of stops.entries()) {
    const n = closest(x, z, true);
    c.fillStyle = i === stage ? "#ffcb32" : "#f3f5f8";
    c.beginPath();
    c.arc(n.x, n.z, 22, 0, 7);
    c.fill();
    c.strokeText(name, n.x + 34, n.z - 30);
    c.fillText(name, n.x + 34, n.z - 30);
  }
  c.translate(f.x, f.z);
  c.rotate(-f.a);
  c.fillStyle = "#ccfc54";
  c.beginPath();
  c.moveTo(0, -46);
  c.lineTo(30, 34);
  c.lineTo(0, 22);
  c.lineTo(-30, 34);
  c.closePath();
  c.stroke();
  c.fill();
  c.restore();
}
const stars = Array.from({ length: 5 }, () => {
  el("stars").insertAdjacentHTML(
    "beforeend",
    '<svg viewBox="0 0 26 26"><path stroke-linejoin="round" d="M13 1.8l3.45 7 7.72 1.1-5.58 5.44 1.32 7.68L13 19.4l-6.91 3.62 1.32-7.68-5.58-5.44 7.72-1.1z"/></svg>',
  );
  return el("stars").lastElementChild!;
});
function hud(f: Actor) {
  if (t >= nextRoute) navigate(f);
  radar(f);
  if (t > msgUntil) el("message").textContent = "";
  stars.forEach((s, i) => s.classList.toggle("on", i < wanted));
  const km = Math.round(Math.abs(f.v) * 3.6),
    speed = String(km);
  el("speed").innerHTML = driver
    ? "<b>" +
      "0".repeat(Math.max(0, 3 - speed.length)) +
      "</b>" +
      speed +
      "<small>KM/H</small>"
    : "";
  el("rev").style.setProperty(
    "--pct",
    (driver ? 8 + (km % 42) * 2 : 100) + "%",
  );
  el("model").textContent = driver
    ? (driver.police ? "PATROL" : driver === hero ? "AZAR GT" : "SEDAN") +
      "   /   " +
      (f.v < -0.1 ? "R" : km === 0 ? "N" : "D" + (1 + Math.floor(km / 42)))
    : gun
      ? "02   /   NOVA"
      : "01   /   PULSE";
  el("life").style.transform = "scaleX(" + player.hp / 100 + ")";
  el("armor").style.transform =
    "scaleX(" + (driver ? driver.hp / 100 : 1) + ")";
  if (el("controls").dataset.mode !== String(!!driver)) {
    touch.setDriving(!!driver);
    el("controls").dataset.mode = String(!!driver);
    el("controls").innerHTML = driver
      ? "<kbd>WASD</kbd>Drive<kbd>Space</kbd>Brake<kbd>F</kbd>Exit<kbd>H</kbd>Controls"
      : "<kbd>WASD</kbd>Move<kbd>Click</kbd>Fire<kbd>F</kbd>Enter<kbd>H</kbd>Controls";
    el("cross").style.display = driver ? "none" : "block";
  }
  const n = path.at(-1);
  if (n) {
    const p = new T.Vector3(n.x, 2, n.z).project(camera),
      m = dist(f.x, f.z, n.x, n.z);
    const x =
      p.z > 1 ? (p.x > 0 ? 0.06 : 0.94) : clamp(0.5 + p.x * 0.5, 0.06, 0.94);
    const marker = el("objective").style;
    marker.setProperty("--target-x", x * 100 + "%");
    marker.setProperty(
      "--target-y",
      clamp(0.5 - p.y * 0.5 - 0.045, 0.23, 0.55) * 100 + "%",
    );
    el("meters").textContent =
      m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m";
  }
}
let prev = performance.now(),
  acc = 0,
  lastHud = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  if (paused) return;
  acc += dt;
  while (acc >= 1 / 60) {
    step(1 / 60);
    acc -= 1 / 60;
  }
  // Fade the world under the HUD. Controls and physics remain live.
  const reveal = Math.min(
    T.MathUtils.smoothstep(t - arrived, 0, 0.65),
    failed ? T.MathUtils.smoothstep(failed - t, 0, 0.4) : 1,
  );
  if (reveal < 1 || canvas.style.opacity)
    canvas.style.opacity = reveal === 1 ? "" : String(reveal);
  const f = driver ?? player;
  patrolAudio(f);
  if (gain && motor) {
    gain.gain.value = driver && !muted ? 0.065 : 0;
    motor.frequency.value = 44 + Math.abs(f.v) * 4;
  }
  const d = driver ? 6.96 : 3.85,
    h = driver ? 2.73 : 2.08;
  const side = driver ? 0 : 0.63;
  const offset = new T.Vector3(
    sin(look) * d + cos(look) * side,
    0,
    cos(look) * d - sin(look) * side,
  );
  const collision = world.castRay(
    new R.Ray(vec(f.x, f.z, h), offset),
    1,
    true,
    undefined,
    undefined,
    f.c,
  );
  if (collision)
    offset.multiplyScalar(Math.max(0.04, collision.timeOfImpact - 0.04));
  camera.position.set(f.x + offset.x, h, f.z + offset.z);
  camera.rotation.order = "YXZ";
  camera.rotation.set(-pitch, look, 0);
  moveSun(f.x, f.z);
  backdrop.position.x = f.x;
  backdrop.position.z = f.z;
  stream(f.x, f.z);
  renderer.render(scene, camera);
  if (t >= lastHud) {
    hud(f);
    lastHud = t + 1 / 30;
  }
}
step(1 / 60);
el("load").remove();
requestAnimationFrame(frame);
