import { footingDepth } from "./footprintClearance";
import { fracture } from "./fracture";
import { buildings } from "./buildings";
import { levelsAt, paint, sign } from "./art";
import { dist, foundationDepth, type Thing } from "./city";
import { streaming, thingsNear, unloadDistant } from "./world";
import { Batch, instance } from "./batches";
import { Shape } from "./geometry";
import { streets } from "./streets";
import { surface } from "./render";
import { graphics } from "./graphics";
import { wallMaterials } from "./wallMaterials";
import { districtAt } from "./architecture";
import { architecture } from "./architectureTrim";
import { cityIcons } from "./cityIcons";
import { shops } from "./shops";
import { trees } from "./trees";
import { landmarks } from "./landmarks";
import { CityGlow } from "./cityGlow";
import { solar } from "./solar";
import { lotDistance } from "./footprintPlan";
import { mappedFront } from "./mappedFront";

export function detail(distance: number) {
  distance *= graphics.lodScale;
  return distance < 30 ? 0 : distance < 80 ? 1 : distance < 180 ? 2 : 3;
}
export async function districts() {
  const batches: Batch[] = [];
  const grove = trees(batches);
  const road = streets(),
    landmark = landmarks(batches);
  const batch = (mesh: Batch["mesh"], reflect = false) => {
    const b = new Batch(mesh, reflect);
    batches.push(b);
    return b;
  };
  const neutral = surface("trim", "#ffffff", undefined, 0.64, 0.11);
  const finishes = wallMaterials();
  const building = buildings(batch, neutral, finishes.materials);
  const trim = architecture(batch, neutral);
  const icon = cityIcons(batch, neutral);
  const shop = shops(batch, neutral);
  // Level floors need a foundation on the downhill side of each lot.
  const foundation = batch(
    new Shape()
      .box("#827d74", 0, -foundationDepth / 2, 0, 1, foundationDepth, 1)
      .mesh(neutral, false),
    true,
  );
  const fixture = surface("streetlight", "#ffffff", undefined, 0.64, 0.11);
  new CityGlow(fixture, "StreetLights");
  const lamp = batch(
    new Shape()
      .box("#4c4a49", 0, 4.5, 0, 0.146, 9, 0.146)
      .box("#565659", -1.65, 9, 0, 3.43, 0.147, 0.15)
      .box("#35353a", -3.43, 9, 0, 1.23, 0.26, 0.46)
      .box("#ffeec2", -3.43, 8.85, 0, 1.14, 0.04, 0.411)
      .mesh(fixture),
  );
  const post = batch(
    new Shape()
      .box("#575857", 0, 3.3, 0, 0.26, 6.6, 0.26)
      .box("#545657", -3.3, 6.6, -0.162, 6.78, 0.26, 0.24)
      .box("#676661", -4, 6.6, 0, 6.6, 2.24, 0.15)
      .mesh(neutral),
  );
  const board = batch(
    new Shape()
      .quad(
        [-7.25, 5.5, 0.11],
        [-0.75, 5.5, 0.11],
        [-0.75, 7.7, 0.11],
        [-7.25, 7.7, 0.11],
      )
      .mesh(surface("Tajrish", "#ffffff", sign(0)), false),
  );
  const grate = batch(
    new Shape().flat(0, -0.024, 0, 1.81, 1.81).mesh(
      surface(
        "grate",
        "#ffffff",
        paint(128, 128, (c) => {
          c.fillStyle = "#40342a";
          c.fillRect(0, 0, 128, 128);
          c.strokeStyle = "#756f61";
          c.lineWidth = 3;
          for (let i = 0; i < 42; i++) {
            const a = (i * Math.PI) / 21;
            c.beginPath();
            c.moveTo(64, 64);
            c.lineTo(64 + 100 * Math.cos(a), 64 + 100 * Math.sin(a));
            c.stroke();
          }
          c.fillStyle = "#433e32";
          c.beginPath();
          c.arc(64, 64, 33, 0, Math.PI * 2);
          c.fill();
        }),
      ),
      false,
    ),
  );
  const vegetation = await grove;
  // Use the same meshes, including accessories, on both sides of a hit.
  function prop(o: Thing, lod: number, add = instance) {
    if (o.kind === "building") {
      if (o.landmark) landmark(o, add);
      else icon(o, lod, o.district!, add);
    } else if (o.kind === "tree") {
      vegetation.plant(o, lod, add);
    } else if (o.kind === "lamp") {
      add(lamp, o, 1, 1, 1, o.a + (o.style < 0 ? Math.PI : 0));
      if (lod < 2) icon(o, lod, (o.district ??= districtAt(o.x, o.z)), add);
    } else if (o.kind === "sign") {
      add(post, o);
      add(board, o);
    }
  }
  let revision = -1;
  let px = Infinity,
    pz = Infinity;
  const stream = (x: number, z: number, time: number, changed: boolean) => {
    road(x, z);
    if (
      shop.refresh() ||
      changed ||
      revision !== streaming.revision ||
      dist(x, z, px, pz) > 2.5
    ) {
      revision = streaming.revision;
      px = x;
      pz = z;
      unloadDistant(x, z);
      finishes.enter(districtAt(x, z));
      for (const o of thingsNear(x, z, graphics.drawDistance)) {
        if (o.hp <= 0) continue;
        const distance = lotDistance(o, x, z);
        if (distance > graphics.drawDistance) continue;
        // Keep lamp posts visible throughout shooting range even when
        // their smaller accessories switch to a cheaper detail level.
        if (o.kind === "lamp" && distance >= 180) continue;
        const lod = detail(distance);
        if (o.landmark === "minaret") {
          landmark(o);
          continue;
        }
        if (o.footprint) {
          const front = lod < 2 ? mappedFront(o) : undefined;
          building.polygon(o, lod, x, z, graphics.lodScale, front);
          if (front) shop(front, lod, o.district!, o.variant!);
          continue;
        }
        if (o.kind === "building")
          foundation.add(
            o,
            o.w,
            footingDepth(o, foundationDepth) / foundationDepth,
            o.d,
          );
        if (o.kind === "tree" && lod < 2) grate.addGround(o);
        if (o.kind === "building" && o.variant !== undefined) {
          building(o, lod);
          if (levelsAt(o.h) > 3) trim(o, lod, o.district!, o.variant);
          shop(o, lod, o.district!, o.variant);
        } else prop(o, lod);
      }
      shop.upload();
      for (const b of batches) b.upload();
    }
    building.illuminate(solar.night);
    shop.illuminate(solar.night);
    fixture.emissiveColor.set(
      6 * solar.night,
      3.9 * solar.night,
      1.8 * solar.night,
    );
    finishes.update();
    if (graphics.wind) vegetation.wind(time);
  };
  stream.breakApart = (o: Thing, dx: number, dz: number) => {
    const emit = fracture(o, dx, dz);
    if (o.kind === "building" && o.variant !== undefined) {
      for (const p of building.fragments(o, !graphics.rich))
        emit(p.shape, p.material, p.sx, p.sy, p.sz, o.a, p.y);
    } else {
      prop(o, 1, (b, _, sx, sy, sz, a, y) =>
        emit(
          b.mesh,
          b.mesh.material!,
          sx,
          sy,
          sz,
          a,
          y,
          b === lamp || b === post,
        ),
      );
    }
  };
  return stream;
}
