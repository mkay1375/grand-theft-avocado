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
            import {shadow} from "./render";
            requestAnimationFrame(() => {
              paused = true;
              window.sim = { Vector3, hero, step, keys, scene, moveSun, shadow, terrain };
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
    const { Vector3, hero, step, keys, scene, moveSun, shadow, terrain } =
      window.sim;
    const plane = hero.body.getChildMeshes().find((m) => m.name === "contact");
    const corner = new Vector3();
    const texel = new Vector3();
    let start;
    keys.add("KeyW");
    for (let tick = 0; tick < 100; tick++) {
      if (tick === 60) keys.add("KeyA");
      if (tick === 80) {
        keys.delete("KeyA");
        keys.add("KeyD");
      }
      step(1 / 60);
      const world = plane.computeWorldMatrix(true);
      // Allow the steering rack and springs to load up after each input.
      // Left turns compress the right side (+X), so body roll is negative.
      if (
        (tick === 79 && hero.chassis.rotation.z > -0.01) ||
        (tick === 99 && hero.chassis.rotation.z < 0.01)
      )
        throw Error("Car did not lean outward through the turn");
      const vertices = plane.getVerticesData("position");
      const normal = new Vector3(
        -terrain.grade(hero.x, hero.z, 1, 0),
        1,
        -terrain.grade(hero.x, hero.z, 0, 1),
      ).normalize();
      for (let i = 0; i < vertices.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(
          vertices[i],
          vertices[i + 1],
          vertices[i + 2],
          world,
          corner,
        );
        const offset = Vector3.Dot(corner.subtract(hero.body.position), normal);
        if (Math.abs(offset - 0.043) > 0.0001)
          throw Error("Contact shadow tilted with the chassis");
      }

      // A stationary point must move by whole shadow-map pixels only.
      moveSun(hero.x, hero.body.position.y, hero.z);
      scene.incrementRenderId();
      Vector3.TransformCoordinatesFromFloatsToRef(
        -22,
        terrain.height(-22, 523),
        523,
        shadow.getTransformMatrix(),
        texel,
      );
      texel.scaleInPlace(shadow.getShadowMap().getSize().width / 2);
      start ??= texel.clone();
      for (const axis of ["x", "y"]) {
        const d = texel[axis] - start[axis];
        // The GPU view-projection matrix is float32 at world coordinates >500 m.
        if (Math.abs(d - Math.round(d)) > 0.002)
          throw Error("Shadow grid shifted by a fractional pixel");
      }
    }
    if (start.equals(texel)) throw Error("Shadow map never moved");
  });
  console.log(
    "Contact shadows and sun grid stable through left and right turns",
  );
} finally {
  await browser?.close();
  await server.close();
}
