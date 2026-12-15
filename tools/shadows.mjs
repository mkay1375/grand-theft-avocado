import { chromium } from "playwright";
import { createServer } from "vite";

// Drive the real simulation one tick at a time after the first shadow pass.
const server = await createServer({
  server: { host: "127.0.0.1", port: 4196, hmr: false },
  plugins: [
    {
      name: "shadow-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            `
            requestAnimationFrame(() => {
              paused = true;
              window.sim = { T, hero, step, keys, sun, moveSun };
            });`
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
  const page = await browser.newPage();
  page.on("pageerror", console.error);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.sim !== undefined);
  await page.evaluate(() => {
    const { T, hero, step, keys, sun, moveSun } = window.sim;
    const plane = hero.body.getObjectByName("contact");
    const corner = new T.Vector3();
    const texel = new T.Vector3();
    let start;
    keys.add("KeyW");
    for (let tick = 0; tick < 100; tick++) {
      if (tick === 60) keys.add("KeyA");
      if (tick === 80) {
        keys.delete("KeyA");
        keys.add("KeyD");
      }
      step(1 / 60);
      hero.body.updateMatrixWorld();
      if (tick >= 60 && hero.chassis.rotation.z * (tick < 80 ? 1 : -1) < 0.01)
        throw Error("Car did not lean through the turn");
      const vertices = plane.geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        corner.fromBufferAttribute(vertices, i).applyMatrix4(plane.matrixWorld);
        if (Math.abs(corner.y - 0.043) > 1e-5)
          throw Error("Contact shadow tilted with the chassis");
      }

      // A stationary point must move by whole shadow-map pixels only.
      moveSun(hero.x, hero.z);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      texel
        .set(-22, 0, 523)
        .applyMatrix4(sun.shadow.matrix)
        .multiplyScalar(sun.shadow.mapSize.x);
      start ??= texel.clone();
      for (const axis of ["x", "y"]) {
        const d = texel[axis] - start[axis];
        if (Math.abs(d - Math.round(d)) > 1e-5)
          throw Error("Shadow grid shifted by a fractional pixel");
      }
    }
  });
  console.log(
    "Contact shadows and sun grid stable through left and right turns",
  );
} finally {
  await browser?.close();
  await server.close();
}
