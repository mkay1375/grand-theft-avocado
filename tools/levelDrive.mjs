// Exercise the game's fixed-step simulation and renderer. The hook is
// installed only by this Vite test, never in the shipped client.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 4416, hmr: false },
  plugins: [
    {
      name: "multilevel-drive",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source.replaceAll("requestAnimationFrame(frame);", "") +
          `
      import { spans } from "./structures";
      window.levels={
        ready:()=>scene.whenReadyAsync(),
        hero,player,enter,terrain,spans,camera,world,streaming,groundHit,Vector3,sameLevel,
        get driver(){return driver},
        async start(x,z,a,span) {
          await streaming.preload(x,z,1200,new AbortController().signal);
          streaming.update(x,z);
          place(hero,x,z,a,span);
          for(const o of actors) if(o!==hero) enable(o,false);
          updateAt=Infinity;
          loadPhysics(x,z);
          look=a;
          enclosure=Number(span?.kind==="tunnel");
          lead=0;
          step(1/60);
        },
        walkStart(x,z) {
          enter();
          if(driver)throw Error("Could not leave car for footbridge");
          place(player,x,z,0);
          loadPhysics(x,z);
        },
        advance(a,speed) {
          const o=driver??player;
          look=o.a=a;
          if(driver) {
            o.rb.setRotation(up(a),true);
            o.rb.setLinvel(vec(-sin(a)*speed,-cos(a)*speed),true);
          } else keys.add("KeyW");
          step(1/60);
        },
        launch(speed) {
          const o=hero;
          o.rb.setLinvel(vec(-sin(o.a)*speed,-cos(o.a)*speed),true);
        },
        coast(){
          step(1/60);
          const v=hero.rb.linvel();
          return Math.hypot(v.x,v.z);
        },
        draw(){
          const o=driver??player;
          look=o.a;
          arrived=t-1;
          lastHud=nextRoute=0;
          sceneryChanged=true;
          frame(prev+1000/60);
          return {eye:camera.position.y-o.road.height(camera.position.x,camera.position.z),
            rise:o.body.position.y-terrain.height(o.x,o.z),kind:o.road.span?.kind};
        }
      }
      `
        );
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 760 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + "?quality=medium&hour=14");
  await page.waitForFunction(() => window.levels);
  const shot = async (name) => {
    const view = await page.evaluate(async () => {
      const m = window.levels;
      m.draw();
      await m.ready();
      return m.draw();
    });
    assert(view.eye > 0.5 && view.eye < 4.2, JSON.stringify(view));
    await page.screenshot({ path: "releases/verification/" + name + ".png" });
    return view;
  };
  // Start underground, drive through the portal and climb onto the upper
  // deck without a teleport, even where the two approaches meet at grade.
  await page.evaluate(async () => {
    const { spans, start } = window.levels;
    const s = spans.find(
      (s) => s.x === -502 && s.z === 3064 && s.name === "Niayesh Tunnel",
    );
    await start(s.x, s.z, Math.atan2(s.x - s.u, s.z - s.v), s);
  });
  const tunnel = await shot("niayesh-exit");
  assert(tunnel.rise < -6 && tunnel.kind === "tunnel");
  const transition = await page.evaluate(() => {
    const { hero, advance, terrain } = window.levels;
    const seen = new Set();
    let jump = 0;
    for (let i = 0; i < 1200; i++) {
      const y = hero.body.position.y;
      const s = hero.road.span;
      if (!s) throw Error("Left road at " + [hero.x, hero.z]);
      seen.add(s.kind);
      if (s.kind === "bridge") break;
      advance(Math.atan2(hero.x - s.u, hero.z - s.v), 12);
      jump = Math.max(jump, Math.abs(y - hero.body.position.y));
    }
    return {
      seen: Array.from(seen),
      jump,
      offset: hero.body.position.y - terrain.height(hero.x, hero.z),
      x: hero.x,
      z: hero.z,
    };
  });
  console.log("Niayesh to Sadr", transition);
  assert.deepEqual(transition.seen, ["tunnel", "ramp", "bridge"]);
  assert(transition.jump < 0.25 && transition.offset > 5);
  const bridge = await shot("sadr-ascent");
  assert.equal(bridge.kind, "bridge");

  // Load the real scenery as well as the structure colliders. Launch
  // once at 112 km/h and coast so the test cannot mask a snag by setting
  // a fresh velocity on every tick. Include a merge, two stacked crossings
  // in both directions, a ground entrance and an exit at lane width.
  for (const [x, z, offset, run, entry = false, exit = false] of [
    [2185, 8430, 4, 108],
    [-418, 2892, 4, 49],
    [1526, 1860, 4, 79],
    [-4382, 2948, -2.5, 38],
    [-4362, 2920, 4, 62, false, true],
    [-1987, 5912, 4, 95],
    [-1948, 5868, 2.5, 41],
    [5097, 2101, -4, 22, true],
  ]) {
    const result = await page.evaluate(
      async ([x, z, offset, run, entry, exit]) => {
        const m = window.levels,
          o = m.hero;
        const s = m.spans.find((s) => s.x === x && s.z === z);
        const d = Math.hypot(s.u - x, s.v - z),
          dx = (s.u - x) / d,
          dz = (s.v - z) / d;
        const pad = entry ? -3 : 0.1;
        await m.start(
          x + pad * dx + offset * dz,
          z + pad * dz - offset * dx,
          Math.atan2(-dx, -dz),
          entry ? undefined : s,
        );
        const hp = o.hp,
          tx = o.x,
          tz = o.z;
        let loss = 0,
          last = 31,
          jump = 0;
        m.launch(last);
        for (let i = 0; i < 270 && Math.hypot(o.x - tx, o.z - tz) < run; i++) {
          const y = o.body.position.y,
            speed = m.coast();
          const span = o.road.span;
          const travel = Math.hypot(o.x - tx, o.z - tz);
          if (
            span
              ? span.name !== s.name
              : !((entry && travel < 4) || (exit && travel > 54))
          )
            throw Error("Lost " + s.name + " at " + [o.x, o.z]);
          loss = Math.max(loss, last - speed);
          jump = Math.max(jump, Math.abs(y - o.body.position.y));
          last = speed;
        }
        return {
          loss,
          jump,
          damage: hp - o.hp,
          covered: Math.hypot(o.x - tx, o.z - tz),
          ground: !o.road.span,
        };
      },
      [x, z, offset, run, entry, exit],
    );
    assert(
      result.covered >= run &&
        result.loss < 0.16 &&
        result.damage === 0 &&
        result.jump < 0.25 &&
        result.ground === exit,
      JSON.stringify({ x, z, ...result }),
    );
    if (x === 1526) await shot("sadr-outer-lane");
  }
  // Pass below the widened ramp over Sayyad Shirazi. A shallow
  // crossing can cover one outer lane several metres before the next.
  await page.evaluate(async () => {
    const m = window.levels,
      car = m.hero;
    for (const x of [2223, 2227, 2231]) {
      await m.start(x, 8364, 0);
      const hp = car.hp;
      let speed = 31;
      m.launch(speed);
      for (let i = 0; i < 100 && car.z > 8332; i++) {
        const next = m.coast();
        if (car.road.span || speed - next > 0.16 || car.hp !== hp)
          throw Error("Blocked under Sayyad Shirazi ramp at " + [car.x, car.z]);
        speed = next;
      }
      if (car.z > 8332) throw Error("Stopped short under Sayyad Shirazi ramp");
    }
  });
  console.log(
    "Clear high-speed passage on Sadr, Ebrahimzadeh, Hashemi, Hemmat, Gandhi and Sayyad Shirazi",
  );

  // Leave and re-enter a parked car on a deck and inside a tunnel. Driving
  // on a lower street at the same X/Z must still use its own elevation.
  for (const [name, x, z] of [
    ["Sadr Layered Highway", 425, 2269],
    ["Niayesh Tunnel", -2332, 2978],
  ]) {
    const result = await page.evaluate(
      async ([name, x, z]) => {
        const m = window.levels;
        const s = m.spans.find(
          (s) => s.x === x && s.z === z && s.name === name,
        );
        const a = Math.atan2(s.x - s.u, s.z - s.v);
        await m.start((s.x + s.u) / 2, (s.z + s.v) / 2, a, s);
        const y = m.hero.body.position.y;
        m.enter();
        if (
          m.driver ||
          m.player.road.span !== s ||
          Math.abs(m.player.body.position.y - y) > 0.3
        )
          throw Error("Exited onto the wrong level");
        m.enter();
        if (m.driver !== m.hero) throw Error("Re-entry failed");
        await m.start(m.hero.x, m.hero.z, a);
        for (let i = 0; i < 12; i++) m.advance(a, 7);
        return {
          ground: !m.hero.road.span,
          offset: y - m.hero.body.position.y,
        };
      },
      [name, x, z],
    );
    assert(result.ground && Math.abs(result.offset) > 5, name);
    await shot(name.startsWith("Sadr") ? "sadr-below" : "above-niayesh");
  }
  // The terrain varies by several metres above the same Resalat bore.
  // A patrol ahead is on our level. A car on the street above is not.
  const layers = await page.evaluate(async () => {
    const m = window.levels;
    const s = m.spans.find(
      (s) => s.x === -1987 && s.z === 6883 && s.kind === "tunnel",
    );
    await m.start(s.x, s.z, Math.atan2(s.x - s.u, s.z - s.v), s);
    const x = s.x + 0.7 * (s.u - s.x),
      z = s.z + 0.7 * (s.v - s.z);
    const actor = (span, y) => ({
      x,
      z,
      road: { span },
      body: { position: { y } },
    });
    return [
      m.sameLevel(m.hero, actor(s, m.hero.road.height(x, z))),
      m.sameLevel(m.hero, actor(undefined, m.terrain.height(x, z))),
    ];
  });
  assert.deepEqual(layers, [true, false]);

  // Aim past the outer parapet. The shot crosses deck height at 40 m,
  // well clear of the road. Only the lower terrain can intercept it.
  const contact = await page.evaluate(async () => {
    const m = window.levels;
    const s = m.spans.find(
      (s) => s.x === 425 && s.z === 2269 && s.kind === "bridge",
    );
    const x = (s.x + s.u) / 2,
      z = (s.z + s.v) / 2;
    const a = Math.atan2(s.x - s.u, s.z - s.v);
    await m.start(x, z, a, s);
    const from = new m.Vector3(x, m.hero.body.position.y + 1.6, z);
    const dir = new m.Vector3(Math.cos(a), -0.04, -Math.sin(a));
    const ground = m.groundHit(from, dir, 48);
    const hp = m.hero.hp;
    // Drive normally first, then strike the rail head-on. Deck sensors
    // must be harmless and a single impact must not be counted per panel.
    m.advance(a, 16);
    const undamaged = m.hero.hp === hp;
    for (let i = 0; i < 30 && m.hero.hp === hp; i++)
      m.advance(a + Math.PI / 2, 16);
    return { ground, undamaged, loss: hp - m.hero.hp };
  });
  assert.equal(contact.ground, undefined);
  assert(
    contact.undamaged && contact.loss > 0 && contact.loss < 15,
    JSON.stringify(contact),
  );

  // Walk up a mapped staircase, round its right-angle landing, cross
  // the road and descend on the far side. No car may use these steps.
  const walk = await page.evaluate(async () => {
    const m = window.levels;
    await m.start(-22, 523, 0);
    m.walkStart(-490.3, -504.3);
    let rise = 0;
    for (const [x, z] of [
      [-487, -490],
      [-506, -486],
      [-523.6, -497],
    ]) {
      const p = m.player;
      for (let i = 0; i < 500 && Math.hypot(p.x - x, p.z - z) > 0.06; i++) {
        m.advance(Math.atan2(p.x - x, p.z - z), 0);
        rise = Math.max(rise, p.body.position.y - m.terrain.height(p.x, p.z));
      }
      if (Math.hypot(p.x - x, p.z - z) > 0.1)
        throw Error(
          "Stuck on footbridge at " + [p.x, p.z] + " approaching " + [x, z],
        );
    }
    return { rise, ground: !m.player.road.span };
  });
  console.log("Footbridge", walk);
  assert(walk.ground && walk.rise > 5);
  assert.deepEqual(errors, []);
  console.log("Levels, camera clearance, ramps, exiting and re-entry passed");
} finally {
  if (browser) await browser.close();
  await server.close();
}
