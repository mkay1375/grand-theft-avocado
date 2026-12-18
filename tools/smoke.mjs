import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
  base: "/grand-theft-avocado/",
  preview: { host: "127.0.0.1", port: 4173 },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    console.log(m.text().slice(0, 200));
  });
  await page.goto(
    process.argv.includes("--live")
      ? "https://mkay1375.github.io/grand-theft-avocado/"
      : server.resolvedUrls.local[0],
  );
  await page.waitForSelector("#load", { state: "detached" });
  await page.waitForSelector("#model:not(:empty)");
  const balance = () => page.locator("#cash").textContent();
  assert.equal(await balance(), "2,500,000 Toman");
  assert(await page.locator("#stars").isHidden());
  const press = (key) => page.keyboard.press(key);
  const wait = async (s) => page.waitForFunction(s, null, { timeout: 15000 });
  await page.screenshot({ path: "/tmp/avocado.png" });
  assert.equal(await page.locator("#grade").innerText(), "+1.5%");
  await page.keyboard.down("w");
  await wait('parseInt(document.querySelector("#speed").innerText)>15');
  await page.keyboard.up("w");
  console.log("Driving", await page.locator("#speed").innerText());
  await press("r");
  await press("f");
  await wait('document.querySelector("#model").innerText.includes("PULSE")');
  assert(await page.locator("#grade").isHidden());
  await press("2");
  await wait('document.querySelector("#model").innerText.includes("NOVA")');
  await page.mouse.click(640, 400);
  await page.waitForSelector("#stars .on");
  await page.screenshot({ path: "/tmp/foot.png" });
  console.log("On foot, fired, wanted");
  await press("f");
  await wait('document.querySelector("#model").innerText.includes("AZAR")');
  await press("h");
  await page.waitForSelector("#menu[open]");
  assert.equal(
    await page.locator("#task").textContent(),
    "Reach Tajrish Square for 1,000,000 Toman",
  );
  await page.screenshot({ path: "/tmp/overview.png" });
  await press("Escape");
  await page.waitForSelector("#menu", { state: "hidden" });
  await press("r");
  await page.waitForSelector("#stars .on", { state: "detached" });
  assert(await page.locator("#stars").isHidden());
  console.log("Re-entered, paused, recovered");
  await press("f");
  await wait('document.querySelector("#model").innerText.includes("NOVA")');
  await page.mouse.move(640, 400);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(326, 381, { steps: 5 });
  await page.mouse.up({ button: "right" });
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(720);
    await page.mouse.click(326, 381);
  }
  await page.screenshot({ path: "/tmp/damage.png" });
  const readSave = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("avocado.tehran.v1")));
  const saved = await readSave();
  console.log("Damage save", saved);
  assert(saved?.broken.length > 0);
  assert.equal(saved.currency, "TOMAN");
  for (const previous of [
    { cash: 1750 },
    { cash: 1_750_000, currency: "IRR", kit: true },
  ]) {
    await page.evaluate(
      (progress) => {
        localStorage.setItem("avocado.tehran.v1", JSON.stringify(progress));
      },
      { ...previous, stage: 1, broken: saved.broken },
    );
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await page.waitForSelector("#model:not(:empty)");
      assert.equal(await balance(), "3,500,000 Toman");
      assert.deepEqual(await readSave(), {
        ...saved,
        cash: 3_500_000,
        stage: 1,
        kit: previous.kit ?? false,
      });
    }
  }
  console.log("Legacy and rial balances converted to tomans exactly once");
  await press("h");
  await page.getByText("Save data", { exact: true }).click();
  await page.locator("#reset").click();
  await page.waitForSelector("#model:not(:empty)");
  assert.equal(await balance(), "2,500,000 Toman");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("avocado.tehran.v1")),
    null,
  );
  console.log("Reload and reset passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
