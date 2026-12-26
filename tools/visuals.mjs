import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

const server = await createServer({
  optimizeDeps: { include: ["@babylonjs/core/Culling/ray"] },
  server: { host: "127.0.0.1", port: 4195, hmr: false },
  plugins: [
    {
      name: "visuals-test",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/main.ts"))
          return (
            source +
            `
      import {Ray} from "@babylonjs/core/Culling/ray";
      import {shadow, probe} from "./render";
      import {detail} from "./districts";
      import {lotDistance} from "./footprintPlan";
      window.sim={lotDistance,thingsNear,Ray,Vector3,hero,cars,cops,people,scene,shadow,probe,moveSun,draw,step,player,keys,enter,detail,things,stream,damage,terrain,place,recover,enable,stop(){paused=true;}};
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
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + "?quality=high");
  await page.waitForFunction(
    () => window.sim?.cars.length === 14 && window.sim.people.length === 25,
  );
  const report = await page.evaluate(() => {
    const {
      Ray,
      Vector3,
      hero,
      cars,
      cops,
      people,
      scene,
      shadow,
      probe,
      moveSun,
      draw,
      step,
      player,
      keys,
      enter,
      detail,
      things,
      thingsNear,
      stream,
      terrain,
      place,
      recover,
      enable,
      damage,
      stop,
    } = window.sim;
    stop();
    const check = (ok, message) => {
      if (!ok) throw Error(message);
    };
    const tick = () => step(1 / 60);
    const child = (actor, name) =>
      actor.body.getChildTransformNodes().find((n) => n.name === name);
    check(
      scene.useRightHandedSystem && scene.environmentTexture.isReady(),
      "Missing HDR lighting",
    );
    // Cross a reflection boundary. The capture should run once without
    // invalidating every material in the scene, even on a slow test GPU.
    let captures = 0,
      changes = 0;
    const refreshed = probe.cubeTexture.onAfterUnbindObservable;
    const settings = scene.imageProcessingConfiguration.onUpdateParameters;
    const capture = refreshed.add(() => captures++);
    const changed = settings.add(() => changes++);
    draw(hero.x + 13, terrain.height(hero.x + 13, hero.z), hero.z);
    draw(hero.x + 14, terrain.height(hero.x + 14, hero.z), hero.z);
    refreshed.remove(capture);
    settings.remove(changed);
    check(captures === 1, "Unexpected street reflection refresh count");
    check(changes === 0, "Reflection changed scene image processing");
    const sky = scene.getMeshByName("Alborz");
    check(sky?.material.albedoTexture?.isReady(), "Missing Alborz panorama");
    // A tall phone looking up used to see past the top of the backdrop.
    const { globalPosition, maxZ } = scene.activeCamera;
    for (const pitch of [-0.04, 0.25, 1.14, 1.55]) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const direction = new Vector3(
          Math.sin(a),
          Math.tan(pitch),
          -Math.cos(a),
        ).normalize();
        const hit = new Ray(globalPosition, direction, maxZ).intersectsMesh(
          sky,
        );
        check(hit.hit && hit.distance < maxZ, "Gap in the sky dome");
      }
    }
    check(people.length === 25, "Pedestrian pool incomplete");
    check(
      [0, 29, 30, 79, 80, 179, 180].map(detail).join("") === "0011223",
      "Detail cutoffs",
    );
    check(
      things.length === 11259 && things[794].kind === "building",
      "Save IDs changed",
    );
    // Each ordinary lot should contribute exactly one facade, with trim
    // and a roof only inside their respective streaming distances.
    function checkBuildings(x, z) {
      const expected = { facade: 0, trim: 0, roofs: [0, 0, 0, 0] };
      // Saved IDs include lots cleared for ramps and bridge supports.
      // Only active lots should contribute instances to the scene.
      for (const o of thingsNear(x, z, 390)) {
        if (
          o.kind !== "building" ||
          o.variant === undefined ||
          o.footprint ||
          o.hp <= 0
        )
          continue;
        const distance = window.sim.lotDistance(o, x, z);
        if (distance <= 390) expected.facade++;
        if (distance < 180) expected.roofs[o.style]++;
        if (distance < 80) expected.trim++;
      }
      const instances = (prefix) =>
        scene.meshes
          .filter((m) => m.isEnabled() && m.name.startsWith(prefix))
          .reduce((n, m) => n + m.thinInstanceCount, 0);
      check(
        instances("facade") === expected.facade,
        "Missing or duplicate building facade",
      );
      check(
        instances("building trim ") === expected.trim,
        "Incorrect building trim LOD",
      );
      expected.roofs.forEach((n, style) =>
        check(
          instances("roof " + style) === n,
          "Incorrect roof count for style " + style,
        ),
      );
    }
    const fleet = new Set(cars.map((c) => c.model));
    check(fleet.size === 8, "Missing body style");
    const paint = (actor) =>
      actor.body
        .getChildMeshes()
        .filter((m) => m.material?.name === "body paint");
    const flakes = paint(hero)[0].material.metallicTexture;
    check(flakes?.isReady(), "Missing metallic flake map");
    for (const car of [hero, ...cars, ...cops]) {
      const panels = paint(car);
      check(
        panels.length === (car === hero ? 1 : 3) &&
          panels.every(
            (m) =>
              m.isVerticesDataPresent("uv") &&
              m.material.metallicTexture === flakes &&
              m.material.clearCoat.isEnabled &&
              !m.material.reflectionTexture,
          ),
        "Incorrect metallic finish on " + car.model,
      );
      check(
        Math.abs(car.c.mass() - car.handling.mass) < 1,
        "Vehicle mass " + car.model,
      );
    }
    const options = {
      time: 1,
      dt: 1 / 60,
      v: 5,
      brake: false,
      a: 0,
      steer: 0.27,
      occupant: "traffic",
    };
    const face = child(player, "adult");
    const hair = (actor) =>
      actor.body
        .getChildMeshes()
        .find((m) => m.material?.name === "Hair_Black");
    // A bearded pedestrian uses the same source meshes as the player.
    const pedestrian = people[4];
    check(
      face.geometry !== child(pedestrian, "adult").geometry &&
        face.material.albedoTexture !==
          child(pedestrian, "adult").material.albedoTexture &&
        hair(player).geometry !== hair(pedestrian).geometry,
      "Player customisation leaked into the crowd",
    );
    const driverFace = child(hero, "adult");
    check(
      driverFace.isEnabled() &&
        driverFace.geometry === face.geometry &&
        driverFace.material.albedoTexture === face.material.albedoTexture,
      "Missing player portrait in the starting car",
    );
    const car = cars[0];
    car.body.setEnabled(true);
    car.animate({ ...options, distance: 0, occupant: "player" });
    check(
      child(car, "adult") === driverFace &&
        driverFace.isEnabled() &&
        !child(hero, "adult"),
      "Player portrait did not follow the driver",
    );
    car.animate({ ...options, distance: 5 });
    check(
      !driverFace.isEnabled() && hair(car).isEnabled(),
      "Traffic driver retained the player portrait",
    );
    car.body.setEnabled(car.active);
    // The four contact heights can differ slightly on a curved street.
    // At constant speed the suspension should return to its parked height.
    hero.resetSuspension();
    const parkedHeight = hero.chassis.position.y;
    const cruise = {
      ...options,
      occupant: "player",
      distance: 0,
      steer: 0,
      v: 23,
    };
    for (let i = 0; i < 120; i++) {
      hero.animate(cruise);
      if (i >= 60)
        check(
          Math.abs(hero.chassis.position.y - parkedHeight) < 0.00001,
          "Suspension bounced at constant speed",
        );
    }
    hero.resetSuspension();
    for (const c of cars) {
      c.body.setEnabled(true);
      for (const [lod, distance] of [5, 47, 105].entries()) {
        c.animate({ ...options, distance });
        const nodes = c.body.getChildTransformNodes();
        const visible = nodes.filter(
          (n) => n.isEnabled() && /^Detail/.test(n.name),
        );
        check(
          visible.length === 1 && visible[0].name === "Detail" + lod,
          "Vehicle LOD " + c.model,
        );
        const axles = nodes.filter((n) => n.name === "axle" && n.isEnabled());
        check(
          axles.length === 4 && axles.every((n) => n.rotation.x),
          "Wheel rotation " + c.model,
        );
        const [inside, outside] = axles
          .filter((n) => n.position.z < 0)
          .sort((a, b) => a.position.x - b.position.x);
        check(
          inside.rotation.y > options.steer &&
            outside.rotation.y < options.steer &&
            outside.rotation.y > 0 &&
            axles.filter((n) => n.position.z > 0).every((n) => !n.rotation.y),
          "Incorrect inner and outer steering angles " + c.model,
        );
      }
      c.body.setEnabled(c.active);
    }
    keys.add("KeyW");
    for (let i = 0; i < 18; i++) tick();
    const lamp = hero.body
      .getChildMeshes()
      .find((m) => m.material?.name === "brake lights").material;
    const dark = lamp.emissiveColor.r;
    check(
      hero.chassis.position.y < 0 && hero.chassis.rotation.x > 0,
      "No suspension load under acceleration",
    );
    keys.clear();
    keys.add("KeyS");
    tick();
    check(lamp.emissiveColor.r > dark, "No braking response");
    const reverse = hero.body
      .getChildMeshes()
      .find((m) => m.name === "reverse lights");
    check(!reverse.isEnabled(), "Reverse lamps came on during forward braking");
    for (let i = 0; i < 30 && hero.v > 0; i++) tick();
    check(hero.v === 0, "Changed direction without stopping");
    for (let i = 0; i < 12; i++) tick();
    check(
      hero.v < 0 && reverse.isEnabled() && lamp.emissiveColor.r === dark,
      "Reverse acceleration should light only the reversing lamps",
    );
    const axles = hero.body
      .getChildTransformNodes()
      .filter((n) => n.name === "axle");
    const spin = axles.map((n) => n.rotation.x);
    keys.clear();
    keys.add("Space");
    tick();
    check(
      axles.length === 4 &&
        axles.every((n, i) =>
          n.position.z > 0
            ? spin[i] === n.rotation.x
            : spin[i] !== n.rotation.x,
        ),
      "Handbrake must lock only the rear wheels",
    );
    keys.clear();
    enter();
    tick();
    check(
      !child(hero, "seated driver").isEnabled() && !driverFace.isEnabled(),
      "Driver stayed in cabin",
    );
    check(
      child(player, "adult").isEnabled() && child(player, "left").isEnabled(),
      "Missing portrait or hands",
    );
    const thigh = child(player, "UpperLeg_L"),
      rest = thigh.rotationQuaternion.clone();
    keys.add("KeyW");
    keys.add("ShiftLeft");
    for (let i = 0; i < 10; i++) tick();
    check(!rest.equals(thigh.rotationQuaternion), "No skeletal movement");
    keys.clear();
    for (let i = 0; i < 18; i++) tick();
    for (const name of ["LowerLeg_L", "LowerLeg_R", "Foot_L", "Foot_R"]) {
      const rotation = child(player, name).rotationQuaternion;
      check(
        Math.abs(rotation.w) > 0.99999,
        "Frozen joint after sprint: " + name,
      );
    }
    const contacts = player.body
      .getChildMeshes()
      .filter((m) => m.name === "contact");
    check(
      contacts.length === 2 &&
        contacts.every((m) => {
          m.computeWorldMatrix(true);
          const { x, y, z } = m.getAbsolutePosition();
          return (
            m.isEnabled() && Math.abs(y - terrain.height(x, z) - 0.018) < 0.001
          );
        }) &&
        contacts[0].position.x * contacts[1].position.x < 0,
      "Feet did not settle on separate contact shadows",
    );
    const facing = player.a;
    keys.add("KeyS");
    for (let i = 0; i < 18; i++) tick();
    check(
      Math.cos(player.body.rotation.y - facing) < -0.98 && player.a === facing,
      "Facing did not follow travel independently of camera",
    );
    keys.clear();
    for (let i = 0; i < 30; i++) tick();

    const grove = scene.meshes.find(
      (m) => m.isEnabled() && m.name.endsWith("crown"),
    );
    check(grove && grove.thinInstanceCount > 0, "Missing instanced trees");
    for (const o of window.sim
      .thingsNear(-373, -16, 120)
      .filter((o) => o.landmark && o.landmark !== "minaret")) {
      stream(o.x, o.z, 2, true);
      checkBuildings(o.x, o.z);
      const towers = scene.meshes.find(
        (m) => m.name === "Saleh minaret" && m.isEnabled(),
      );
      check(
        towers?.thinInstanceCount === 2,
        "Missing or duplicate Saleh minarets",
      );
      check(
        scene.meshes.some((m) => m.name === "inscription" && m.isEnabled()),
        "Missing landmark",
      );
    }
    stream(hero.x, hero.z, 3, true);
    checkBuildings(hero.x, hero.z);
    const building = window.sim
      .thingsNear(hero.x, hero.z, 160)
      .find(
        (o) =>
          o.kind === "building" &&
          !o.footprint &&
          o.variant !== undefined &&
          o.h >= 12 &&
          Math.hypot(o.x - hero.x, o.z - hero.z) < 160,
      );
    check(building, "Missing live box facade for destruction");
    damage(building, 500);
    const walls = scene.meshes.filter(
      (m) =>
        m.name === "fragment" &&
        m.isEnabled() &&
        m.material.name.startsWith("facade"),
    );
    check(
      walls.length >= 8 &&
        walls.every(
          (m) => m.material.albedoTexture && m.isVerticesDataPresent("uv"),
        ),
      "Missing broken facade",
    );
    const wallHeight = walls[0].position.y;
    for (let i = 0; i < 180; i++) tick();
    stream(hero.x, hero.z, 6, true);
    check(
      building.hp === 0 && walls[0].position.y < wallHeight,
      "Building did not fall",
    );
    checkBuildings(hero.x, hero.z);

    const nearby = people.find((p) => child(p, "glasses"));
    check(nearby, "Missing glasses");
    const enabled = nearby.body.isEnabled();
    nearby.body.setEnabled(true);
    const original = nearby.body
      .getChildMeshes()
      .find((m) => m.material?.name.startsWith("Face_"));
    const portrait = nearby.body
      .getChildMeshes()
      .find((m) => m.material?.name === "complexion");
    check(
      portrait.material.albedoTexture && portrait.isVerticesDataPresent("uv"),
      "Missing portrait detail",
    );
    for (const [i, distance] of [5, 45, 5].entries()) {
      nearby.animate({ ...options, time: 1000 + i, distance });
      const near = distance < 30;
      check(
        original.isEnabled() !== near &&
          portrait.isEnabled() === near &&
          child(nearby, "glasses").isEnabled() === near &&
          child(nearby, "left").isEnabled() === near,
        "Mismatched pedestrian detail at " + distance,
      );
    }
    nearby.body.setEnabled(enabled);
    const start = terrain.height(-22, 523);
    const rise = terrain.height(-450, -201) - start;
    check(
      Math.abs(start + 1600 - 1571.4978) < 0.001 &&
        Math.abs(rise - 40.0211) < 0.001,
      "Incorrect elevation change to Tajrish Square",
    );
    // The Skadi row at Z=0 lies exactly on a boundary between pavement tiles.
    for (const m of scene.meshes) {
      if (!["pavement", "asphalt_02", "road markings"].includes(m.name))
        continue;
      check(
        m.getVerticesData("position").every(Number.isFinite),
        "Invalid terrain vertex in " + m.name,
      );
    }
    const down = new Ray(
      new Vector3(-22, start + 1, 523),
      new Vector3(0, -1, 0),
      2,
    );
    for (const [surface, depth] of [
      ["asphalt_02", 1],
      ["pavement", 1.04],
    ]) {
      const meshes = scene.meshes.filter((m) => m.name === surface);
      const hit = down.intersectsMeshes(meshes)[0];
      check(
        hit && Math.abs(hit.distance - depth) < 0.005,
        "Misaligned " + surface,
      );
    }
    // Three padded asphalt strips meet at Shariati and Vaezi. No triangle
    // there should alternate between different lane tints as the eye moves.
    const tints = new Set();
    for (const mesh of scene.meshes) {
      if (mesh.name !== "asphalt_02") continue;
      const p = mesh.getVerticesData("position");
      const colors = mesh.getVerticesData("color");
      for (let i = 0; i < p.length; i += 3)
        if ((p[i] + 20) ** 2 + (p[i + 2] - 471) ** 2 < 4)
          tints.add(colors[(i / 3) * 4]);
    }
    check(tints.size === 1, "Conflicting asphalt at the junction");
    function launch(heading) {
      recover();
      // Clear passing traffic so both runs have the same empty lane.
      for (const actor of [...cars, ...cops, ...people]) enable(actor, false);
      place(hero, -22, 523, heading);
      for (let i = 0; i < 12; i++) tick();
      check(hero.v === 0, "Parked car moved on a slope");
      keys.add("KeyW");
      for (let i = 0; i < 60; i++) tick();
      keys.clear();
      const floor = terrain.height(hero.x, hero.z);
      check(
        Math.abs(hero.body.position.y - floor) < 0.001 &&
          Math.abs(hero.rb.translation().y - floor) < 0.001,
        "Car or collider left the road",
      );
      return { speed: hero.v, rise: floor - start };
    }
    const uphill = launch(-0.05),
      downhill = launch(Math.PI - 0.05);
    check(
      uphill.rise > 0.05 && downhill.rise < -0.05,
      "Incorrect grade " + JSON.stringify({ uphill, downhill }),
    );
    check(
      downhill.speed > uphill.speed + 0.25,
      "Grade did not affect acceleration",
    );
    // Keep the eye fixed relative to the rear plate. Its backing is less
    // than a millimetre away, even tens of kilometres across the map.
    const plate = hero.body
      .getChildMeshes()
      .find((m) => m.material?.name === "Plate");
    const camera = scene.activeCamera;
    const gl = document.querySelector("#game").getContext("webgl2");
    const pixels = new Uint8Array(32 * 4 * 4);
    hero.body.rotation.setAll(0);
    hero.chassis.rotation.setAll(0);
    plate.material.albedoColor.set(0, 0, 0);
    plate.material.emissiveColor.set(0, 1, 0);
    // Hold the sun over the first pose. The same paint mesh must enter
    // and leave its shadow map independently of the camera frustum.
    const panel = paint(hero)[0];
    let cast = false;
    shadow.onBeforeShadowMapRenderMeshObservable.add((m) => {
      if (m === panel) cast = true;
    });
    moveSun(-22, 100, 523);
    for (const [x, z] of [
      [-22, 523],
      [-21817, 9521],
      [-18580, 5889],
    ]) {
      hero.body.position.set(x, 100, z);
      camera.position.set(x, 102.73, z + 6.96);
      plate.computeWorldMatrix(true);
      camera.setTarget(plate.getBoundingInfo().boundingBox.centerWorld);
      cast = false;
      draw(x, 100, z);
      check(cast === (x === -22), "Incorrect shadow caster at " + [x, z]);
      gl.readPixels(
        gl.drawingBufferWidth / 2 - 16,
        gl.drawingBufferHeight / 2 - 2,
        32,
        4,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      for (let i = 0; i < pixels.length; i += 4)
        check(
          pixels[i + 1] > pixels[i] + 20 && pixels[i + 1] > pixels[i + 2] + 20,
          "Body occludes the plate at " + [x, z] + " pixel " + i / 4,
        );
    }
    return {
      uphill,
      downhill,
      fleet: [...fleet],
      people: people.length,
      landmarks: window.sim.thingsNear(-373, -16, 120).filter((o) => o.landmark)
        .length,
    };
  });
  assert.equal(report.landmarks, 4);
  assert.deepEqual(errors, []);
  console.log("Babylon scene checks passed", report);
} finally {
  await browser?.close();
  await server.close();
}
