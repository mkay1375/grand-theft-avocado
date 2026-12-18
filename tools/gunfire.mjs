import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

// Stop the display loop so a short flash and a slide cycle can be sampled
// at known times even on a machine rendering below 30 FPS.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4213, hmr: false },
  plugins: [
    {
      name: "gunfire-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source.replaceAll("requestAnimationFrame(frame);", "") +
            `
        window.sim={ scene,recover,player,people,fire,enter,playing,pause,toggleSound,trace,terrain,Vector3,
          select(id){gun=id}, faceForward(){look=0;pitch=0.09},
          advance(n){while(n>0){const count=Math.min(n,6);frame(prev+count*1000/60); n-=count}},
          panel(x,z){
            const {position:p}=player.body;
            const c=world.createCollider(R.ColliderDesc.cuboid(0.13,0.65,0.04)
              .setTranslation(p.x+x,p.y+1.35,p.z-z));
            const target={kind:"sign",hp:1000};
            hits.set(c.handle,target);
            return target;
          }
        };`
          );
      },
    },
  ],
});

function verify() {
  const {
    scene,
    player,
    people,
    fire,
    enter,
    select,
    advance,
    panel,
    faceForward,
    playing,
    pause,
    toggleSound,
    trace,
    Vector3,
    terrain,
  } = window.sim;
  const check = (test, msg) => {
    if (!test) throw Error(msg);
  };
  const node = (name) =>
    player.body.getChildTransformNodes().find((n) => n.name === name);
  const live = (name) =>
    scene.meshes.filter((m) => m.name === name && m.isEnabled());
  const flash = () => live("muzzle flash")[0];
  fire();
  advance(1);
  check(!flash() && !node("Pulse").isEnabled(), "Fired from a car");
  enter();
  faceForward();
  advance(3);
  check(
    node("Pulse").isEnabled() && !node("Nova").isEnabled(),
    "Wrong initial pistol",
  );
  const other = people[0].body.getChildMeshes().find((m) => m.name === "right");
  check(
    node("right").geometry !== other.geometry,
    "Player grip changed shared hands",
  );

  const target = panel(0.54, 6);
  advance(1);
  fire();
  advance(1);
  check(
    target.hp === 974 && live("spark").length > 0,
    "Missed metal target under crosshair",
  );
  const muzzle = node("Pulse muzzle").getAbsolutePosition().clone();
  check(
    flash() && flash().position.subtract(muzzle).length() < 0.1,
    "Flash detached from barrel",
  );
  check(
    playing.size === 1 && live("brass").length === 1,
    "Missing report or case",
  );
  pause();
  advance(6);
  check(
    !playing.size && flash(),
    "Pause advanced effects or left shot playing",
  );
  pause();
  fire();
  advance(2);
  check(
    node("Pulse slide").position.z > 0.02 &&
      node("Pulse muzzle").getAbsolutePosition().y > muzzle.y,
    "Missing slide travel or recoil",
  );
  advance(10);
  check(
    !flash() && target.hp === 974 && node("Pulse slide").position.z === 0,
    "Broken cooldown or recovery",
  );

  select(1);
  toggleSound();
  advance(2);
  check(
    !node("Pulse").isEnabled() && node("Nova").isEnabled(),
    "Weapon swap left stale meshes",
  );
  fire();
  advance(1);
  check(target.hp === 894 && !playing.size, "Incorrect Nova damage or mute");
  advance(22);
  fire();
  advance(13);
  check(target.hp === 894, "Nova fired during cooldown");
  // This narrow panel is outside the camera ray, inside the extended arm.
  const cover = panel(0.1, 0.49);
  advance(1);
  fire();
  // A swap between input and rendering must not change this shot.
  select(0);
  advance(1);
  check(
    cover.hp === 920 &&
      target.hp === 894 &&
      flash().position.z > player.z - 0.49,
    "Shot or flash passed through nearby cover",
  );
  const down = trace(
    player.body.position.add(new Vector3(0, 1.3, 0)),
    new Vector3(0, -1, 0),
    10,
  );
  check(
    Math.abs(down.end.y - terrain.height(down.end.x, down.end.z)) < 0.003,
    "Shot passed through pavement",
  );

  const effects = () =>
    scene.meshes.filter((m) =>
      ["brass", "spark", "smoke", "muzzle flash"].includes(m.name),
    );
  const count = effects().length;
  advance(36);
  for (let i = 0; i < 9; i++) {
    fire();
    advance(12);
  }
  check(
    cover.hp === 686 && effects().length === count,
    `Expected 686 HP and ${count} slots, got ${cover.hp} HP and ${effects().length} slots`,
  );
  advance(72);
  check(!effects().some((m) => m.isEnabled()), "Effects did not expire");
  enter();
  advance(1);
  check(
    !node("Pulse").isEnabled() && !node("Nova").isEnabled(),
    "Visible weapon after entering car",
  );
  return count;
}

let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 800, height: 480 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim !== undefined);
  await page.keyboard.press("w");
  const slots = await page.evaluate(verify);
  await page.keyboard.press("f");
  await page.evaluate(() => window.sim.advance(3));
  await page.mouse.move(400, 240);
  await page.mouse.down({ button: "right" });
  await page.mouse.click(400, 240);
  await page.evaluate(() => window.sim.advance(1));
  assert(
    await page.evaluate(() =>
      window.sim.scene.getMeshByName("muzzle flash").isEnabled(),
    ),
    "Cannot shoot while holding right mouse to aim",
  );
  await page.mouse.up({ button: "right" });
  await page.evaluate(() => window.sim.recover());
  assert(
    await page.evaluate(
      () => !window.sim.scene.getMeshByName("muzzle flash").isEnabled(),
    ),
    "Recovery kept stale effects",
  );
  assert.deepEqual(errors, []);
  console.log("Gunfire checks passed", { slots });
} finally {
  await browser?.close();
  await server.close();
}
