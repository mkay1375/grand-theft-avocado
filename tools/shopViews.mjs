// Exercise the district sheets independently of movement and the main HUD.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { expectedAsset } from "./expectedAsset.mjs";
import { shopMix, storefrontSlot } from "../src/shopMix.ts";

for (let district = 1; district <= 22; district++) {
  const used = new Set();
  assert.equal(shopMix[district - 1].length, 15);
  for (let i = 0; i < 500; i++) {
    const pair = [false, true].map((right) =>
      storefrontSlot(i, -630, district, i % 5, 1, right),
    );
    assert.notEqual(pair[0], pair[1]);
    for (const index of pair) used.add(index);
  }
  assert.equal(used.size, 18);
}

const outDir = "releases/shops-test";
await build({
  base: "./",
  logLevel: "error",
  build: { outDir },
  plugins: [
    {
      name: "window-shopping",
      enforce: "pre",
      transform(_, id) {
        if (id.endsWith("/src/main.ts"))
          return `
 import {shops} from "./shops";
 import {Batch} from "./batches";
 import {daylight,scene,camera,draw,surface} from "./render";
 import {Vector3} from "@babylonjs/core/Maths/math.vector";
 const batches=[];
 const shop=shops(mesh=>{const b=new Batch(mesh);batches.push(b);return b;},surface("trim"));
 const store={x:0,z:0,a:0,y:0,drop:0,w:16,d:16,h:13.8};
 function paint(stores,side=1,lod=0){
   for(const [index,district] of stores.entries())shop({...store,z:1+index*20},lod,district,1);
   shop.upload();
   for(const b of batches)b.upload();
   camera.position.set(17*side,2,1);
   camera.setTarget(new Vector3(0,1.8,1));
   draw(0,0,0);
 }
 function panels(){return scene.meshes.filter(m=>m.name.startsWith("shop fronts ")&&m.isEnabled());}
 await daylight;
 document.body.replaceChildren(document.getElementById('game'));
 window.shopsTest={paint,panels,shop,scene};
 `;
      },
    },
  ],
});
const server = await preview({
  base: "/drive/",
  build: { outDir },
  preview: { host: "127.0.0.1", port: 4291 },
});
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 620 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    const errors = [],
      urls = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (r) => {
      if (r.url().includes("/shops/")) urls.push(r.url());
    });
    await page.goto(
      server.resolvedUrls.local[0] +
        (mobile ? "?quality=medium" : "?quality=high"),
    );
    await page.waitForFunction(() => window.shopsTest);
    assert.equal(urls.length, 0);
    await page.evaluate(() => {
      const t = window.shopsTest;
      t.paint([1]);
      t.paint([1]);
    });
    const refresh = async (stores) => {
      await page.waitForFunction((stores) => {
        const t = window.shopsTest;
        if (t.shop.refresh()) t.paint(stores);
        return (
          t.panels().length === stores.length &&
          t.panels().every((m) => m.isReady(true))
        );
      }, stores);
    };
    await refresh([1]);
    assert.equal(urls.length, 1);
    const sheet = mobile ? "1-mobile.webp" : "1-full.webp";
    assert.equal(
      urls[0],
      server.resolvedUrls.local[0] + expectedAsset("shops/" + sheet),
    );
    for (const side of [1, -1]) {
      const signs = await page.evaluate((side) => {
        const t = window.shopsTest;
        t.paint([1], side);
        const m = t.panels()[0],
          p = m.getVerticesData("position"),
          uv = m.getVerticesData("uv");
        // Looking towards -X, viewer's right is -Z. It is +Z on the far side.
        let count = 0;
        for (let i = 0; i < m.subMeshes[0].indexCount / 1.5; i += 4) {
          if (p[i * 3] * side < 0) continue;
          if (
            (p[i * 3 + 2] - p[i * 3 + 5]) * side <= 0 ||
            uv[i * 2] >= uv[i * 2 + 2] ||
            uv[i * 2 + 1] <= uv[i * 2 + 5]
          )
            throw Error("Mirrored storefront");
          count++;
        }
        return count;
      }, side);
      assert.equal(signs, 4);
      if (process.argv.includes("--screenshots"))
        await page
          .locator("#game")
          .screenshot({ path: outDir + "/" + side + "-" + mobile + ".png" });
    }
    for (const district of [6, 12, 22]) {
      await page.evaluate((id) => window.shopsTest.paint([id]), district);
      await refresh([district]);
    }
    const count = await page.evaluate(() => {
      const t = window.shopsTest;
      t.paint([1, 2, 3, 4]);
      return t.scene.textures.filter((m) => m.name.includes("/shops/")).length;
    });
    assert.equal(count, mobile ? 2 : 3);
    await page.evaluate(() => window.shopsTest.paint([1], 1, 2));
    assert.equal(
      await page.evaluate(() => window.shopsTest.panels().length),
      0,
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Store mix, lazy sheets, UV orientation, district changes, LOD and texture limits passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
