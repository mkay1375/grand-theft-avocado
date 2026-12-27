import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Run real Rapier collisions on a clear stretch of Shariati. Only the
// test build inserts a barrier and advances the fixed clock manually.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4574, hmr: false },
  plugins: [
    {
      name: "rollover",
      enforce: "pre",
      transform(source, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return (
          source.replaceAll("requestAnimationFrame(frame);", "") +
          `
        const tilt = hero.chassis.parent;
        const dt = 1/60;
        const deck = {name:"Test bridge",kind:"bridge",x:-19,z:535,u:-19,v:300,w:18,
          a:-1,b:-2,y0:6,y1:6,oneWay:0};
        window.testRoll = {
          reset() {
            recover();
            for (const o of actors) if (o !== hero) enable(o, false);
            updateAt = Infinity;
            keys.clear();
          },
          corner() {
            this.reset();
            hero.rb.setLinvel(vec(0, -22), true);
            const angles=[];
            for(const key of ["KeyA", "KeyD"]) {
              keys.add(key);
              for(let i=0; i<32; i++) {
                step(dt);
                if(hero.rollover.active || hero.suspension.unloaded)
                  throw Error("Normal steering lifted the car");
              }
              angles.push(hero.chassis.rotation.z);
              keys.delete(key);
            }
            return angles;
          },
          start(speed, heading, raised = false) {
            this.reset();
            look = heading;
            place(hero, -19, 523, heading, raised ? deck : undefined);
            const side = Math.sign(heading);
            const wall = world.createCollider(
              R.ColliderDesc.cuboid(side ? 0.25 : 10, 1, side ? 10 : 0.25)
                .setTranslation(hero.x - side * 4, hero.body.position.y + 1, hero.z - 5)
            );
            hero.rb.setLinvel(vec(-sin(heading)*speed,-cos(heading)*speed), true);
            for(let i=0; i<16 && hero.hp===playerHP; i++) step(dt);
            world.removeCollider(wall,false);
            crime(1);
            return this.state();
          },
          state() {
            const {x,z,a,hp,body,rb,suspension,rollover,c} = hero;
            const v = rb.linvel();
            const angle = rollover.angle;
            return {x,z,a,hp,y:body.position.y,speed:Math.hypot(v.x,v.z),cash,wanted,driver:driver===hero,
              rest:rollover.resting,angle,flip:canFlip(hero),roll:tilt.rotation.z,
              traction:suspension.traction,air:suspension.airborne,
              bonus:airtime.amount,boost:nitro.active,raised:hero.road.span===deck,
              collider:Math.abs(c.rotationWrtParent().z - sin(angle/2)),
              lift:c.translationWrtParent().y};
          },
          advance(ticks) {
            for(let i=0;i<ticks;i++) step(dt);
            hud(hero);
            return this.state();
          },
          roof() {
            this.reset();
            // Jump from the Shariati crest onto a collider above the street,
            // then stop and take the same side impact as the wall test.
            const a=Math.atan2(-5,71);
            place(hero,-12,326,a);
            loadPhysics(hero.x,hero.z);
            const roof=world.createCollider(
              R.ColliderDesc.cuboid(3,0.1,5).setTranslation(-10,-13.05,280)
            );
            hero.rb.setLinvel(vec(-43*sin(a),-43*cos(a)),true);
            for(let i=0;i<110;i++){
              step(dt);
              if (hero.z < 286 && !hero.suspension.airborne && hero.suspension.clearance > 0.06) break;
            }
            const height=hero.body.position.y;
            hero.rb.setLinvel(vec(0,0), true);
            hero.rollover.impact(14);
            const resting=this.advance(180);
            enter();
            const upright=this.advance(30);
            world.removeCollider(roof,false);
            const road=this.advance(60);
            return {height,resting,upright,road};
          },
          blocked() {
            this.start(30,0.7);
            this.advance(350);
            const {x,z,a,body} = hero;
            // A narrow post clears the side-lying car but would intersect
            // the volume between its doors if we tried to right it here.
            const post = world.createCollider(
              R.ColliderDesc.cuboid(0.04,0.4,0.04)
                .setTranslation(x+0.9*cos(a),body.position.y+0.8,z-0.9*sin(a))
            );
            step(dt);
            const before = this.state();
            enter();
            const blocked = this.state();
            world.removeCollider(post,false);
            step(dt);
            enter();
            return { before, blocked, after: this.state() };
          },
          async draw() {
            arrived=t-1;
            look=hero.a-0.88;
            lead=lastHud=0;
            frame(prev);
            await scene.whenReadyAsync();
            frame(prev);
          },
          enter, keys, recover, hero, step,
        };
      `
        );
      },
    },
  ],
});
const screenshots = process.argv.includes("--screenshots");
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const errors = [];
  async function open(mobile) {
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 920, height: 450 }
        : { width: 1360, height: 800 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0] + "?quality=high&hour=14");
    await page.waitForFunction(() => window.testRoll);
    return page;
  }
  const page = await open(false);
  const lean = await page.evaluate(() => window.testRoll.corner());
  assert(lean[0] < -0.01 && lean[1] > 0.01, "Missing cornering load transfer");
  const results = await page.evaluate(() => {
    const sim = window.testRoll;
    const tests = [
      [50, 0],
      [10, 0.7],
      [30, 0.7],
      [42, 0.7],
      [42, -0.7],
      [65, 0.78],
    ];
    return tests.map(([speed, heading]) => {
      const first = sim.start(speed, heading);
      let peak = 0,
        gap = 0,
        err = 0,
        upside = false;
      for (let i = 0; i < 240; i++) {
        const prev = sim.state();
        sim.step(1 / 60);
        const s = sim.state();
        sim.hero.suspension.present(0.5);
        const half = sim.hero.chassis.parent.rotation.z;
        const angularStep = Math.atan2(
          Math.sin(s.angle - prev.angle),
          Math.cos(s.angle - prev.angle),
        );
        const interpolationError = Math.abs(
          Math.sin(half - s.angle + angularStep / 2),
        );
        sim.hero.suspension.present(0);
        if (s.air || s.bonus || (s.angle && s.traction))
          throw Error("Rollover gave airtime or traction");
        peak = Math.max(peak, Math.abs(s.angle));
        gap = Math.max(gap, Math.abs(angularStep));
        err = Math.max(
          err,
          s.collider,
          Math.abs(s.angle - s.roll),
          interpolationError,
        );
        if (Math.abs(s.angle) > 3) {
          const axles = sim.hero.body
            .getChildTransformNodes()
            .filter((n) => n.name === "axle" && n.isEnabled());
          const origin = sim.hero.body.position.y;
          upside ||=
            axles.length === 4 &&
            axles.every(
              (n) =>
                n.computeWorldMatrix(true).getTranslation().y > origin + 0.7,
            );
        }
      }
      return { first, peak, gap, err, upside, end: sim.state() };
    });
  });
  const [head, light, side, left, right, full] = results;
  for (const run of results) {
    assert(run.first.hp < 200, "Missed test barrier");
    assert(run.err < 1e-6 && run.gap < 0.14, JSON.stringify(run));
  }
  assert.equal(head.peak, 0, "Head-on crash created a sideways impulse");
  assert.equal(light.peak, 0, "Light glancing hit rolled the car");
  assert.equal(side.end.angle, Math.PI / 2);
  assert.equal(left.end.angle, Math.PI);
  assert.equal(right.end.angle, -Math.PI);
  assert(
    left.upside && right.upside,
    "Tyres failed to turn over with the chassis",
  );
  assert(
    full.peak > 6.1 && full.end.angle === 0 && full.end.traction === 1,
    JSON.stringify(full),
  );

  for (const mobile of [false, true]) {
    const p = mobile ? await open(true) : page;
    const before = await p.evaluate(() => {
      const sim = window.testRoll;
      const first = sim.start(42, 0.7);
      sim.keys.add("KeyW");
      sim.keys.add("ShiftLeft");
      sim.keys.add("KeyD");
      sim.enter();
      const moving = sim.advance(45);
      if (
        !moving.driver ||
        moving.flip ||
        moving.a !== first.a ||
        moving.boost ||
        moving.speed >= first.speed
      )
        throw Error("Drove, exited or flipped while tumbling");
      sim.keys.clear();
      return sim.advance(315);
    });
    assert(before.flip && before.rest && before.speed < 0.05);
    assert.equal(before.angle, Math.PI);
    assert.equal(await p.locator("#interact").textContent(), "Flip");
    assert.match(await p.locator("#controls").textContent(), /F.*Flip car/);
    if (screenshots) {
      await p.evaluate(() => window.testRoll.draw());
      await p.screenshot({
        path:
          "releases/verification/rollover" + (mobile ? "-touch" : "") + ".png",
      });
    }
    if (mobile) await p.tap("#interact");
    else await p.keyboard.press("f");
    const after = await p.evaluate(() => window.testRoll.state());
    for (const k of [
      "x",
      "y",
      "z",
      "a",
      "hp",
      "wanted",
      "cash",
      "driver",
      "raised",
    ])
      assert.equal(after[k], before[k], k + " changed during flip");
    assert(after.traction === 1 && !after.angle && !after.roll && !after.flip);
    assert(after.collider < 1e-6 && Math.abs(after.lift - 0.71) < 1e-6);
  }
  const roof = await page.evaluate(() => window.testRoll.roof());
  assert(
    roof.resting.flip && roof.resting.angle === Math.PI / 2,
    JSON.stringify(roof),
  );
  assert(Math.abs(roof.resting.y - roof.height) < 0.002);
  assert(Math.abs(roof.resting.lift - 1.03) < 1e-5);
  assert(Math.abs(roof.upright.y - roof.height) < 0.002);
  assert(
    roof.upright.driver &&
      !roof.upright.angle &&
      !roof.upright.air &&
      roof.upright.traction === 1,
  );
  assert.equal(roof.upright.x, roof.resting.x);
  assert.equal(roof.upright.z, roof.resting.z);
  assert(roof.road.y < roof.height - 0.05 && !roof.road.air);
  const space = await page.evaluate(() => window.testRoll.blocked());
  assert(
    space.before.flip && space.blocked.flip && !space.after.angle,
    JSON.stringify(space),
  );
  const raised = await page.evaluate(() => {
    const sim = window.testRoll;
    sim.start(42, 0.7, true);
    const before = sim.advance(360);
    sim.enter();
    const after = sim.state();
    sim.start(42, 0.7);
    sim.advance(12);
    sim.recover();
    return { before, after, recovered: sim.state() };
  });
  assert(raised.before.flip && raised.after.raised && !raised.after.angle);
  assert.equal(raised.after.y, raised.before.y);
  assert(
    !raised.recovered.angle &&
      !raised.recovered.roll &&
      raised.recovered.traction === 1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Impact, full rotation, keyboard, touch and rooftop recovery passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
