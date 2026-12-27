import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  clearExplosions,
  explode,
  silenceExplosions,
  updateExplosions,
} from "./explosion";
import { updateBeams } from "./beams";
import { updateFragments } from "./fracture";
import {
  scene,
  camera,
  boostCamera,
  canvas,
  daylight,
  draw,
  moveSun,
  resize,
} from "./render";
import { adjustQuality, showFps } from "./graphics";
import { sidearms } from "./sidearms";
import { gunfire, groundHit } from "./gunfire";
import { nitroFlames } from "./nitroFlames";
import { Nitro, speedLimit } from "./nitro";
import { Airtime } from "./airtime";
import { Motion } from "./motion";
import { createMix, gear } from "./audio";
import { createDialogue } from "./dialogue";
import { createRadio } from "./radio";
import {
  checkpointReward as reward,
  fullRepair,
  npcHP,
  offer,
  playerHP,
  purchase,
  recoveryFee,
  regenerate,
  repairSpeed,
  respawnPrice,
  type ServiceKind,
  tomans,
  transferHP,
  useKit,
} from "./health";
import { serviceHud } from "./serviceHud";
import {
  drawServices,
  nearbyService,
  servicePoints,
  type ServicePoint,
} from "./servicePoints";
import type { Span } from "./structureTypes";
import {
  followSpan,
  sameBore,
  spansNear,
  replaced,
  distanceToSpan,
  cutGround,
} from "./structures";
import { structurePhysics } from "./structurePhysics";
import { structurePaths, drawStructures } from "./structureMap";
import { RideCamera } from "./rideCamera";
import { viewControls } from "./view";
import { wheelPixels } from "./wheel";
import { phase, progress } from "./loading";
import { createOverview } from "./overview";
import type { Point } from "./mapViewport";
import { districts } from "./districts";
import { actorFade, smoothstep } from "./fades";
import R from "@dimforge/rapier3d-compat";
import { random } from "./art";
import {
  asphaltOverhang,
  foundationDepth,
  dist,
  roads,
  clamp,
  near,
  terrain,
  things,
  type Thing,
} from "./city";
import {
  car,
  person,
  fetchActors,
  firstCast,
  restCast,
  type Visual,
} from "./models";
import { touchControls } from "./mobile";
import { along, point, sidewalks, type Sidewalk } from "./sidewalks";
import {
  traffic,
  closestConnected,
  stops,
  route as coreRoute,
  type Node,
} from "./routes";
import { cityRoute } from "./cityRouter";
import { inside, inNorth } from "./streaming";
import {
  crossings,
  type Destination,
  parkingNear,
  pharmacySpawn,
  prepareTravel,
} from "./travel";
import { blocked as blockedByLot } from "./footprintClearance";
import { inPhysicsRange, sceneryCollider } from "./sceneryPhysics";
import {
  broken,
  destroy,
  restoreDamage,
  roadsNear,
  thingsNear,
  streaming,
} from "./world";
const { closest, nearbyNodes, route } = traffic;
const el = (s: string) => document.getElementById(s)!;
const assetReady = phase(
  "Loading vehicles and scenery",
  28,
  78,
  firstCast.length + 3,
);
const cast = fetchActors(firstCast, assetReady);
const setup = Promise.all([
  R.init(),
  document.fonts.load("700 36px Vazirmatn", "سلام"),
  document.fonts.load("600 18px Inter"),
]).then(async () => {
  assetReady();
  const stream = await districts();
  assetReady();
  return stream;
});
const [stream] = await Promise.all([setup, daylight.then(assetReady), cast]);
progress(81, "Building the streets");
let arrived = 0;
const rand = random(72);
const world = new R.World({ x: 0, y: 0, z: 0 }),
  events = new R.EventQueue(true);
world.timestep = 1 / 60;
const loadStructures = structurePhysics(world);
const up = (a: number) => ({
  x: 0,
  y: Math.sin(a / 2),
  z: 0,
  w: Math.cos(a / 2),
});
const vec = (x: number, z: number, y = 0) => ({ x, y, z });
const sin = Math.sin,
  cos = Math.cos;
type Actor = Visual & {
  motion: Motion;
  steer: number;
  brake: boolean;
  rb: R.RigidBody;
  c: R.Collider;
  x: number;
  z: number;
  a: number;
  v: number;
  hp: number;
  police: boolean;
  active: boolean;
  ai: boolean;
  goal: Node;
  prev: Node;
  walk?: { path: Sidewalk; dir: number; screamed?: boolean };
  yieldToHorn?: { side: number; until: number; backing: boolean };
  panic: number;
  wait: number;
  age: number;
  fade?: ReturnType<typeof actorFade>;
};
// Rapier cuboids use half extents in metres.
const carBox = { width: 1, height: 0.68, length: 2.25, centre: 0.71 };
const actors: Actor[] = [],
  wrecks = new Set<Actor>(),
  hits = new Map<number, Actor | Thing>();
function spawn(
  x: number,
  z: number,
  a: number,
  model: Visual,
  ai = true,
  police = false,
) {
  const auto = !!model.chassis;
  const rb = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, terrain.height(x, z), z)
      .setRotation(up(a))
      .enabledTranslations(true, false, true)
      .lockRotations()
      .setCcdEnabled(true),
  );
  const shape = auto
    ? R.ColliderDesc.cuboid(
        carBox.width,
        carBox.height,
        carBox.length,
      ).setTranslation(0, carBox.centre, 0)
    : R.ColliderDesc.capsule(0.57, 0.3).setTranslation(0, 0.87, 0);
  // A pedestrian can already be touching a stopped car when it starts
  // moving. Request actual pushes too, not just the first contact.
  const forces = auto || ai ? R.ActiveEvents.CONTACT_FORCE_EVENTS : 0;
  const mass = model.handling?.mass ?? 78;
  const c = world.createCollider(
    shape
      .setMass(mass)
      // Ignore routine car contacts below 2 m/s of impulse per step.
      .setContactForceEventThreshold(auto ? (2 * mass) / world.timestep : 0)
      .setFriction(0.3)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS | forces),
    rb,
  );

  const goal = closest(x, z);
  const actor: Actor = {
    ...model,
    motion: new Motion(model.road, model.suspension),
    steer: 0,
    brake: false,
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
    hp: ai ? npcHP : playerHP,
  };
  // Rapier has already resolved X/Z. Sweep the same box along the
  // remaining vertical segment during jumps, excluding the car itself.
  model.suspension?.setSweep((from, to) => {
    const dy = to - from;
    if (!dy) return;
    const hit = world.castShape(
      c.translation(),
      c.rotation(),
      vec(0, 0, dy),
      c.shape,
      0.001,
      1,
      false,
      undefined,
      undefined,
      c,
    );
    // A grazing side contact must not become a roof or ceiling.
    if (hit && hit.normal1.y * Math.sign(dy) < -0.5)
      return from + dy * hit.time_of_impact;
  });
  model.suspension?.setTyreImpact((x, y, z, strength) => {
    if (actor === driver && !failed && strength > 0.35)
      effects.tyreDust(x, y, z, strength);
  });
  actors.push(actor);
  hits.set(c.handle, actor);
  return actor;
}
// Rapier owns the horizontal collision response. Rotate its box about the
// centre like the visible rig, allowing for the edge now supporting its weight.
function rollCollider(o: Actor) {
  const angle = o.rollover!.angle;
  const { width, height, centre } = carBox;
  const support = width * Math.abs(sin(angle)) + height * Math.abs(cos(angle));
  const rise = Math.max(0, support - height - o.suspension!.supportGap);
  o.c.setRotationWrtParent({
    x: 0,
    y: 0,
    z: sin(angle / 2),
    w: cos(angle / 2),
  });
  o.c.setTranslationWrtParent(vec(0, 0, centre + rise));
}
function carFits(x: number, z: number) {
  // New colliders enter the Rapier query index on the next physics step.
  // Check the source lots when seeding or recycling traffic in this tick.
  return !thingsNear(x, z, 25).some((lot) => blockedByLot(x, z, lot, 2.5));
}
const start = { x: -22, z: 523, a: -0.05 };
const home = carFits(start.x, start.z) ? start : (parkingNear(start) ?? start);
const hero = spawn(home.x, home.z, home.a, car("#e52617"), false);
const player = spawn(0, 0, 0, person(), false);
let driver: Actor | null = hero;
const airtime = new Airtime();
let parked = hero;
function enable(o: Actor, on: boolean) {
  o.active = on;
  o.body.setEnabled(on);
  o.rb.setEnabled(on);
}
enable(player, false);
function place(o: Actor, x: number, z: number, a: number, span?: Span) {
  if (o === driver) airtime.reset();
  // Recovery can reclaim the original car before its wreck has sunk.
  if (wrecks.has(o)) clearWreck(o);
  o.x = x;
  o.z = z;
  o.a = a;
  o.v = 0;
  o.steer = 0;
  o.brake = false;
  o.wait = 0;
  o.yieldToHorn = undefined;
  o.panic = 0;
  o.age = 0;
  // Teleports, recovery and recycling must not blend across the map.
  o.road.span = span;
  const y = o.road.height(x, z);
  o.body.position.set(x, y, z);
  o.body.rotation.y = a;
  if (o.chassis) {
    const slope = o.road.incline(x, z, a);
    o.body.rotation.x = slope.pitch;
    o.body.rotation.z = slope.roll;
  }
  o.resetSuspension?.();
  if (o.rollover) rollCollider(o);
  o.motion.remember(o.body);
  o.rb.setTranslation(vec(x, z, y), true);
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
const makeCar = (i: number) => spawn(0, 0, 0, car(palette[i % 8], i % 8));
const makePerson = (i: number) =>
  spawn(0, 0, 0, person(palette[(i + 2) % 8], i));
const cars = Array.from({ length: 4 }, (_, i) => makeCar(i));
const cops = Array.from({ length: 5 }, () =>
  spawn(0, 0, 0, car("#edf1ea", 7, true), true, true),
);
const people = Array.from({ length: 18 }, (_, i) => makePerson(i));
for (const o of actors.slice(2)) enable(o, false);
function assign(o: Actor, x: number, z: number, a: number, span?: Span) {
  if (!span && !carFits(x, z)) return false;
  if (o === parked) parked = hero;
  place(o, x, z, a, span);
  o.hp = npcHP;
  o.ai = true;
  let n = closest(x - 19 * sin(a), z - 19 * cos(a), true, false, span);
  const dx = n.x - x,
    dz = n.z - z;
  if (-dx * sin(a) - dz * cos(a) < 2 && n.next.length) {
    o.prev = n;
    n = n.next.reduce((best, p) =>
      p.x * sin(a) + p.z * cos(a) < best.x * sin(a) + best.z * cos(a)
        ? p
        : best,
    );
  } else o.prev = closest(x + 14 * sin(a), z + 14 * cos(a), true, false, span);
  o.goal = n;
  return true;
}
assign(cars[0], -17.3, 501, -0.05);
cars[0].goal = closest(-20, 471);
assign(cars[1], -30, 493, 3.09);
assign(cars[2], -24, 465, -0.05);
assign(cars[3], -34, 462, 3.09);
let paths: Sidewalk[] = [],
  pathX = Infinity,
  pathZ = Infinity;
function localPaths(x: number, z: number) {
  if (dist(pathX, pathZ, x, z) > 65) {
    pathX = x;
    pathZ = z;
    // Spawn within 118 m. Keep a margin for movement between updates
    // and include obstacles beyond the ends of the walkable sections.
    paths = sidewalks(
      roadsNear(x, z, 245).filter((r) => !replaced(r)),
      asphaltOverhang,
      thingsNear(x, z, 245),
      { x, z },
      210,
    );
  }
  return paths;
}
function placePedestrian(o: Actor, path: Sidewalk, distance: number) {
  const { x, z } = point(path, distance);
  if (actors.some((b) => b.active && dist(b.x, b.z, x, z) < 3)) return;
  const dir = rand() < 0.5 ? -1 : 1;
  place(o, x, z, Math.atan2(-dir * path.dx, -dir * path.dz));
  o.walk = { path, dir };
  o.hp = npcHP;
}
// Seed both sidewalks ahead of the starting car.
for (let i = 0; i < 8; i++) {
  const target = { x: i % 2 ? -40 : -14, z: 515 - i * 5 - rand() * 3 };
  let best = 5;
  let nearest: Sidewalk | undefined;
  for (const path of localPaths(hero.x, hero.z)) {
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
let services: ServicePoint[] = [];
function loadPhysics(x: number, z: number) {
  loadStructures(x, z);
  if (traffic.update(x, z)) {
    for (const o of actors) {
      if (!o.active || !o.ai || !o.chassis) continue;
      o.goal =
        traffic.current(o.goal) ??
        closest(o.goal.x, o.goal.z, false, false, o.road.span);
      o.prev =
        traffic.current(o.prev) ??
        closest(o.prev.x, o.prev.z, false, false, o.road.span);
      if (!o.goal.next.length) enable(o, false);
    }
  }
  // Keep the entire inner square, including its corners. Removing the
  // corners by radius made Rapier recreate the same colliders every update.
  const local = (o: Thing) => inPhysicsRange(o, x, z);
  for (const [t, c] of colliders)
    if (t.hp <= 0 || (!local(t) && dist(t.x, t.z, x, z) > 165)) {
      hits.delete(c.handle);
      world.removeCollider(c, true);
      colliders.delete(t);
    }
  const lots = thingsNear(x, z, 180);
  services = servicePoints(lots, roadsNear(x, z, 205));
  for (const t of lots) {
    if (t.hp <= 0 || !local(t) || colliders.has(t)) continue;
    const c = world.createCollider(sceneryCollider(t, foundationDepth));
    colliders.set(t, c);
    hits.set(c.handle, t);
  }
}
// Test the segment at chest height so a wall between two nearby positions
// still blocks interaction, even if neither endpoint touches the wall.
function clearSight(from: Actor, to: Point | Actor) {
  const y = from.body.position.y + 1;
  return !world.castRay(
    new R.Ray(
      vec(from.x, from.z, y),
      vec(
        to.x - from.x,
        to.z - from.z,
        ("body" in to ? to.body.position.y : from.road.height(to.x, to.z)) +
          1 -
          y,
      ),
    ),
    1,
    true,
    R.QueryFilterFlags.ONLY_FIXED,
    undefined,
    undefined,
    undefined,
    (collider) => {
      const target = hits.get(collider.handle);
      return (
        !!target &&
        "kind" in target &&
        target.kind === "building" &&
        target.hp > 0
      );
    },
  );
}
let sceneryChanged = true;
function contactShadows(o: Actor, on: boolean) {
  for (const mesh of o.body.getChildMeshes(true))
    if (mesh.name === "contact") mesh.setEnabled(on);
}
function clearWreck(o: Actor) {
  wrecks.delete(o);
  o.restoreWheels?.();
  o.body.setEnabled(false);
  o.body.rotation.x = o.body.rotation.z = 0;
  o.body.position.y = 0;
  contactShadows(o, true);
}
function fragments(dt: number) {
  updateFragments(dt);
  updateExplosions(dt);
  if (failed) driver?.updateBrokenWheels?.(dt);
  for (const w of wrecks) {
    w.age += dt;
    w.updateBrokenWheels?.(dt);
    const floor = w.road.height(w.x, w.z);
    if (w.chassis) {
      w.body.rotation.z = Math.min(1.7, w.age * 3);
      w.body.position.y = floor + Math.min(1, w.age * 2);
    } else {
      w.body.rotation.x = -Math.min(1.57, w.age * 5);
      w.body.position.y = floor + Math.min(0.18, w.age);
    }
    if (w.age > 4) w.body.position.y -= (w.age - 4) * 3;
    if (w.age > 5) clearWreck(w);
  }
}
let t = 0,
  policeTrackUntil = 0,
  lastPoliceContact = -Infinity,
  lastHit = -Infinity,
  wanted = 0,
  cash = 2.5 * reward,
  kit = false,
  msgUntil = 0,
  gun = 0,
  cool = 0,
  look = home.a,
  pitch = 0.146,
  followYaw = 0,
  followPitch = 0,
  panUntil = 0,
  paused = false,
  muted = false;
let failed: (Point & { until: number; fee: number }) | undefined;
// Opening the audio device can block for hundreds of milliseconds. Do it
// while loading, but wait for a gesture to start any sound. Some browsers
// also require a gesture for construction, so allow a retry there.
function openAudio() {
  try {
    const context = new AudioContext();
    const mix = createMix(context);
    void mix
      .loadSamples()
      .catch((e) => console.warn("Audio sample unavailable", e));
    return { context, mix };
  } catch {
    return undefined;
  }
}
let device = openAudio();
let mix: ReturnType<typeof createMix> | undefined;
let dialogue: ReturnType<typeof createDialogue> | undefined;
const radio = createRadio(audio);
function audio() {
  if (muted) return;
  device ??= openAudio();
  if (!device) return;
  const { context } = device;
  if (context.state === "suspended") void context.resume();
  if (!mix) {
    mix = device.mix;
    dialogue = createDialogue(mix.speech, cars, people, t);
    radio.connect(context, mix.speech.radio);
  }
}
function updateRadio() {
  let distance = Infinity;
  if (!failed) {
    if (driver) distance = -1;
    else if (parked.active && !parked.ai && parked.hp > 0)
      distance = dist(player.x, player.z, parked.x, parked.z);
  }
  radio.update(distance, paused || muted);
}
function message(s: string) {
  el("message").textContent = s;
  msgUntil = t + 2.6;
}
const repairTime = 3;
let repair: { bay: ServicePoint; started: number; hp: number } | undefined;
let shownOffer: ReturnType<typeof offer> | undefined;
let greeted: ServicePoint | undefined;
const showServices = serviceHud(requestService, applyKit);

function shopState() {
  const v = driver?.rb.linvel();
  return {
    cash,
    kit,
    wanted,
    hp: player.hp,
    carHP: driver?.hp ?? 0,
    speed: v ? Math.hypot(v.x, v.z) : 0,
  };
}
function completeService(kind: ServiceKind) {
  const result = purchase(kind, shopState());
  if (!result) return;
  const price = cash - result.cash;
  player.hp = result.hp;
  if (driver) driver.hp = result.carHP;
  cash = result.cash;
  kit = result.kit;
  updateBalance();
  save();
  const label =
    kind === "garage"
      ? "Car repaired"
      : kind === "juice"
        ? "Avocado shake"
        : "First aid kit";
  message(label + " · −" + tomans(price));
  dialogue?.purchase(t, kind);
  mix?.chime(940);
}
function requestService() {
  if (paused || failed || repair || !shownOffer || shownOffer.disabled) return;
  // Never charge for a different shop or quote between HUD refreshes.
  if ((driver ?? player).road.span) return;
  const point = nearbyService(services, driver ?? player, !!driver);
  if (!point || point.kind !== shownOffer.kind) return;
  const current = offer(point.kind, shopState());
  if (current.disabled || current.price !== shownOffer.price) return;
  audio();
  if (point.kind === "garage" && driver) {
    repair = { bay: point, started: t, hp: driver.hp };
    mix?.chime(340, 0.1);
  } else completeService(point.kind);
  shownOffer = undefined;
}
function advanceRepair(dt: number) {
  if (!repair) return;
  const { bay, started, hp } = repair;
  const elapsed = t - started;
  // Keep the original bay through nearby scenery refreshes. Damage cancels
  // the quote, and leaving early never debits the player's balance.
  if (
    !driver ||
    failed ||
    wanted ||
    driver.hp !== hp ||
    driver.road.span ||
    !nearbyService([bay], driver, true) ||
    shopState().speed > repairSpeed
  ) {
    repair = undefined;
    if (!failed) message("Repair cancelled");
  } else if (elapsed >= repairTime - 1e-8) {
    repair = undefined;
    completeService("garage");
  } else if (Math.floor(elapsed * 3) !== Math.floor((elapsed - dt) * 3)) {
    mix?.chime(420, 0.09);
  }
}
function canUseKit() {
  return kit && !driver && !failed && player.hp < playerHP;
}
function applyKit() {
  if (paused || !canUseKit()) return;
  audio();
  player.hp = useKit(player.hp);
  kit = false;
  save();
  mix?.chime(760);
  message("First aid applied");
}
function crime(n: number) {
  policeTrackUntil = t + 10;
  wanted = Math.min(5, wanted + n);
  for (const p of people) if (p.active) p.panic = 6;
}
const keys = new Set<string>();
const nitro = new Nitro();
const flames = nitroFlames();
function stopNitro() {
  nitro.stop();
  mix?.nitro(false);
  keys.delete("ShiftLeft");
  keys.delete("ShiftRight");
  touch.release("nitro");
}
let hornUntil = 0;
function honk() {
  if (!driver || failed || paused) return;
  // Keep even a tap between simulation ticks audible.
  hornUntil = t + 0.16;
  if (!muted) dialogue?.horn(t);
  mix?.horn(true);
}
function stopHorn() {
  hornUntil = 0;
  keys.delete("KeyB");
  touch.release("horn");
  mix?.horn(false);
}
// Compare the separation from the local ground, so two vehicles on the
// same hill can still see one another even when far apart vertically.
function sameLevel(a: Actor, b: Actor) {
  const u = a.road.span,
    v = b.road.span;
  // Inside the same bore the terrain overhead can change sharply.
  if (
    u === v ||
    (u &&
      v &&
      (sameBore(u, v) ||
        (u.a && (u.a === v.a || u.a === v.b)) ||
        (u.b && (u.b === v.a || u.b === v.b))))
  )
    return true;
  const offset = (o: Actor) => o.body.position.y - terrain.height(o.x, o.z);
  return Math.abs(offset(a) - offset(b)) < 3;
}
function updateAudio(f: Actor) {
  updateRadio();
  if (!mix) return;
  mix.tunnel(f.road.span?.kind === "tunnel");
  let passing = 0,
    nearestPatrol = Infinity;
  for (const o of actors) {
    if (!o.active || !o.ai || !o.chassis || !sameLevel(o, f)) continue;
    const d = dist(o.x, o.z, f.x, f.z);
    if (o.police) nearestPatrol = Math.min(nearestPatrol, d);
    if (d < 32) passing += ((1 - d / 32) ** 2 * Math.abs(o.v)) / 10;
  }
  mix.street(Math.min(1, passing), nearestPatrol);
  if (!failed && !muted) {
    mix.speech.listen(f, look);
    dialogue?.update(t, f, {
      driving: !!driver,
      nearestPatrol,
      wanted,
      tracking: t < policeTrackUntil,
      horn: !!hornUntil,
      street,
    });
  }
  if (driver && !failed && !driver.rollover?.active)
    mix.drive(Math.abs(f.v), f.handling!.power, underPower, tyreSlip);
  else mix.drive(0, 0, false, 0);
  mix.nitro(nitro.active && !muted);
  mix.horn(!!hornUntil);
}
function recoveryCost() {
  // Getting out must not waive the fee. Compare both cars on the same
  // scale, including the original car that recovery always restores.
  const current = driver?.hp ?? transferHP(parked.hp, true);
  const original = driver === hero ? hero.hp : transferHP(hero.hp, true);
  return recoveryFee(cash, player.hp, Math.min(current, original));
}
function chargeRecovery(fee: number) {
  if (!fee) return;
  cash -= fee;
  save();
  updateBalance();
}
function respawnSpot(origin: Point) {
  const checkpoint = stops[stage].node;
  const pharmacy = pharmacySpawn(origin, checkpoint);
  if (pharmacy) return { ...pharmacy, label: "Pharmacy" };

  // Even a district with no intact shops should keep the player nearby.
  let best = Infinity;
  let spot = { x: origin.x, z: origin.z, a: look };
  for (const path of localPaths(origin.x, origin.z)) {
    const { x, z } = point(path, along(path, origin));
    const d = dist(x, z, origin.x, origin.z);
    if (
      d < best &&
      inside(x, z) &&
      streaming.ready(x, z, 800) &&
      dist(x, z, checkpoint.x, checkpoint.z) >= 25
    ) {
      best = d;
      spot = { x, z, a: Math.atan2(-path.dx, -path.dz) };
    }
  }
  // An airborne wreck can be directly above a wall in a district with
  // neither pharmacies nor usable sidewalks. Find clear ground first.
  if (
    best === Infinity &&
    thingsNear(origin.x, origin.z, 25).some((lot) =>
      blockedByLot(origin.x, origin.z, lot, 0.31),
    )
  )
    spot = parkingNear(origin) ?? home;
  return { ...spot, label: "Recovered" };
}
function recover() {
  airtime.reset();
  radio.dial.cancel();
  resetEffects();
  stopHorn();
  repair = shownOffer = undefined;
  const respawn = failed && respawnSpot(failed);
  const fee = failed?.fee ?? recoveryCost();
  if (!failed) chargeRecovery(fee);
  panUntil = 0;
  followYaw = followPitch = 0;
  arrived = t;
  player.hp = playerHP;
  hero.hp = respawn ? npcHP : playerHP;
  parked = hero;
  driver?.restoreWheels?.();
  if (driver && driver !== hero) {
    driver.hp = transferHP(driver.hp, false);
    driver.ai = true;
    enable(driver, false);
  }
  const parking = (respawn && parkingNear(respawn)) ?? home;
  for (const o of actors.slice(2))
    if (
      o.active &&
      (o.police ||
        dist(o.x, o.z, parking.x, parking.z) < 8 ||
        (respawn && dist(o.x, o.z, respawn.x, respawn.z) < 8))
    )
      enable(o, false);
  place(hero, parking.x, parking.z, parking.a);
  hero.ai = false;
  if (respawn) place(player, respawn.x, respawn.z, respawn.a);
  else enable(player, false);
  driver = respawn ? null : hero;
  const f = driver ?? player;
  look = f.a;
  pitch = driver ? 0.146 : 0.09;
  failed = undefined;
  wanted = 0;
  policeTrackUntil = 0;
  lastPoliceContact = -Infinity;
  loadPhysics(f.x, f.z);
  sceneryChanged = true;
  lastHud = 0;
  resetRoute();
  const label = respawn?.label ?? "Shariati Street";
  if (label === "Pharmacy") dialogue?.respawn();
  message(fee ? label + " · −" + tomans(fee) : label);
}
async function travelTo(target: Destination, signal: AbortSignal) {
  const f = driver ?? player;
  const checkpoint = stops[stage].node;
  // Keep the final approach to the paying checkpoint part of gameplay.
  const occupied = (x: number, z: number) =>
    dist(x, z, checkpoint.x, checkpoint.z) < 25 ||
    actors.some((o) => o !== f && o.active && dist(o.x, o.z, x, z) < 7);
  const { x, z, a, span } = await prepareTravel(
    target,
    occupied,
    signal,
    !!driver,
  );
  signal.throwIfAborted();

  resetEffects();
  repair = shownOffer = undefined;
  streaming.update(x, z);
  place(f, x, z, a, span);
  enclosure = Number(span?.kind === "tunnel");
  look = a;
  pitch = driver ? 0.146 : 0.09;
  followYaw = followPitch = lead = 0;
  arrived = t;
  // The first resumed tick rebuilds nearby collisions, traffic and the HUD.
  updateAt = lastHud = 0;
  radarX = Infinity;
  sceneryChanged = true;
  setWaypoint();
  message(target.road ?? "Arrived near waypoint");
}
function groundSpeed(o: Actor) {
  const v = o.rb.linvel();
  return Math.hypot(v.x, v.z);
}
function canFlip(o: Actor) {
  return (
    !!o.rollover?.resting &&
    o.suspension?.supportGap === 0 &&
    groundSpeed(o) < 0.05
  );
}
function enter() {
  followYaw = followPitch = 0;
  if (driver) {
    const o = driver;
    if (o.rollover?.active) {
      if (!canFlip(o)) return message("Wait for the car to stop");
      // Right the existing car on the same surface, preserving damage,
      // money and wanted level. Test its upright volume first.
      if (
        world.intersectionWithShape(
          vec(o.x, o.z, o.body.position.y + carBox.centre),
          up(o.a),
          o.c.shape,
          R.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          o.c,
        )
      )
        return message("No room to flip · Recover from Pause");
      o.v = 0;
      o.rb.setLinvel(vec(0, 0), true);
      o.suspension!.rightCar();
      rollCollider(o);
      o.motion.remember(o.body);
      lastHud = 0;
      return;
    }
    if (o.suspension?.airborne || groundSpeed(o) > 9) {
      message(
        o.suspension?.airborne ? "Wait for landing" : "Slow down to exit",
      );
      return;
    }
    for (const side of [-1, 1]) {
      const x = o.x + side * cos(o.a) * 1.78,
        z = o.z - side * sin(o.a) * 1.78;
      if (
        !inside(x, z) ||
        !streaming.ready(x, z, 800) ||
        (o.road.span &&
          distanceToSpan(o.road.span, x, z) > o.road.span.w / 2 - 0.3) ||
        (!o.road.span && cutGround(x, z)) ||
        !clearSight(o, { x, z }) ||
        world.intersectionWithShape(
          vec(x, z, o.road.height(x, z) + 0.9),
          up(0),
          new R.Capsule(0.56, 0.31),
          R.QueryFilterFlags.EXCLUDE_SENSORS,
        )
      )
        continue;
      o.steer = 0;
      place(player, x, z, o.a, o.road.span);
      player.body.rotation.y = o.a;
      o.hp = transferHP(o.hp, false);
      parked = o;
      repair = shownOffer = undefined;
      stopHorn();
      stopNitro();
      driver = null;
      updateRadio();
      panUntil = 0;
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
          p.chassis &&
          !p.suspension?.unloaded &&
          dist(p.x, p.z, player.x, player.z) < 4.4 &&
          sameLevel(player, p) &&
          inside(p.x, p.z) &&
          streaming.ready(p.x, p.z, 800) &&
          clearSight(player, p),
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
    if (o.ai) {
      crime(o.police ? 2 : 1);
      dialogue?.theft(t, o);
    }
    o.yieldToHorn = undefined;
    o.ai = false;
    // Traffic starts full. Keep damage the player caused before getting in.
    o.hp = transferHP(o.hp, true);
    stopNitro();
    driver = o;
    updateRadio();
    shownOffer = undefined;
    enable(player, false);
    panUntil = 0;
    look = o.a;
    pitch = 0.146;
  }
}
function damage(o: Actor | Thing, amount: number, dx = 0, dz = 0) {
  if (o.hp <= 0 || amount <= 0) return;
  if (o === player || o === driver) lastHit = t;
  o.hp = Math.max(0, o.hp - amount);
  if (o.hp > 0) return;
  if ("kind" in o) {
    updateAt = 0;
    sceneryChanged = true;
    pathX = Infinity;
    destroy(o);
    save();
    stream.breakApart(o, dx, dz);
    return;
  }
  if (o.chassis) {
    explode(o, muted ? undefined : mix?.blast);
    o.breakWheels?.();
  }
  if (o === player || o === driver) {
    dialogue?.reset(t);
    stopHorn();
    stopNitro();
    // Capture the impact before the wreck coasts, and charge once even if
    // the player reloads or uses Recover during the fade.
    const fee = clamp(cash, 0, respawnPrice);
    failed = { x: o.x, z: o.z, until: t + 1.6, fee };
    chargeRecovery(fee);
    message(o === driver ? "Wrecked" : "Down");
  } else {
    // The five-second wreck fits inside the nine-second respawn delay.
    // Keep its model in place instead of cloning the whole rig on impact.
    o.fade?.(1);
    contactShadows(o, false);
    o.active = false;
    o.rb.setEnabled(false);
    o.age = 0;
    o.wait = 9;
    wrecks.add(o);
  }
}
const poseGun = sidearms(player.body);
const effects = gunfire();
let queued: number | undefined,
  lastShot = -Infinity,
  lastGun = 0,
  focus = 0;
const playing = new Set<AudioBufferSourceNode>();
function silenceShots() {
  for (const source of playing) source.stop();
  playing.clear();
}
function resetEffects() {
  dialogue?.reset(t);
  stopNitro();
  boostCamera(0, false, false);
  clearExplosions();
  mix?.stopSamples();
  silenceShots();
  effects.clear();
  queued = undefined;
  lastShot = -Infinity;
  focus = cool = 0;
}
function fire() {
  if (driver || failed || paused || queued !== undefined || t < cool) return;
  cool = t + (gun ? 0.57 : 0.19);
  queued = gun;
}

function trace(from: Vector3, dir: Vector3, range: number) {
  const hit = world.castRayAndGetNormal(
    new R.Ray(from, dir),
    range,
    true,
    undefined,
    undefined,
    player.c,
  );
  const ground = groundHit(from, dir, hit?.timeOfImpact ?? range);
  const end = from.add(dir.scale(ground ?? hit?.timeOfImpact ?? range));
  if (ground !== undefined) return { end, normal: Vector3.Up() };
  if (!hit) return { end };
  const { x, y, z } = hit.normal;
  return {
    end,
    normal: new Vector3(x, y, z),
    target: hits.get(hit.collider.handle),
  };
}

// Resolve input with the camera and hands from the same displayed frame.
// The reticle picks a destination. Cover between chest and muzzle, or
// between muzzle and reticle, can still intercept the round.
function shoot(muzzle: Vector3, view: Vector3, heavy: boolean) {
  crime(0.26);
  dialogue?.shot(t, player);
  if (mix && !muted) {
    const source = mix.fire(heavy);
    playing.add(source);
    source.onended = () => playing.delete(source);
  }
  const chest = player.body.position.add(new Vector3(0, 1.4, 0));
  const barrel = muzzle.subtract(chest);
  const blocked = trace(chest, barrel.clone().normalize(), barrel.length());
  const aim = trace(
    camera.position,
    view,
    125 + Vector3.Distance(camera.position, muzzle),
  );
  const ray = aim.end.subtract(muzzle);
  // Do not turn back toward an obstacle between the eye and the player.
  if (Vector3.Dot(ray, view) <= 0) ray.copyFrom(view).scaleInPlace(125);
  const dir = ray.normalizeToNew();
  const hit = blocked.normal ? blocked : trace(muzzle, dir, 125);
  // If the extended hand clips into a wall, keep the flash on our side.
  const origin = blocked.normal
    ? blocked.end.subtract(dir.scale(0.09))
    : muzzle;
  effects.shoot(origin, dir, heavy);
  const { target, normal, end } = hit;
  if (normal && (!target || "kind" in target || target.chassis)) {
    const metal =
      target &&
      ("kind" in target
        ? target.kind === "lamp" || target.kind === "sign"
        : !!target.chassis);
    effects.impact(end, normal, !!metal);
  }
  if (target) damage(target, heavy ? 80 : 26, dir.x, dir.z);
}
const menu = el("menu") as HTMLDialogElement;
el("recovery-limit").textContent = tomans(fullRepair);
el("respawn-limit").textContent = tomans(respawnPrice);
const view = viewControls(canvas, pause, message);
const touch = touchControls({
  pause,
  interact: () => {
    if (!failed) enter();
  },
  swap: () => {
    if (!failed) gun = 1 - gun;
  },
  honk,
  fire,
  look: turnCamera,
  audio,
});
let lookPointer: number | undefined,
  lastX = 0,
  lastY = 0;
function releaseInput() {
  radio.dial.cancel();
  queued = undefined;
  stopHorn();
  stopNitro();
  keys.clear();
  touch.clear();
  lookPointer = undefined;
  panUntil = 0;
}
function toggleSound() {
  muted = !muted;
  if (!muted) audio();
  else {
    silenceExplosions();
    silenceShots();
  }
  if (muted) dialogue?.reset(t);
  mix?.quiet(muted || paused);
  updateRadio();
  const label = muted ? "Sound off" : "Sound on";
  el("sound").textContent = label;
  message(label);
}
const toggleMap = el("toggle-map");
const travel = el("travel") as HTMLButtonElement;
const clearPin = el("clear-pin") as HTMLButtonElement;
const pinStatus = el("pin-status");
const overview = createOverview(el("overview") as HTMLCanvasElement, mark);
let cityView = true;
let trip: AbortController | undefined;

function waypointStatus(f: Actor) {
  if (trip) return "Loading destination…";
  if (!waypoint) {
    const action = document.documentElement.classList.contains("touch")
      ? "Tap"
      : "Click";
    return action + " the map to set a waypoint";
  }
  if (failed) return "Recover before fast travel";
  if (!path.length)
    return routePending
      ? "Finding a route…"
      : "Route unavailable. Mark again to retry.";
  let previous: Point = f,
    distance = 0;
  for (const point of path) {
    distance += dist(previous.x, previous.z, point.x, point.z);
    previous = point;
  }
  return "Waypoint · " + distanceLabel(distance) + " by road";
}
function showMap() {
  const f = driver ?? player;
  toggleMap.hidden = !inNorth(f.x, f.z) || !("id" in goal());
  if (toggleMap.hidden) cityView = true;
  toggleMap.textContent = cityView ? "North map" : "All Tehran";
  travel.disabled = !waypoint || !path.length || !!failed || !!trip;
  for (const button of crossingButtons) button.disabled = !!failed || !!trip;
  clearPin.disabled = !waypoint && !trip;
  clearPin.textContent = trip ? "Cancel" : "Clear";
  pinStatus.textContent = waypointStatus(f);
  overview.show(f, path, stage, cityView, waypoint);
}
function cancelTrip() {
  trip?.abort();
  trip = undefined;
}
function mark(point?: Point) {
  cancelTrip();
  if (point && !inside(point.x, point.z)) {
    showMap();
    pinStatus.textContent = waypoint
      ? "Outside the city · waypoint unchanged"
      : "Choose a point inside the city";
    return;
  }
  setWaypoint(point);
  planRoute(driver ?? player);
  showMap();
}
clearPin.onclick = () => {
  if (!trip) return mark();
  cancelTrip();
  showMap();
};
const crossingButtons = Object.entries(crossings).map(([id, point]) => {
  const button = el(id) as HTMLButtonElement;
  button.onclick = () => startTrip(point);
  return button;
});
travel.onclick = () => {
  if (waypoint && !travel.disabled) void startTrip(waypoint);
};
async function startTrip(destination: Destination) {
  if (trip || failed) return;
  trip = new AbortController();
  const { signal } = trip;
  showMap();
  try {
    await travelTo(destination, signal);
  } catch (error) {
    if (signal.aborted) return;
    trip = undefined;
    showMap();
    pinStatus.textContent =
      error instanceof Error ? error.message : "Could not travel. Try again.";
    return;
  }
  trip = undefined;
  pause();
}
el("zoom-in").onclick = () => overview.zoom(1.5);
el("zoom-out").onclick = () => overview.zoom(1 / 1.5);
el("fit-map").onclick = overview.fit;
el("locate").onclick = overview.locate;
toggleMap.onclick = () => {
  cityView = !cityView;
  showMap();
};
function pause() {
  paused = !paused;
  releaseInput();
  if (paused) dialogue?.reset(t);
  mix?.quiet(paused || muted);
  updateRadio();
  if (paused) {
    silenceExplosions();
    const fee = failed ? 0 : recoveryCost();
    el("recover").textContent = failed
      ? "Respawn"
      : fee
        ? "Recover · " + tomans(fee)
        : "Recover car";
    silenceShots();
    menu.showModal();
    if (!path.length && !routePending) planRoute(driver ?? player);
    showMap();
  } else {
    cancelTrip();
    overview.close();
    prev = performance.now();
    sampleStart = undefined;
    adjustQuality(0);
    menu.close();
  }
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
  if (e.repeat || radio.dial.key(e)) return;
  if (e.code === "Escape" || e.code === "KeyH") {
    e.preventDefault();
    pause();
    return;
  }
  if (paused) return;
  if (!e.metaKey && !e.ctrlKey && !e.altKey && !radio.dial.open) {
    if (e.code === "KeyG") return void view.toggleFullscreen();
    if (e.code === "KeyV") return view.cycle();
  }
  audio();
  keys.add(e.code);
  if (e.code === "KeyM") toggleSound();
  if (e.code === "KeyR") recover();
  if (failed) return;
  if (e.code === "KeyB") honk();
  if (e.code === "KeyF") enter();
  if (e.code === "KeyQ") {
    if (driver) radio.dial.down();
    else applyKit();
  }
  if (e.code === "KeyE") requestService();
  if (e.code === "Digit1" || e.code === "Digit2")
    gun = Number(e.code === "Digit2");
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code === "KeyQ") radio.dial.up();
});
window.addEventListener("blur", releaseInput);
window.addEventListener("resize", releaseInput);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !paused) pause();
});
// Touch browsers may grant audio activation only on release.
window.addEventListener("pointerup", () => {
  if (device?.context.state === "suspended") void device.context.resume();
});
function lookingAround() {
  return lookPointer !== undefined || t < panUntil;
}
function turnCamera(dx: number, dy: number) {
  followYaw = followPitch = 0;
  look -= dx * 0.005;
  pitch = clamp(pitch + dy * 0.003, -0.42, 0.51);
}
canvas.onwheel = (e) => {
  if (paused || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const { dx, dy } = wheelPixels(e, canvas);
  if (!dx && !dy) return;
  turnCamera(dx, dy);
  // A trackpad swipe has no pointerup. Leave time to lift and swipe again
  // before the chase camera recenters or the player lowers the pistol.
  panUntil = t + 0.65;
};
canvas.onpointerdown = (e) => {
  if (lookPointer !== undefined || paused || radio.dial.open) return;
  audio();
  const primary = e.pointerType === "mouse" && e.button === 0;
  if (primary && view.captureMouse()) return;
  if (document.pointerLockElement !== canvas)
    canvas.setPointerCapture(e.pointerId);
  lookPointer = e.pointerId;
  if (e.pointerType !== "mouse") {
    lastX = e.clientX;
    lastY = e.clientY;
  }
  if (!driver && primary) fire();
};
canvas.oncontextmenu = (e) => e.preventDefault();
document.addEventListener("pointerlockchange", () => {
  // The button may be released over another element after leaving full screen.
  if (!document.pointerLockElement) lookPointer = undefined;
});
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    (e) => {
      if (e.pointerId === lookPointer) lookPointer = undefined;
    };
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas || !view.fullscreen()) return;
  if (paused || radio.dial.open) return;
  if (!e.movementX && !e.movementY) return;
  turnCamera(e.movementX, e.movementY);
  // Looking on foot should not zoom into shoulder aim on every movement.
  if (driver) panUntil = t + 0.65;
});
canvas.onpointermove = (e) => {
  if (paused || radio.dial.open || lookPointer !== e.pointerId) return;
  if (e.pointerType === "mouse") {
    // A second mouse button changes a held pointer via pointermove.
    if (e.button === 0 && e.buttons & 1) fire();
    // Locked motion is already handled by mousemove, including during aim.
    if (document.pointerLockElement !== canvas)
      turnCamera(e.movementX, e.movementY);
    return;
  }
  turnCamera(e.clientX - lastX, e.clientY - lastY);
  lastX = e.clientX;
  lastY = e.clientY;
};
const down = (key: string, button?: string) =>
  Number(keys.has(key) || (button !== undefined && touch.held(button)));
const delta = (a: number) => Math.atan2(sin(a), cos(a));
function hillResistance(o: Actor) {
  const grade = o.road.grade(o.x, o.z, -sin(o.a), -cos(o.a));
  return (9.81 * grade) / Math.hypot(1, grade);
}
const boostHeld = () => !!(down("ShiftLeft", "nitro") || down("ShiftRight"));
let underPower = false,
  tyreSlip = 0,
  nextStep = 0;
function drive(o: Actor, dt: number) {
  // A single thumb can hold Nitro while the other steers.
  const brake = down("KeyS", "brake"),
    gas = down("KeyW", "gas") || Number(!brake && touch.held("nitro")),
    throttle = gas - brake,
    hand = !!down("Space", "handbrake") || (!!repair && !throttle),
    steer = clamp(down("KeyA") - down("KeyD") - touch.x, -1, 1);
  const v = o.rb.linvel();
  let f = -v.x * sin(o.a) - v.z * cos(o.a),
    side = v.x * cos(o.a) - v.z * sin(o.a);
  const { grip, mass, power, wheelbase } = o.handling!;
  const traction = o.suspension!.traction;
  const speed = Math.abs(f);
  const braking = throttle * f < -0.001;
  // Limit launch by traction, then by available power. Opposite input
  // brakes to a stop before engaging the other direction on the next tick.
  const thrust = Math.min(
    grip * 0.76,
    (power * 1000) / (mass * Math.max(12, speed)),
  );
  const resistance =
    0.23 + 0.0012 * speed * speed + (throttle ? 0 : 0.032 * speed);
  const decel = braking ? grip : hand ? grip * 0.65 : 0;
  // Gravity acts along the road even when coasting. Hold at zero when
  // parked and keep braking from accidentally engaging reverse.
  const hill = hillResistance(o);
  const direction = speed > 0.001 ? Math.sign(f) : throttle;
  const engine =
    braking || hand || !throttle ? 0 : thrust * (throttle < 0 ? 0.55 : 1);
  const boost = nitro.step(
    dt,
    boostHeld(),
    throttle > 0 && !hand && !braking,
    hand && f > 10 && Math.abs(side) > 1.5,
  );
  const acceleration =
    (engine * (boost ? 1.6 : 1) - decel) * traction -
    resistance -
    direction * hill;
  f = direction * Math.max(0, speed + acceleration * dt);
  // Ease back to the normal limiter without discarding momentum on release.
  const limit = boost
    ? speedLimit * 1.25
    : Math.max(speedLimit, speed - 4 * dt);
  f = clamp(f, -10, limit);

  // Smooth the rack and reduce lock with speed to bound cornering force.
  const lock = Math.atan(wheelbase / Math.hypot(4.5, (f * f) / grip));
  o.steer += (steer * lock - o.steer) * dt * 11;
  const turn =
    (dt * f * Math.tan(o.steer) * (hand ? 1.65 : 1) * traction) / wheelbase;
  // Rotate momentum into the new body frame before applying lateral grip.
  const across = side * cos(turn) + f * sin(turn);
  f = f * cos(turn) - side * sin(turn);
  // Limit the tyre impulse. A hard landing or a side hit can leave much
  // more lateral speed than the tyres can scrub off in one step.
  const scrub =
    across * (1 - Math.exp(-dt * traction * (hand ? 2.3 : grip + 2)));
  const lateralLimit = dt * grip * traction * (hand ? 0.62 : 1);
  side = across - clamp(scrub, -lateralLimit, lateralLimit);
  underPower = engine > 0;
  // Locked rear wheels scrub even in a straight line.
  tyreSlip = clamp(
    Math.max(
      (Math.abs(across) - 0.7) / 3,
      hand ? (speed - 2) / 11 : braking ? (speed - 7) / 45 : 0,
    ),
    0,
    1,
  );
  o.a += turn;
  o.brake = !!hand || braking;
  o.v = f;
  const velocity = vec(
    -sin(o.a) * f + cos(o.a) * side,
    -cos(o.a) * f - sin(o.a) * side,
  );
  o.rb.setLinvel(velocity, true);
  return velocity;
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
  const pool = nearbyNodes(f.x, f.z, 118).filter((n) => {
    const d = dist(f.x, f.z, n.x, n.z);
    return d > 42 && d < 118;
  });
  const nearby = localPaths(f.x, f.z).filter((path) => {
    const p = point(path, along(path, f));
    return dist(p.x, p.z, f.x, f.z) < 118;
  });
  const valid = pool.filter((n) => n.main);
  for (const o of actors.slice(2)) {
    if (o === driver || o.wait > 0) continue;
    if (!o.ai && dist(o.x, o.z, f.x, f.z) > 150) o.ai = true;
    if (!o.ai) continue;
    if (o.police && cops.indexOf(o) >= Math.ceil(wanted)) {
      if (o.active) enable(o, false);
      continue;
    }
    if (o.active && dist(o.x, o.z, f.x, f.z) < recycleDistance) continue;
    enable(o, false);
    // Spawning around the player would give away their position again.
    if (o.police && t >= policeTrackUntil) continue;
    if (!o.chassis) {
      for (let i = 0; i < 8 && !o.active && nearby.length; i++) {
        const path = nearby[Math.floor(rand() * nearby.length)];
        const distance = rand() * path.length;
        const { x, z } = point(path, distance);
        const d = dist(x, z, f.x, f.z);
        if (d > 42 && d < 118) placePedestrian(o, path, distance);
      }
      continue;
    }

    const n = (valid.length ? valid : pool)[
      Math.floor(rand() * (valid.length || pool.length))
    ];
    if (!n) continue;
    const exits = n.traffic.length ? n.traffic : n.next;
    const m = o.police
        ? (route(n, closest(f.x, f.z, false, false, f.road.span))[1] ??
          exits[0])
        : (exits.find((p) => p.main) ?? exits[0]),
      a = Math.atan2(n.x - m.x, n.z - m.z);
    if (actors.some((b) => b.active && dist(b.x, b.z, n.x, n.z) < 6)) continue;
    if (!assign(o, n.x, n.z, a, n.span)) continue;
    o.prev = n;
    o.goal = m;
  }
}
function pedestrian(o: Actor, f: Actor, dt: number) {
  const walk = o.walk!,
    path = walk.path;
  const distance = along(path, o);
  const range = dist(o.x, o.z, f.x, f.z);
  const fleeing = o.panic > 0 && range < 20;
  if (o.panic <= 0) walk.screamed = false;
  if (fleeing) {
    if (!walk.screamed && !muted)
      mix?.scream(o.model.endsWith("-woman"), range);
    walk.screamed = true;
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
// A freshly placed car's nearest node can be on the opposite carriageway.
// Only use a connected approach to measure space on either side of the road.
function approach(o: Actor) {
  let start = o.prev;
  if (!o.goal.next.includes(start) && o.goal.next.length) {
    const bearing = (p: Point) => Math.atan2(p.x - o.goal.x, p.z - o.goal.z);
    const angle = bearing(o);
    const error = (n: Node) => Math.abs(delta(bearing(n) - angle));
    start = o.goal.next.reduce((a, b) => (error(a) < error(b) ? a : b));
  }
  const dx = o.goal.x - start.x,
    dz = o.goal.z - start.z;
  const length = Math.hypot(dx, dz) || 1;
  return {
    heading: Math.atan2(-dx, -dz),
    shoulder: start.main && o.goal.main ? 2.9 : 1.7,
    offset: (p: Actor) =>
      ((p.z - start.z) * dx - (p.x - start.x) * dz) / length,
  };
}
function clearWay(car: Actor) {
  for (const p of people)
    if (p.active && sameLevel(p, car) && dist(p.x, p.z, car.x, car.z) < 20)
      p.panic = Math.max(p.panic, 2.4);
  for (const o of cars) {
    if (!o.active || !o.ai || !sameLevel(car, o)) continue;
    const dx = o.x - car.x,
      dz = o.z - car.z;
    const ahead = -dx * sin(car.a) - dz * cos(car.a);
    const across = dx * cos(car.a) - dz * sin(car.a);
    if (
      Math.hypot(dx, dz) > 13 &&
      !(ahead > 0 && ahead < 36 && Math.abs(across) < 8)
    )
      continue;
    // Choose once per encounter. Steering past the player must not cause
    // a driver to keep switching shoulders while the horn is held.
    if (!o.yieldToHorn || o.yieldToHorn.until <= t) {
      const road = approach(o);
      const lane = road.offset(car),
        gap = road.offset(o) - lane;
      // When both cars hug the same curb, use the other side.
      const side =
        Math.abs(gap) < 1.5 && Math.abs(lane) > 0.6
          ? -Math.sign(lane)
          : gap < -0.5
            ? -1
            : 1;
      o.yieldToHorn = { side, until: 0, backing: false };
    }
    o.yieldToHorn.until = t + 2.6;
  }
}
function autopilot(o: Actor, f: Actor, dt: number) {
  if (o.walk) return pedestrian(o, f, dt);
  const d = dist(o.x, o.z, f.x, f.z);
  let g = o.goal;
  const chase = o.police && d < 50 && sameLevel(o, f) && clearSight(o, f);
  if (dist(o.x, o.z, g.x, g.z) < 5) {
    const exits = g.traffic.length ? g.traffic : g.next;
    const next = exits.filter((n) => n !== o.prev);
    o.prev = g;
    if (o.police && !chase && t < policeTrackUntil)
      o.goal =
        route(g, closest(f.x, f.z, false, false, f.road.span))[1] ?? g.next[0];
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
  if (o.yieldToHorn && t >= o.yieldToHorn.until) o.yieldToHorn = undefined;
  const yielding = o.yieldToHorn;
  let goalAngle = Math.atan2(o.x - target.x, o.z - target.z);
  if (yielding) {
    // Aim a few metres along the shoulder, even on long road segments.
    const road = approach(o);
    const offset = road.offset(o) - yielding.side * road.shoulder;
    goalAngle =
      road.heading + Math.atan2(yielding.backing ? -offset : offset, 6);
  }
  const error = delta(goalAngle - o.a);
  const { wheelbase } = o.handling!;
  const traction = o.suspension!.traction;
  const turn = clamp(error, -dt * 2.45, dt * 2.45);
  o.steer = clamp(
    Math.atan2(turn * wheelbase * (o.v < 0 ? -1 : 1), Math.abs(o.v) * dt),
    -0.55,
    0.55,
  );
  o.a += (dt * o.v * Math.tan(o.steer) * traction) / wheelbase;
  const blocked =
    !o.police &&
    actors.find(
      (b) =>
        b !== o &&
        b.active &&
        sameLevel(o, b) &&
        dist(o.x - 4.8 * sin(o.a), o.z - 4.8 * cos(o.a), b.x, b.z) < 3,
    );
  let speed = o.police ? 14 + Math.ceil(wanted) * 2 : blocked ? 0 : 8.8;
  if (yielding) {
    // Clear the lane ahead, drop back behind the player and keep the
    // normal clearance check. A nose-to-nose car needs space to turn.
    const behind = (o.x - f.x) * sin(f.a) + (o.z - f.z) * cos(f.a) > 2;
    if (blocked === f && o.v < 1) yielding.backing = true;
    if (yielding.backing) {
      const occupied = actors.some(
        (b) =>
          b !== o &&
          b.active &&
          sameLevel(o, b) &&
          dist(o.x + 5 * sin(o.a), o.z + 5 * cos(o.a), b.x, b.z) < 3,
      );
      speed = occupied || d > 11 ? 0 : -2.5;
    } else if (!blocked) {
      speed = behind && cos(o.a - f.a) > 0.5 ? clamp(f.v - 3, 0, 8) : 12;
    }
    // A shoulder manoeuvre leaves the road centreline. Check the full
    // car over its braking distance, including when reversing.
    if (speed) {
      const travel = Math.sign(speed) * (0.5 + (o.v * o.v) / 26);
      if (
        world.castShape(
          o.c.translation(),
          up(o.a),
          vec(-sin(o.a) * travel, -cos(o.a) * travel),
          o.c.shape,
          0.02,
          1,
          false,
          R.QueryFilterFlags.ONLY_FIXED,
        )
      )
        speed = 0;
    }
  }
  o.brake = speed < o.v - 0.1;
  const hill = hillResistance(o);
  o.v += clamp(
    speed - o.v,
    -dt * (13 * traction + hill),
    dt * (6 * traction - hill),
  );
  o.rb.setLinvel(vec(-sin(o.a) * o.v, -cos(o.a) * o.v), true);
  if (chase && d < 5.5 && !failed) {
    damage(f, dt * 12);
    lastPoliceContact = t;
  }
}
function tripCar(o: Actor | Thing | undefined, force: R.Vector, dt: number) {
  if (!o || !("rb" in o) || !o.rollover) return;
  const across = force.x * cos(o.a) - force.z * sin(o.a);
  o.rollover.impact((dt * across) / o.handling!.mass);
}
const recycleDistance = 145;
let updateAt = 0;
let nextNotice = 0;
function step(dt: number) {
  t += dt;
  if (hornUntil && t >= hornUntil && !down("KeyB", "horn")) hornUntil = 0;
  if (hornUntil && driver) clearWay(driver);
  followYaw = followPitch = 0;
  if (failed && t > failed.until) recover();
  const f = driver ?? player;
  if (wanted > 0 && t >= policeTrackUntil && t - lastPoliceContact > 9) {
    wanted = Math.max(0, wanted - dt * 0.42);
    if (wanted === 0) updateAt = 0;
  }
  streaming.update(f.x, f.z);
  if (t > updateAt) {
    updateAt = t + 0.38;
    loadPhysics(f.x, f.z);
    populate(f);
  }
  if (!driver && !failed) nitro.step(dt, false, false);
  let driving: ReturnType<typeof drive> | undefined;
  for (const o of actors) {
    o.wait -= dt;
    if (!o.active) continue;
    o.motion.remember(o.body);
    if (o.suspension?.unloaded) {
      // Input and autopilot cannot redirect momentum in air or drive on
      // the roof. Scrub off sliding speed only when grounded.
      const v = o.rb.linvel();
      if (o.rollover?.active) {
        o.steer = 0;
        if (!o.suspension.airborne) {
          const drag = Math.max(
            0,
            1 - (7 * dt) / Math.max(0.001, Math.hypot(v.x, v.z)),
          );
          v.x *= drag;
          v.z *= drag;
          o.rb.setLinvel(v, true);
        }
      }
      o.v = -v.x * sin(o.a) - v.z * cos(o.a);
      o.brake = false;
      if (o === driver && !failed) {
        nitro.step(dt, boostHeld(), false);
        driving = v;
        underPower = false;
        tyreSlip = 0;
      }
    } else if (o === f && !failed) {
      if (driver) driving = drive(o, dt);
      else walk(o);
    } else if (o.ai) autopilot(o, f, dt);
    else {
      o.brake = false;
      o.v *= 0.94;
      o.rb.setLinvel(vec(-sin(o.a) * o.v, -cos(o.a) * o.v), true);
    }
    o.rb.setRotation(up(o.a), true);
  }
  if (driving && !lookingAround()) {
    followYaw = delta(f.a - look) * dt * 6;
    followPitch = (0.146 - pitch) * dt * 4;
    look += followYaw;
    pitch += followPitch;
  }
  world.step(events);
  events.drainContactForceEvents((event) => {
    const a = hits.get(event.collider1()),
      b = hits.get(event.collider2());
    // Rapier reports the summed normal force from collider 1 to 2. Only
    // its component across the car can trip the wheels in a glancing hit.
    const force = event.totalForce();
    tripCar(a, force, -dt);
    tripCar(b, force, dt);
    if (!driver || failed || !driving) return;
    const victim = a === driver ? b : b === driver ? a : null;
    if (!victim || !("walk" in victim) || !victim.walk || !victim.active)
      return;
    // The normal points from the first collider to the second. Require
    // motion into the pedestrian, including a sideways skid. A walker
    // pushing a parked car moves it in the opposite direction.
    const n = event.maxForceDirection();
    const toward =
      (driving.x * n.x + driving.z * n.z) * (a === driver ? 1 : -1);
    if (toward < 0.1) return;
    const impact = Math.hypot(driving.x, driving.z) + Math.abs(victim.v) * 0.55;
    damage(victim, victim.hp);
    crime(1);
    if (impact >= 4.5) damage(driver, impact * 0.61);
    mix?.impact(impact);
  });
  let hitStructure = false;
  events.drainCollisionEvents((a, b, begin) => {
    if (!begin) return;
    const p = hits.get(a),
      q = hits.get(b),
      other = p === f ? q : q === f ? p : null;
    // Unregistered static colliders are the streamed walls and piers.
    // Never count a deck sensor under the wheels as a crash.
    if (!other && driving && (p === f || q === f)) {
      const obstacle = world.getCollider(p === f ? b : a);
      if (obstacle && !obstacle.isSensor() && !obstacle.parent())
        hitStructure = true;
    }
    // Separate pedestrians meeting head-on before they get stuck together.
    if (p && q && "walk" in p && "walk" in q && p.walk && q.walk) {
      p.walk.dir *= -1;
      q.walk.dir *= -1;
    }
    if (other && driver) nitro.collision();
    if (!other || failed || (driver && "walk" in other && other.walk)) return;
    if (Math.abs(f.v) < 1 && !("police" in other && other.police)) return;
    const impact =
      Math.abs(f.v) + ("rb" in other ? Math.abs(other.v) * 0.55 : 0);
    if (impact < 4.5) return;
    damage(f, impact * 0.61);
    const direction = -Math.sign(f.v);
    damage(other, impact * 3.2, direction * sin(f.a), direction * cos(f.a));
    if (
      driver &&
      !failed &&
      "rb" in other &&
      other.active &&
      other.ai &&
      other.chassis &&
      !other.police
    )
      dialogue?.crash(t, other, impact);
    if ("walk" in other && other.walk) crime(1);
    mix?.impact(impact);
  });
  if (hitStructure && driving && !failed) {
    // The nose can touch several panels at a seam. Use the change in
    // velocity once, so sliding along a parapet is only a scrape.
    nitro.collision();
    const v = f.rb.linvel();
    const impact = Math.hypot(driving.x - v.x, driving.z - v.z);
    if (impact >= 4.5) {
      damage(f, impact * 0.61);
      mix?.impact(impact);
    }
  }
  for (const o of actors)
    if (o.active) {
      const { x, z } = o.rb.translation();
      const oldX = o.x,
        oldZ = o.z;
      o.x = x;
      o.z = z;
      if (o.walk) {
        // A vehicle can push a dynamic body off its sidewalk in one step.
        const path = o.walk.path;
        const p = point(path, along(path, o));
        if (dist(x, z, p.x, p.z) > 0.16) {
          o.x = p.x;
          o.z = p.z;
        }
      }
      if (o === f && !inside(x, z)) {
        place(o, oldX, oldZ, o.a + Math.PI, o.road.span);
        look = o.a;
        followYaw = followPitch = 0;
        message("City boundary");
      } else if (o === f && !streaming.ready(x, z, 800)) {
        // Hold at the last safe position on a failed or very slow fetch.
        // Physics, controls, rendering and the automatic retry keep running.
        o.x = oldX;
        o.z = oldZ;
        o.v = 0;
        o.rb.setLinvel(vec(0, 0), true);
        if (t >= nextNotice) {
          message("Loading streets…");
          nextNotice = t + 2;
        }
      }
      // Start from the road at the resolved X/Z. The four wheel samples
      // below can lift the vehicle and its collider above this surface.
      if (!o.walk)
        o.road.span = followSpan(o.road.span, o.x, o.z, oldX, oldZ, !o.chassis);
      o.body.position.set(o.x, o.road.height(o.x, o.z), o.z);
      if (o.chassis) {
        const slope = o.road.incline(o.x, o.z, o.a);
        o.body.rotation.x = slope.pitch;
        o.body.rotation.z = slope.roll;
      }
      const distance = dist(o.x, o.z, f.x, f.z);
      let visibility = 1;
      if (o.fade) {
        o.age += dt;
        if (o.ai)
          visibility = Math.min(
            smoothstep(o.age, 0, 0.65),
            1 - smoothstep(distance, 122, recycleDistance),
          );
        o.fade(visibility);
      }
      // Face the direction of travel without rotating the camera or
      // changing input. A blocked player should settle back to idle.
      let pace = o.v;
      if (o === player) {
        const velocity = o.rb.linvel();
        pace = Math.min(pace, Math.hypot(velocity.x, velocity.z));
        if (!failed && pace > 0.5 && t >= nextStep) {
          mix?.step(pace);
          nextStep = t + clamp(1.52 / pace, 0.24, 0.48);
        }
        const heading =
          pace > 0.15 &&
          !lookingAround() &&
          queued === undefined &&
          t - lastShot > 0.85
            ? Math.atan2(-velocity.x, -velocity.z)
            : o.a;
        o.body.rotation.y += clamp(
          delta(heading - o.body.rotation.y),
          -dt * 12,
          dt * 12,
        );
      } else o.body.rotation.y = o.a;
      const wasRolling = o.rollover?.active;
      o.animate({
        time: t,
        dt,
        occupant: o === driver ? "player" : o.ai ? "traffic" : null,
        a: o.body.rotation.y,
        v: pace,
        steer: o.steer,
        brake: o.brake,
        handbrake:
          o === driver &&
          !o.suspension?.unloaded &&
          !!down("Space", "handbrake"),
        distance,
        visibility,
      });
      if (wasRolling || o.rollover?.active) {
        rollCollider(o);
        if (o === driver && !wasRolling) stopNitro();
      }
      if (!muted && !failed && o.suspension?.landing)
        mix?.land(o.suspension.landing, distance);
      o.rb.setTranslation(vec(o.x, o.z, o.body.position.y), true);
    }
  if (driver && !failed) {
    nitro.passes(driver, cars);
    const bonus = airtime.step(dt, !!driver.suspension?.airborne);
    if (bonus) {
      cash += bonus;
      save();
      updateBalance();
    }
  } else airtime.reset();
  if (!failed) player.hp = regenerate(player.hp, t - lastHit, dt);
  advanceRepair(dt);
  fragments(dt);
}
let stage = 0,
  waypoint: Point | Node | undefined,
  path: Point[] = [],
  routeVersion = 0,
  routeRetry = 0,
  routePending = false,
  nextRoute = 0,
  street = "Shariati Street";
const saveKey = "avocado.tehran.v1";
function save() {
  try {
    localStorage.setItem(
      saveKey,
      JSON.stringify({
        cash,
        currency: "TOMAN",
        kit,
        stage,
        // Local graph nodes also carry cyclic links to their neighbours.
        waypoint: waypoint && { x: waypoint.x, z: waypoint.z },
        broken: [...broken],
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
    kit = progress.kit === true;
    const pin = progress.waypoint;
    if (
      pin &&
      Number.isFinite(pin.x) &&
      Number.isFinite(pin.z) &&
      inside(pin.x, pin.z)
    )
      waypoint = waypointAt(pin);
    // Preserve the number of checkpoint rewards earned at the old prices.
    const legacy = progress.currency === undefined;
    const inRials = progress.currency === "IRR";
    cash = progress.cash;
    if (legacy) cash *= reward / 500;
    else if (inRials) cash *= reward / 500_000;
    restoreDamage(progress.broken);
    if (legacy || inRials) save();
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
function updateBalance() {
  el("cash").textContent = tomans(cash);
  el("task").textContent =
    "Reach " + stops[stage].name + " for " + tomans(reward);
}
updateBalance();
const goal = () => waypoint ?? stops[stage].node;
function waypointAt({ x, z }: Point) {
  return inNorth(x, z) ? closestConnected(x, z) : { x, z };
}
function resetRoute() {
  // A previous search can finish after the destination or player has changed.
  routeVersion++;
  routePending = false;
  path = [];
  routeRetry = nextRoute = 0;
}
function setWaypoint(point?: Point) {
  waypoint = point && waypointAt(point);
  resetRoute();
  save();
}
function navigate(f: Actor) {
  const g = stops[stage].node;
  let min = Infinity;
  street = "Unnamed road";
  for (const r of roadsNear(f.x, f.z, 210)) {
    if (replaced(r)) continue;
    const d = near(f.x, f.z, r);
    if (d < min && r[5]) {
      street = r[5];
      min = d;
    }
  }
  const span = f.road.span;
  if (span)
    street =
      span.name ||
      (span.kind === "foot"
        ? "Footbridge"
        : span.kind === "tunnel"
          ? "Tunnel"
          : span.kind === "ramp"
            ? "Ramp"
            : "Overpass");
  if (!span && waypoint && dist(waypoint.x, waypoint.z, f.x, f.z) < 19) {
    setWaypoint();
    message("Waypoint reached");
  }
  if (!span && dist(g.x, g.z, f.x, f.z) < 19) {
    cash += reward;
    stage = (stage + 1) % stops.length;
    if (!waypoint) resetRoute();
    save();
    updateBalance();
    message("Earned " + tomans(reward) + " • Next stop " + stops[stage].name);
    mix?.chime(900);
  }
  planRoute(f);
  el("street").innerHTML = "";
  el("street").append(street, " ");
  const district = document.createElement("small");
  district.textContent =
    " / " +
    (span
      ? (
          {
            bridge: "UPPER DECK",
            ramp: "RAMP",
            tunnel: "TUNNEL",
            foot: "FOOTBRIDGE",
          } as const
        )[span.kind]
      : "TEHRAN");
  el("street").append(district);
  nextRoute = t + 0.5;
}
function planRoute(f: Actor) {
  const target = goal();
  if (inNorth(f.x, f.z) && "id" in target) {
    routeVersion++;
    routePending = false;
    path = coreRoute(
      closestConnected(f.x, f.z, false, f.road.span),
      target as Node,
    );
  } else if (!routePending && t >= routeRetry) {
    const version = ++routeVersion;
    routePending = true;
    cityRoute(f.x, f.z, target.x, target.z, f.road.span)
      .then((points) => {
        if (version !== routeVersion) return;
        path = points;
        // The city graph lives in a worker. Its last node is the closest
        // connected street to the selected location, even inside a park.
        const end = path.at(-1);
        if (waypoint && end && (end.x !== waypoint.x || end.z !== waypoint.z)) {
          waypoint = end;
          save();
        }
      })
      .catch(() => {
        if (version === routeVersion) routeRetry = t + 5;
      })
      .finally(() => {
        if (version !== routeVersion) return;
        routePending = false;
        if (menu.open) showMap();
      });
  }
}
function distanceLabel(m: number) {
  return m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m";
}
const map = el("map") as HTMLCanvasElement,
  ctx = map.getContext("2d")!;
let radarX = Infinity,
  radarZ = Infinity;
const lanes = [7, 10, 12].map((width) => ({ width, lines: new Path2D() }));
let radarSpans = structurePaths([]);
function radar(f: Actor) {
  // The radar's furthest corner is 201 m from the centre of the car.
  if (dist(f.x, f.z, radarX, radarZ) > 80) {
    radarX = f.x;
    radarZ = f.z;
    const local = roadsNear(f.x, f.z, 295).filter((r) => !replaced(r));
    radarSpans = structurePaths(spansNear(f.x, f.z, 295));
    for (const lane of lanes) {
      lane.lines = new Path2D();
      for (const [x, z, u, v, w] of local)
        if (w === lane.width) {
          lane.lines.moveTo(x, z);
          lane.lines.lineTo(u, v);
        }
    }
  }
  const c = ctx;
  c.fillStyle = "#192025eb";
  c.fillRect(0, 0, 460, 300);
  c.save();
  c.translate(230, 185);
  c.scale(1.47, 1.47);
  c.rotate(look);
  c.translate(-f.x, -f.z);
  c.lineJoin = c.lineCap = "round";
  for (const { width, lines } of lanes) {
    c.strokeStyle = width === 7 ? "#596368" : "#889398";
    c.lineWidth = width * 0.85;
    c.stroke(lines);
  }
  drawStructures(c, radarSpans, true, 1.47);
  c.beginPath();
  c.moveTo(f.x, f.z);
  for (const n of path) {
    c.lineTo(n.x, n.z);
    if (Math.abs(n.x - f.x) > 210 || Math.abs(n.z - f.z) > 210) break;
  }
  c.lineWidth = 5;
  c.strokeStyle = waypoint ? "#42d9ff" : "#ffcb32";
  c.stroke();
  const g = goal();
  if (g) {
    c.fillStyle = waypoint ? "#42d9ff" : "#ffcb32";
    c.fillRect(g.x - 6, g.z - 6, 12, 12);
  }
  drawServices(c, services, f, look);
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
const stars = Array.from({ length: 5 }, () => {
  el("stars").insertAdjacentHTML(
    "beforeend",
    '<svg viewBox="0 0 26 26"><path stroke-linejoin="round" d="M13 1.8l3.45 7 7.72 1.1-5.58 5.44 1.32 7.68L13 19.4l-6.91 3.62 1.32-7.68-5.58-5.44 7.72-1.1z"/></svg>',
  );
  return el("stars").lastElementChild!;
});
const jumpMeter = el("airtime");
let shownTenths = 0;
function showAirtime() {
  const tenths = airtime.tenths;
  if (shownTenths !== tenths) {
    shownTenths = tenths;
    jumpMeter.hidden = !tenths;
    if (tenths)
      el("bonus").textContent = airtime.amount
        ? "+" + tomans(airtime.amount)
        : (tenths / 10).toFixed(1) + " s";
  }
  if (!tenths) return;
  jumpMeter.classList.toggle("landed", airtime.landed);
  jumpMeter.style.setProperty("--fill", airtime.fill * 100 + "%");
}
function hud(f: Actor) {
  if (!failed && t >= nextRoute) navigate(f);
  radar(f);
  // Keep the driving view clear while passing garages at speed.
  const point =
    !failed &&
    !repair &&
    !f.road.span &&
    !f.suspension?.unloaded &&
    (!driver || Math.abs(f.v) < 8)
      ? nearbyService(services, f, !!driver)
      : undefined;
  shownOffer = point && offer(point.kind, shopState());
  // Service points are rebuilt while streaming. Identify the doorway by
  // position so slowing down inside a garage still gets exactly one greeting.
  if (!point) greeted = undefined;
  else if (
    !muted &&
    dialogue &&
    shownOffer &&
    Math.abs(f.v) < (driver ? 2 : 5) &&
    (point.x !== greeted?.x || point.z !== greeted.z)
  ) {
    greeted = point;
    dialogue.shop(
      t,
      point,
      f.hp,
      wanted,
      cash < shownOffer.price,
      radio.playing,
    );
  }
  showServices({
    offer: shownOffer,
    kit: kit && !driver && !failed,
    canUseKit: canUseKit(),
    repair: repair && (t - repair.started) / repairTime,
  });
  if (t > msgUntil && el("message").textContent !== view.mouseHint)
    el("message").textContent = view.mouseHint;
  stars.forEach((s, i) => s.classList.toggle("on", i < wanted));
  const km = Math.round(
      (f.rollover?.active ? groundSpeed(f) : Math.abs(f.v)) * 3.6,
    ),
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
  const tank = el("tank");
  tank.hidden = !driver;
  if (driver) {
    const charge = Math.round(100 * nitro.fraction);
    tank.setAttribute("aria-valuenow", String(charge));
    tank.style.setProperty("--charge", charge + "%");
    tank.classList.toggle("boosting", nitro.active);
    el("charge").textContent = charge + "%";
  }
  const grade = el("grade");
  grade.hidden = !driver;
  if (driver) {
    const percent =
      Math.round(Math.tan(f.body.rotation.x) * (f.v < -0.1 ? -1000 : 1000)) /
      10;
    grade.textContent = (percent > 0 ? "+" : "") + percent.toFixed(1) + "%";
    grade.classList.toggle("downhill", percent < 0);
    grade.classList.toggle("level", percent === 0);
  }
  const neutral = f.rollover?.active || km === 0;
  el("model").textContent = driver
    ? driver.model +
      "   /   " +
      (neutral ? "N" : f.v < -0.1 ? "R" : "D" + gear(f.v))
    : gun
      ? "02   /   NOVA"
      : "01   /   PULSE";
  el("life").style.transform = "scaleX(" + player.hp / playerHP + ")";
  el("armor").style.transform =
    "scaleX(" + (driver ? driver.hp / playerHP : 1) + ")";
  const flip = !failed && !!driver && canFlip(driver);
  const mode = flip ? "flip" : String(!!driver);
  if (el("controls").dataset.mode !== mode) {
    el("armor").parentElement!.style.visibility = driver ? "" : "hidden";
    touch.setDriving(!!driver, flip);
    el("controls").dataset.mode = mode;
    el("controls").innerHTML = flip
      ? "<kbd>F</kbd>Flip car"
      : driver
        ? "<kbd>WASD</kbd>Drive<kbd>Space</kbd>Brake<kbd>Shift</kbd>Nitro<kbd>B</kbd>Horn<kbd>F</kbd>Exit<kbd>H</kbd>Controls"
        : "<kbd>WASD</kbd>Move<kbd>Click</kbd>Fire<kbd>F</kbd>Enter<kbd>H</kbd>Controls";
    el("cross").style.display = driver ? "none" : "block";
  }
  const n = goal();
  el("objective").classList.toggle("waypoint", !!waypoint);
  if (n) {
    const height = waypoint ? terrain.height(n.x, n.z) : stops[stage].height;
    const p = Vector3.TransformCoordinates(
        new Vector3(n.x, height + 2, n.z),
        scene.getTransformMatrix(),
      ),
      m = dist(f.x, f.z, n.x, n.z);
    const x =
      p.z > 1 ? (p.x > 0 ? 0.06 : 0.94) : clamp(0.5 + p.x * 0.5, 0.06, 0.94);
    const marker = el("objective").style;
    marker.setProperty("--target-x", x * 100 + "%");
    marker.setProperty(
      "--target-y",
      clamp(0.5 - p.y * 0.5 - 0.045, 0.23, 0.55) * 100 + "%",
    );
    el("meters").textContent = distanceLabel(m);
  }
}
const ride = new RideCamera();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const cameraOffset = Vector3.Zero(),
  cameraTarget = Vector3.Zero();
// Use actual display intervals, independent of fixed physics ticks and the
// simulation's delta clamp. Start a fresh window after loading or a pause.
let sampleStart: number | undefined,
  frameCount = 0;
function measureFrames(now: number) {
  if (sampleStart === undefined) {
    sampleStart = now;
    frameCount = 0;
    return;
  }
  frameCount++;
  const elapsed = now - sampleStart;
  if (elapsed < 1000) return;
  const fps = (1000 * frameCount) / elapsed;
  sampleStart = now;
  frameCount = 0;
  if (showFps) el("fps").textContent = Math.round(fps) + " FPS";
  if (adjustQuality(fps)) {
    resize();
    sceneryChanged = true;
  }
}
let enclosure = 0;
let prev = performance.now(),
  lead = 0,
  lastHud = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = clamp((now - prev) / 1000, 0, 0.1) * (radio.dial.open ? 0.2 : 1);
  prev = now;
  if (paused) return;
  measureFrames(now);
  // Integrate up to the first tick at or beyond the display time.
  // A fractional frame uses both bounding poses, without waiting an
  // extra tick for input or predicting motion through an obstacle.
  lead -= dt;
  while (lead < -1e-9) {
    step(1 / 60);
    lead += 1 / 60;
  }
  const back = Math.max(0, lead * 60);
  // Fade the world under the HUD. Controls and physics remain live.
  const reveal = Math.min(
    smoothstep(t - arrived, 0, 0.65),
    failed ? smoothstep(failed.until - t, 0, 0.4) : 1,
  );
  if (reveal < 1 || canvas.style.opacity)
    canvas.style.opacity = reveal === 1 ? "" : String(reveal);
  const f = driver ?? player;
  updateAudio(f);
  if (back)
    for (const o of actors) if (o.active) o.motion.present(o.body, back);
  const { x, y, z } = f.body.position;
  const yaw = look - followYaw * back;
  const covered = Number(f.road.span?.kind === "tunnel");
  enclosure += (covered - enclosure) * (1 - Math.exp(-dt * 5));
  if (Math.abs(covered - enclosure) < 0.001) enclosure = covered;
  effects.update(dt);
  const shot = driver || failed ? undefined : queued;
  queued = undefined;
  const time = t - lead;
  if (shot !== undefined) {
    lastShot = time;
    lastGun = shot;
  }
  if (driver || failed) {
    focus = 0;
    lastShot = -Infinity;
  }
  const age = time - lastShot;
  const aiming = lookingAround() || age < 0.85;
  if (!driver && !failed)
    focus += (Number(aiming) - focus) * (1 - Math.exp(-dt * 9));
  const kick =
    (lastGun ? 0.21 : 0.115) *
    Math.min(1, age / 0.033) *
    Math.exp(-Math.max(0, age - 0.033) / (lastGun ? 0.084 : 0.046));
  // Keep the same over-the-shoulder sightline at every walk distance.
  const distance = view.distance;
  const shoulder = innerWidth < innerHeight ? 1 : 0.62;
  const d = driver
      ? distance.drive
      : distance.walk + (shoulder - distance.walk) * focus,
    h = driver ? Math.min(distance.height, 3.3 - enclosure * 0.65) : 1.65;
  const side = driver ? 0 : clamp((0.7 * innerWidth) / innerHeight, 0.36, 0.54);
  const offset = cameraOffset.set(
    sin(yaw) * d + cos(yaw) * side,
    0,
    cos(yaw) * d - sin(yaw) * side,
  );
  let aimOffset = 0,
    viewPitch = 0;
  if (driver) {
    ride.sample(f.road.height, x, y, z, offset.x, offset.z);
    // Include the camera’s small spring stroke in the obstruction test.
    const stroke = reducedMotion.matches
      ? 0
      : driver.suspension!.cameraOffset(back);
    offset.y = ride.eye - y + 0.8 * stroke;
    aimOffset = ride.target - y + 0.35 * stroke;
  } else {
    // Move along the sightline while shouldering the pistol.
    const grade = f.road.grade(x, z, sin(yaw), cos(yaw));
    const slope = Math.tan(pitch) + grade;
    offset.y = d * slope;
    viewPitch = Math.atan(slope) - kick * 0.095;
  }
  // Only terrain follow is filtered. Cast from the actual actor to the
  // adjusted eye and shorten the boom immediately when obstructed.
  const collision = world.castRay(
    new R.Ray(vec(x, z, y + h), offset),
    1 + 1.8 / d,
    true,
    undefined,
    undefined,
    f.c,
  );
  if (collision) {
    // The physical wall sits behind the projecting shopfronts and balconies.
    const obstacle = hits.get(collision.collider.handle);
    const clearance =
      obstacle && "kind" in obstacle && obstacle.kind === "building"
        ? obstacle.footprint
          ? 1.46 // Mapped storefronts have a fixed 16 m facade scale.
          : 0.16 + (1.3 * Math.max(obstacle.w, obstacle.d)) / 16
        : 0.22;
    const fraction = clamp(collision.timeOfImpact - clearance / d, 0.04, 1);
    offset.scaleInPlace(fraction);
    // On a vertical curve the height correction scales with distance
    // squared. Aim back toward the car as a wall pushes the camera in.
    aimOffset *= fraction * fraction;
  }
  if (driver)
    viewPitch =
      pitch -
      followPitch * back +
      Math.atan2(offset.y - aimOffset, Math.hypot(offset.x, offset.z));
  camera.position.set(x + offset.x, y + h + offset.y, z + offset.z);
  camera.setTarget(
    cameraTarget.set(
      camera.position.x - sin(yaw) * cos(viewPitch),
      camera.position.y - sin(viewPitch),
      camera.position.z - cos(yaw) * cos(viewPitch),
    ),
  );
  if (!driver) {
    const slide =
      lastGun === gun
        ? 0.042 *
          Math.min(1, age / 0.023) *
          Math.max(0, 1 - (age - 0.023) / 0.064)
        : 0;
    const muzzle = poseGun(
      shot ?? gun,
      aiming ? yaw : player.body.rotation.y,
      viewPitch + (aiming ? 0 : 0.048 * (1 - focus)),
      kick,
      slide,
    );
    if (shot !== undefined)
      shoot(muzzle, cameraTarget.subtract(camera.position).normalize(), !!shot);
  }
  boostCamera(dt, nitro.active, !!driver && !failed);
  flames(nitro.active ? driver : null, time);
  moveSun(x, y, z, time, enclosure);
  stream(x, z, t, sceneryChanged);
  updateBeams(
    x,
    z,
    failed || driver?.rollover?.active ? null : (driver?.body ?? null),
    enclosure,
  );
  sceneryChanged = false;
  draw(x, y, z);
  if (back) for (const o of actors) if (o.active) o.motion.restore(o.body);
  showAirtime();
  if (t >= lastHud) {
    hud(f);
    lastHud = t + 1 / 30;
  }
}
step(1 / 60);
stream(hero.x, hero.z, t, true);
moveSun(hero.x, hero.body.position.y, hero.z);
progress(92, "Preparing graphics");
await scene.whenReadyAsync();
// Paint the completed bar for one frame before revealing the game.
await new Promise(requestAnimationFrame);
progress(100, "Ready");
await new Promise(requestAnimationFrame);
prev = performance.now();
el("load").remove();
requestAnimationFrame(frame);

// The first block and its actors are playable before the rest of the fleet
// arrives. Spread model instantiation over frames so it can't block input
// and rendering for the entire batch.
void fetchActors(restCast)
  .then(async () => {
    for (let i = cars.length; i < 14; i++) {
      await new Promise(requestAnimationFrame);
      const o = makeCar(i);
      enable(o, false);
      cars.push(o);
    }
    for (let i = people.length; i < 25; i++) {
      await new Promise(requestAnimationFrame);
      const o = makePerson(i);
      enable(o, false);
      people.push(o);
    }
  })
  .catch((e) => console.warn("Extra traffic unavailable", e));
