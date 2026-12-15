import { buildings } from "./buildings";
import { paint, sign } from "./art";
import { things, dist, foundationDepth, type Thing } from "./city";
import { Batch } from "./batches";
import { Shape } from "./geometry";
import { streets } from "./streets";
import { surface } from "./render";
import { trees } from "./trees";
import { landmarks } from "./landmarks";

export function detail(distance: number) {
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
  const building = buildings(batch, neutral);
  // Level floors need a foundation on the downhill side of each lot.
  const foundation = batch(
    new Shape()
      .box("#827d74", 0, -foundationDepth / 2, 0, 1, foundationDepth, 1)
      .mesh(neutral, false),
    true,
  );
  const lamp = batch(
    new Shape()
      .box("#4c4a49", 0, 4.5, 0, 0.146, 9, 0.146)
      .box("#565659", -1.65, 9, 0, 3.43, 0.147, 0.15)
      .box("#35353a", -3.43, 9, 0, 1.23, 0.26, 0.46)
      .box("#ffeec2", -3.43, 8.85, 0, 1.14, 0.04, 0.411)
      .mesh(neutral),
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
  const cells = new Map<string, Thing[]>();
  for (const o of things) {
    const key = Math.floor(o.x / 100) + "/" + Math.floor(o.z / 100);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(o);
  }
  let px = Infinity,
    pz = Infinity;
  return (x: number, z: number, time: number, changed: boolean) => {
    road(x, z);
    if (changed || dist(x, z, px, pz) > 2.5) {
      px = x;
      pz = z;
      for (let i = Math.floor(x / 100) - 4; i <= Math.floor(x / 100) + 4; i++)
        for (
          let j = Math.floor(z / 100) - 4;
          j <= Math.floor(z / 100) + 4;
          j++
        ) {
          const items = cells.get(i + "/" + j);
          if (!items) continue;
          for (const o of items) {
            const distance = dist(x, z, o.x, o.z);
            if (
              distance > 390 ||
              (o.hp <= 0 && (o.drop === 0 || o.drop >= o.h + 4))
            )
              continue;
            const lod = detail(distance);
            if (o.kind === "building") {
              foundation.add(o, o.w, 1, o.d);
              if (o.landmark) landmark(o);
              else building(o, lod);
            } else if (o.kind === "tree") {
              if (lod < 2) grate.addGround(o);
              vegetation.plant(o, lod);
            } else if (o.kind === "lamp" && lod < 3)
              lamp.add(o, 1, 1, 1, o.a + (o.style < 0 ? Math.PI : 0));
            else if (o.kind === "sign") {
              post.add(o);
              board.add(o);
            }
          }
        }
      for (const b of batches) b.upload();
    }
    vegetation.wind(time);
  };
}
