import assert from "node:assert/strict";
import { createServer } from "vite";

// Use one module graph so the service registry and renderer share object
// identity, as they do in the game.
const server = await createServer({
  server: { middlewareMode: true, hmr: false },
});
try {
  const { mappedFront, frontScale } = await server.ssrLoadModule(
    "/src/mappedFront.ts",
  );
  const { storefronts } = await server.ssrLoadModule("/src/shopMix.ts");
  const { servicePoints, repairBay, nearbyService } =
    await server.ssrLoadModule("/src/servicePoints.ts");
  const lot = {
    kind: "building",
    hp: 280,
    x: -220,
    z: 40,
    y: 37,
    a: 0.73,
    w: 20,
    d: 18,
    h: 8,
    district: 1,
    style: 2,
    variant: 2,
    mapId: 0,
    placeName: "بازار تجریش",
    use: "commercial",
  };
  const c = Math.cos(lot.a),
    s = Math.sin(lot.a);
  const point = ([x, z]) => [lot.x + c * x + s * z, lot.z - s * x + c * z];
  const local = (x, z) => [
    (x - lot.x) * c - (z - lot.z) * s,
    (x - lot.x) * s + (z - lot.z) * c,
  ];
  const doors = (o) => {
    const list = [];
    storefronts(o, o.district, o.variant, (...args) => list.push(args));
    return list;
  };
  const near = (a, b) => assert(Math.abs(a - b) < 1e-8, a + " != " + b);
  assert.equal(mappedFront(lot), lot);
  assert.equal(doors(lot).length, 2);
  assert.equal(
    doors({ ...lot, mapId: undefined, placeName: undefined }).length,
    4,
  );
  assert.equal(doors({ ...lot, d: 4 }).length, 0);
  assert.equal(doors({ ...lot, h: 2 }).length, 0);
  const poly = {
    ...lot,
    use: "industrial",
    footprint: [
      [
        [-10, -9],
        [10, -9],
        [10, 3],
        [3, 3],
        [3, 9],
        [-10, 9],
      ].map(point),
      [
        [-8, -7],
        [-8, 7],
        [0, 7],
        [0, -7],
      ].map(point),
    ],
  };
  const road = [[...point([15, -20]), ...point([15, 20]), 7, "", 0]];
  for (const placeName of [lot.placeName, undefined]) {
    const o = { ...poly, placeName };
    // The radar sees the original before any drawing occurs.
    const [bay] = servicePoints([o], road);
    assert.equal(bay.kind, "garage");
    assert.equal(bay.lot, o);
    const front = mappedFront(o);
    assert.equal(front, mappedFront(o));
    assert.equal(front, mappedFront(front));
    assert.equal(front.footprint, undefined);
    assert.equal(front.w, 16);
    near(front.d, 12);
    near(frontScale(front).sy, 1);
    assert.deepEqual(doors(o), doors(front));
    const panels = doors(front);
    assert.equal(panels.length, 2);
    assert.equal(panels.filter((p) => p[5]).length, placeName ? 1 : 0);
    for (const [i, [x, z, a, side]] of panels.entries()) {
      const [u, v] = local(x, z);
      near(u, 10);
      near(v, -6 * i);
      near(Math.sin(a), c);
      near(Math.cos(a), -s);
      assert.equal(side, 1);
    }
    assert.equal(bay.x, panels[1][0]);
    assert.equal(bay.z, panels[1][1]);
    assert(repairBay(o, 1) && repairBay(front, 1) && !repairBay(front, -1));
    assert.deepEqual(servicePoints([o], []), []);
    assert(!repairBay(front, 1));
    servicePoints([o], road);
    o.hp = 0;
    assert.equal(front.hp, 0);
    assert(!repairBay(front, 1));
    assert.equal(nearbyService([bay], bay, true), undefined);
    assert.deepEqual(servicePoints([o], road), []);
    assert(!repairBay(front, 1));
  }
  const narrow = {
    ...poly,
    h: 3.1,
    footprint: [
      [
        [-10, -9],
        [10, -9],
        [10, -2],
        [2, -2],
        [2, 9],
        [-10, 9],
      ].map(point),
    ],
  };
  const [[x, z]] = doors(narrow);
  assert.equal(doors(narrow).length, 1);
  near(local(x, z)[0], 10);
  near(local(x, z)[1], -5.5);
  near(frontScale(mappedFront(narrow)).sx, 7 / 8);
  near(frontScale(mappedFront(narrow)).sy, 3.1 / 3.45);
  const angled = {
    ...lot,
    footprint: [
      [
        [-10, -9],
        [10, -9],
        [7, 9],
        [-10, 9],
      ].map(point),
    ],
  };
  assert.equal(doors(angled).length, 2);
  for (const [x, z, a] of doors(angled)) {
    const [u, v] = local(x, z);
    near(u + v / 6, 8.5);
    near(Math.sin(a) * (18 * s - 3 * c) + Math.cos(a) * (18 * c + 3 * s), 0);
  }
  assert.equal(frontScale({ ...lot, w: 90 }).sz, 1.25);
  // Names never change the service offered by a door.
  for (const [z, kind] of [
    [17, "pharmacy"],
    [6, "juice"],
    [1, "garage"],
  ]) {
    const box = { ...lot, x: 0, z, a: 0, w: 16, d: 16 };
    const street = [[19, -60, 19, 60, 7, "", 0]];
    for (const o of [box, { ...box, placeName: undefined }]) {
      const [p] = servicePoints([o], street);
      assert.equal(p.kind, kind);
      assert.equal(p.lot, o);
      near(p.x, 8);
      near(p.z, z + (kind === "garage" ? -4 : 4));
    }
    if (kind === "pharmacy") {
      assert.equal(doors(box)[1][5], true);
      assert.equal(doors({ ...box, placeName: "داروخانه تجریش" })[0][5], true);
    }
    assert.deepEqual(servicePoints([{ ...box, use: "religious" }], street), []);
    assert.deepEqual(servicePoints([{ ...box, use: "public" }], street), []);
  }
  console.log(
    "Mapped shop edges, visible names, ground floors, service access and destruction passed",
  );
} finally {
  await server.close();
}
