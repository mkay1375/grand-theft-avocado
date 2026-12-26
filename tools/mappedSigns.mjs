// Render the stock shell with synthetic mapped lots, independent of streaming.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  server: { host: "127.0.0.1", port: 4327, hmr: false },
  plugins: [
    {
      name: "mapped-shop-test",
      enforce: "pre",
      transform(_, id) {
        if (!id.endsWith("/src/main.ts")) return;
        return `
        import { Batch } from "./batches";
        import { Shape } from "./geometry";
        import { shops } from "./shops";
        import { mappedFront } from "./mappedFront";
        import { buildings } from "./buildings";
        import { wallMaterials } from "./wallMaterials";
        import { servicePoints } from "./servicePoints";
        import { scene, daylight, camera, draw, moveSun, surface } from "./render";
        import { Vector3 } from "@babylonjs/core/Maths/math.vector";
        await Promise.all([daylight,document.fonts.load("700 36px Vazirmatn","سلام")]);
        document.body.replaceChildren(document.getElementById("game"));
        const batches = [], neutral = surface("trim");
        function batch(mesh) {
          const b = new Batch(mesh); batches.push(b); return b;
        }
        const shop = shops(batch,neutral), building = buildings(batch,neutral,wallMaterials().materials);
        new Shape().flat(0,0,0,70,70,"#565459").box("#b7ae9f",9,0.025,0,2,0.05,70).mesh(neutral);
        const lot = {kind:"building", x:0,z:17,y:0,h:13.8,a:0,w:16,d:16,hp:280,style:0,district:1,variant:2,
          use:"commercial",mapId:1,placeName:"داروخانه شبانه‌روزی تجریش"};
        const lots = [lot,{...lot,z:1,style:1,mapId:5,placeName:"پاساژ قائم",
            footprint:[[[-8,-7],[8,-7],[8,9],[-4,9],[-8,7]]]}];
        servicePoints(lots,[[19,-60,19,60,7,"",0]]);
        camera.position.set(21.5,2,9);
        camera.setTarget(new Vector3(8,2.9,9));
        function paint(night=false, count=2) {
          for(let i=0;i<count;i++) {
            const o=lots[i] ?? {...lot,z:40+i*16,mapId:i+50,placeName:"تهران "+i};
            const front = mappedFront(o);
            if(i<2) building(front,0);
            shop(front,0,o.district,o.variant);
          }
          shop.upload();
          for(const b of batches)b.upload();
          moveSun(9,1,10,night?600:0);
          building.illuminate(+night);
          shop.illuminate(+night);
          draw(9,1,10);
        }
        paint();paint();
        window.facade = {paint,scene,shop};
      `;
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
  for (const quality of ["high", "medium"]) {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 600 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      server.resolvedUrls.local[0] + "?quality=" + quality + "&hour=10",
    );
    await page.waitForFunction(() => {
      const f = window.facade;
      if (!f) return false;
      if (f.shop.refresh()) f.paint();
      return f.scene.getMeshByName("mapped names")?.isReady(true);
    });
    await page.evaluate(() => window.facade.scene.whenReadyAsync());
    const stats = await page.evaluate(() => {
      const { paint, scene } = window.facade;
      paint();
      const signs = scene.getMeshByName("mapped names"),
        uv = signs.getVerticesData("uv");
      const p = signs.getVerticesData("position");
      return {
        quads: signs.subMeshes[0].indexCount / 6,
        width: signs.material.albedoTexture.getSize().width,
        oriented: p[0] > 8 && p[2] > p[5] && uv[0] < uv[2] && uv[1] > uv[5],
        garage: scene.getMeshByName("repair sign").thinInstanceCount,
      };
    });
    assert.deepEqual(stats, {
      quads: 2,
      width: quality === "high" ? 2048 : 1024,
      oriented: true,
      garage: 1,
    });
    if (process.argv.includes("--screenshots"))
      for (const night of [false, true]) {
        await page.evaluate((night) => window.facade.paint(night), night);
        await page.locator("#game").screenshot({
          path:
            "releases/mapped-tests/" +
            quality +
            "-" +
            (night ? "night" : "day") +
            ".png",
        });
      }
    assert(
      await page.evaluate(() => {
        const { paint, scene } = window.facade;
        const signs = scene.getMeshByName("mapped names"),
          map = signs.material.albedoTexture;
        const textures = scene.textures.length;
        paint(false, 90);
        if (signs.subMeshes[0].indexCount !== 48 * 6) return false;
        paint(false, 0);
        if (signs.isEnabled()) return false;
        paint();
        return (
          scene.textures.length <= textures &&
          signs.material.albedoTexture === map
        );
      }),
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Mapped signs, repair fascia, UV winding and atlas limits passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
