import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

// Let real keyboard and touch events run between explicit simulation ticks.
const server = await createServer({
  cacheDir: "node_modules/.vite-services",
  server: { host: "127.0.0.1", port: 4197, hmr: false },
  plugins: [
    {
      name: "service-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source.replaceAll("requestAnimationFrame(frame);", "") +
            `
            updateAt = Infinity;
            for (const o of actors.slice(2)) enable(o, false);
            window.sim = {
              injure(amount) { damage(driver ?? player, amount); },
              setWanted(value) { wanted = value; },
              async moveTo(x, z) {
                await streaming.preload(x, z, 1060, new AbortController().signal);
                streaming.update(x, z);
                place(driver ?? player, x, z, 0);
                loadPhysics(x, z);
              },
              respawnState() {
                const shop = nearbyService(services, player, false);
                return {
                  onFoot: !driver && player.active,
                  shop: shop?.kind,
                  wanted,
                  parked: hero.active && hero.hp === npcHP &&
                    dist(hero.x, hero.z, player.x, player.z) <= 30,
                  saved: JSON.parse(localStorage.getItem(saveKey)).cash,
                  x: player.x, z: player.z,
                };
              },
              reachCheckpoint() {
                const f = driver ?? player;
                const { x, z } = stops[stage].node;
                place(f, x, z, 0);
                navigate(f);
              },
              visit(kind) {
                const f = driver ?? player;
                const distance = p => dist(f.x, f.z, p.x, p.z);
                const p = services.filter(p => p.kind === kind)
                  .sort((a, b) => distance(a) - distance(b))[0];
                if (!p) throw Error("No nearby " + kind);
                const d = driver ? 11 : 4;
                place(f, p.x + p.nx * d, p.z + p.nz * d, 0);
                hud(f);
              },
              advance(ticks) {
                for (let i = 0; i < ticks; i++) step(1 / 60);
                const f = driver ?? player;
                hud(f);
                return { hp: f.hp, cash, kit, repairing: !!repair };
              },
            };`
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
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const ready = () => page.waitForFunction(() => !!window.sim);
  const press = (key) => page.keyboard.press(key);
  const injure = (amount) => page.evaluate((n) => window.sim.injure(n), amount);
  const visit = (kind) => page.evaluate((k) => window.sim.visit(k), kind);
  const checkpoint = () => page.evaluate(() => window.sim.reachCheckpoint());
  const service = page.locator("#service");
  const kit = page.locator("#use-kit");
  async function check(
    hp,
    cash,
    { kit = false, repairing = false, ticks = 0 } = {},
  ) {
    const actual = await page.evaluate((n) => window.sim.advance(n), ticks);
    assert.deepEqual(actual, { hp, cash, kit, repairing });
  }

  await page.goto(server.resolvedUrls.local[0]);
  await ready();
  await check(200, 2_500_000);
  assert.equal(
    await page.locator("#recovery-limit").textContent(),
    "2,000,000 Toman",
  );
  assert.equal(
    await page.locator("#respawn-limit").textContent(),
    "500,000 Toman",
  );
  await press("f");
  await injure(180);
  await visit("juice");
  await press("e");
  await check(80, 2_100_000);
  await visit("pharmacy");
  await service.tap();
  await check(80, 1_500_000, { kit: true });
  assert(await service.isDisabled());
  await press("e");
  await check(80, 1_500_000, { kit: true });

  await page.reload();
  await ready();
  await press("f");
  await injure(170);
  await check(30, 1_500_000, { kit: true });
  await kit.tap();
  await check(130, 1_500_000);
  await press("q");
  await check(130, 1_500_000);
  assert(await kit.isHidden());
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("avocado.tehran.v1")).kit,
    ),
    false,
  );
  await visit("pharmacy");
  await press("e");
  await press("q");
  await check(200, 900_000);
  await checkpoint();
  await check(200, 1_900_000);
  assert.match(
    await page.locator("#message").textContent(),
    /Earned 1,000,000 Toman/,
  );

  await press("r");
  await injure(100);
  await page.evaluate(() => window.sim.setWanted(1));
  await visit("garage");
  assert(await service.isDisabled());
  await press("e");
  await check(100, 1_900_000);
  await page.evaluate(() => window.sim.setWanted(0));
  await check(100, 1_900_000);
  await service.tap();
  await check(100, 1_900_000, { repairing: true, ticks: 30 });
  await injure(20);
  await check(80, 1_900_000, { ticks: 1 });

  // The new quote is charged once, on the very last tick.
  assert.equal(await service.locator("small").textContent(), "1,200,000 Toman");
  await press("e");
  await check(80, 1_900_000, { repairing: true, ticks: 179 });
  await check(200, 700_000, { ticks: 1 });
  await press("e");
  await check(200, 700_000);

  await checkpoint();
  await checkpoint();
  await check(200, 2_700_000);
  await injure(10);
  await press("r");
  await check(200, 700_000);

  async function checkRespawn(x, z, cash, ticks) {
    await check(200, cash, { ticks });
    const state = await page.evaluate(() => window.sim.respawnState());
    assert(state.onFoot && state.parked);
    assert.equal(state.wanted, 0);
    assert.equal(state.shop, "pharmacy");
    assert.equal(state.saved, cash);
    assert(Math.hypot(state.x - x, state.z - z) < 350);
  }
  // Wreck the car far from home, then die on foot with less than the fee.
  await page.evaluate(async () => {
    await window.sim.moveTo(2031, 1511);
    window.sim.setWanted(3);
  });
  await injure(200);
  await checkRespawn(2031, 1511, 200_000, 100);
  const message = page.locator("#message");
  assert.equal(await message.textContent(), "Pharmacy · −500,000 Toman");
  await injure(200);
  await check(0, 0, { ticks: 10 });
  await press("r");
  await checkRespawn(2031, 1511, 0, 100);
  assert.equal(await message.textContent(), "Pharmacy · −200,000 Toman");
  await injure(200);
  await checkRespawn(2031, 1511, 0, 100);
  assert.equal(await message.textContent(), "Pharmacy");
  // No streets or pharmacies on this stretch of the northern hillside.
  await page.evaluate(() => window.sim.moveTo(-3800, -2320));
  await injure(200);
  await check(200, 0, { ticks: 100 });
  const fallback = await page.evaluate(() => window.sim.respawnState());
  assert(fallback.onFoot && !fallback.shop);
  assert(Math.hypot(fallback.x + 3800, fallback.z + 2320) < 10);
  await press("r");
  await check(200, 0);
  assert.equal(await message.textContent(), "Shariati Street");
  assert.deepEqual(errors, []);
  console.log(
    "Checkpoint rewards, shakes, saved kits, repairs, recovery and pharmacy respawns passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
