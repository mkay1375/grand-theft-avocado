import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { paint, random } from "./art";
import { terrain } from "./city";
import { Shape, type Point } from "./geometry";
import { blend, surface } from "./render";

// Roads follow a continuous height field, separate from Rapier's colliders.
export function groundHit(from: Vector3, dir: Vector3, distance: number) {
  const below = (d: number) =>
    from.y + dir.y * d <=
    terrain.height(from.x + dir.x * d, from.z + dir.z * d);
  for (let lo = 0; lo < distance; lo += 1) {
    let hi = Math.min(lo + 1, distance);
    if (!below(hi)) continue;
    for (let i = 0; i < 9; i++) {
      const m = (lo + hi) / 2;
      if (below(m)) hi = m;
      else lo = m;
    }
    return hi;
  }
}

function flashMap() {
  return paint(128, 128, (c) => {
    c.translate(64, 64);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    g.addColorStop(0, "#fffff8");
    g.addColorStop(0.16, "#fffccd");
    g.addColorStop(0.32, "#ffae3890");
    g.addColorStop(0.55, "#ff8e341c");
    g.addColorStop(0.76, "#ff7b2c05");
    g.addColorStop(1, "#ff501000");
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
    c.globalCompositeOperation = "lighter";
    const rand = random(18);
    for (let i = 0; i < 18; i++) {
      c.rotate(rand() * 1.25);
      c.save();
      c.scale(0.5 + rand() * 0.49, 0.04 + rand() * 0.16);
      c.fillRect(0, -64, 64, 128);
      c.restore();
    }
  });
}

function smokeMap() {
  const rand = random(96);
  return paint(128, 128, (c) => {
    for (let i = 0; i < 48; i++) {
      const a = rand() * Math.PI * 2,
        r = rand() * 39;
      const x = 64 + Math.sin(a) * r,
        y = 64 + Math.cos(a) * r;
      const g = c.createRadialGradient(x, y, 0, x, y, 10 + rand() * 15);
      g.addColorStop(0, "#ffffff55");
      g.addColorStop(1, "#ffffff00");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  });
}

function casing() {
  const brass = new Shape();
  const point = (i: number, z: number, r: number): Point => [
    r * Math.cos((i * Math.PI) / 5),
    r * Math.sin((i * Math.PI) / 5),
    z,
  ];
  for (let i = 0; i < 10; i++) {
    const a = point(i, 0.013, 0.006),
      b = point(i + 1, 0.013, 0.006);
    brass.quad(
      a,
      point(i, -0.013, 0.006),
      point(i + 1, -0.013, 0.006),
      b,
      "#e0ad55",
    );
    brass.quad(a, b, [0, 0, 0.013], [0, 0, 0.013], "#fcce71");
    brass.quad(
      point(i + 1, -0.013, 0.006),
      point(i, -0.013, 0.006),
      [0, 0, -0.013],
      [0, 0, -0.013],
      "#302622",
    );
  }
  return brass.mesh(
    surface("brass", "#ffffff", undefined, 0.3, 0.73),
    false,
    false,
  );
}

export function gunfire() {
  const rand = random(156);
  const flash = blend(surface("muzzle flash", "#ffffff", flashMap()));
  const smoke = blend(surface("smoke", "#ffffff", smokeMap()));
  const spark = surface("spark", "#ffc56b");
  flash.unlit = smoke.unlit = spark.unlit = true;
  flash.backFaceCulling = smoke.backFaceCulling = false;
  flash.alphaMode = Constants.ALPHA_ADD;
  flash.albedoColor.set(3.2, 2.2, 1.4);
  smoke.albedoColor.set(0.5, 0.46, 0.42);
  spark.emissiveColor.set(1.8, 0.51, 0.05);
  function sprite(mat: typeof smoke) {
    const m = new Shape()
      .quad([-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0])
      .mesh(mat, false, false);
    m.billboardMode = Mesh.BILLBOARDMODE_ALL;
    return m;
  }
  const meshSize = (m: Mesh, size: number, f: number) =>
    size * (m.material === smoke ? 0.32 + f : 1 - 0.65 * f);
  // Oldest slot is recycled first. No timers run while the game is paused.
  function pool(count: number, make: () => Mesh) {
    const first = make();
    const slots = Array.from({ length: count }, (_, i) => {
      const mesh = i ? first.clone(first.name) : first;
      mesh.setEnabled(false);
      return {
        mesh,
        velocity: Vector3.Zero(),
        age: 0,
        life: 0,
        size: 1,
        alpha: 1,
      };
    });
    let cursor = 0;
    function emit(
      origin: Vector3,
      v: Vector3,
      life: number,
      size = 1,
      alpha = 1,
    ) {
      const p = slots[cursor];
      cursor = (cursor + 1) % count;
      p.mesh.position.copyFrom(origin);
      p.mesh.setEnabled(true);
      p.mesh.scaling.setAll(meshSize(p.mesh, size, 0));
      p.mesh.visibility = alpha;
      p.velocity.copyFrom(v);
      p.life = life;
      p.size = size;
      p.alpha = alpha;
      p.age = 0;
      return p.mesh;
    }
    return { slots, emit };
  }
  const fire = pool(1, () => sprite(flash));
  const clouds = pool(10, () => sprite(smoke));
  const shells = pool(6, casing);
  const sparks = pool(6, () =>
    new Shape()
      .box("#ffffff", 0, 0, 0, 0.009, 0.009, 0.08)
      .mesh(spark, false, false),
  );
  const particles = [
    ...fire.slots,
    ...clouds.slots,
    ...shells.slots,
    ...sparks.slots,
  ];

  function shoot(origin: Vector3, dir: Vector3, heavy: boolean) {
    const right = new Vector3(-dir.z, 0, dir.x).normalize();
    const size = (heavy ? 0.48 : 0.31) * (0.86 + 0.28 * rand());
    fire.emit(origin.add(dir.scale(0.075)), dir.scale(2), 0.037, size);
    for (let i = 0; i < 2; i++) {
      const drift = dir
        .scale(0.25 + rand() * 0.7)
        .addInPlace(right.scale(rand() * 0.36 - 0.18));
      drift.y += 0.22 + rand() * 0.3;
      clouds.emit(origin, drift, 0.32 + rand() * 0.22, size * 1.35, 0.28);
    }
    const eject = right
      .scale(1.6 + rand() * 0.8)
      .subtractInPlace(dir.scale(0.6));
    eject.y = 1.5 + rand() * 0.7;
    const shell = shells.emit(
      origin.subtract(dir.scale(heavy ? 0.18 : 0.12)),
      eject,
      1.08,
    );
    shell.rotation.set(0, rand() * 6, 0);
  }
  function impact(point: Vector3, normal: Vector3, metal: boolean) {
    const origin = point.add(normal.scale(0.025));
    if (metal)
      for (let i = 0; i < 6; i++) {
        const v = normal.scale(3 + rand() * 3);
        v.x += rand() * 5 - 2.5;
        v.y += rand() * 5 - 1.6;
        v.z += rand() * 5 - 2.5;
        sparks.emit(origin, v, 0.08 + rand() * 0.1).lookAt(origin.add(v));
      }
    const dust = clouds.emit(
      origin,
      normal.scale(0.54),
      0.44,
      metal ? 0.46 : 0.88,
      0.83,
    );
    dust.position.y += 0.04;
  }
  function update(dt: number) {
    for (const p of particles) {
      if (!p.life) continue;
      const m = p.mesh;
      p.age += dt;
      if (p.age >= p.life) {
        p.life = 0;
        m.setEnabled(false);
        continue;
      }
      const f = p.age / p.life,
        v = p.velocity;
      m.position.addInPlaceFromFloats(v.x * dt, v.y * dt, v.z * dt);
      if (m.material === smoke || m.material === flash) {
        m.visibility = p.alpha * (1 - f) ** 2;
        m.scaling.setAll(meshSize(m, p.size, f));
        v.y += dt * 0.68;
      } else {
        v.y -= 9.81 * dt;
        if (m.material === spark) continue;
        m.rotation.x += dt * 24;
        m.rotation.z += dt * 17;
        const floor = terrain.height(m.position.x, m.position.z) + 0.01;
        if (m.position.y < floor) {
          m.position.y = floor;
          v.y = Math.abs(v.y) * 0.32;
          v.scaleInPlace(0.7);
        }
      }
    }
  }
  function clear() {
    for (const p of particles) {
      p.life = 0;
      p.mesh.setEnabled(false);
    }
  }
  return { shoot, impact, update, clear };
}

// Synthesize once per pistol. The short crack sits above a lower pressure
// pulse, two mechanical clicks and a band-limited street reflection.
const reports: AudioBuffer[] = [];
export function gunshot(context: AudioContext, heavy: boolean) {
  const index = Number(heavy);
  const rate = context.sampleRate;
  let buffer = reports[index];
  if (!buffer) {
    buffer = reports[index] = context.createBuffer(
      1,
      Math.ceil(rate * 0.56),
      rate,
    );
    const pcm = buffer.getChannelData(0);
    const rand = random(382 + index);
    let low = 0,
      mid = 0;
    const decay = (t: number, d: number) => (t < 0 ? 0 : Math.exp(-t / d));
    for (let i = 0; i < pcm.length; i++) {
      const t = i / rate,
        n = rand() * 2 - 1;
      mid += (n - mid) * (1 - Math.exp(-12000 / rate));
      low += (mid - low) * (1 - Math.exp(-1600 / rate));
      const crack =
        0.46 * n * decay(t, 0.007) + mid * decay(t, heavy ? 0.035 : 0.021);
      const thump = Math.sin(
        2 * Math.PI * ((heavy ? 63 : 101) * t + 2.7 * (1 - decay(t, 0.013))),
      );
      const body = (0.33 * thump + 1.5 * low) * decay(t, heavy ? 0.055 : 0.032);
      const clicks =
        (n - mid) * 0.16 * (decay(t - 0.032, 0.004) + decay(t - 0.084, 0.006));
      const echo =
        (low * 0.65 + mid * 0.1) *
        (decay(t - 0.068, 0.11) + decay(t - 0.117, 0.078));
      pcm[i] = 0.64 * Math.tanh(crack + body + clicks + echo);
    }
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = 0.96 + Math.random() * 0.08;
  source.connect(context.destination);
  source.start();
  return source;
}
