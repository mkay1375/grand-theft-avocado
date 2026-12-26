import { paint, random } from "./art";

// Two columns of bilingual retroreflective signs. Main loads both local
// fonts before the streets are built. Draw each name once for the whole city.
const routes: [RegExp, string, string][] = [
  [/Sadr|صدر/i, "بزرگراه صدر", "Sadr Expwy."],
  [/Niayesh|Niyayesh|نیایش/i, "تونل نیایش", "Niayesh Tunnel"],
  [/Tohid|توحید/i, "تونل توحید", "Tohid Tunnel"],
  [/Resalat|رسالت/i, "تونل رسالت", "Resalat Tunnel"],
  [/Modarres|مدرس/i, "بزرگراه مدرس", "Modarres Expwy."],
  [/Chamran|چمران/i, "بزرگراه چمران", "Chamran Expwy."],
  [/Hem+at|همت/i, "بزرگراه همت", "Hemmat Expwy."],
  [/Imam Ali|Emam Ali|امام علی/i, "بزرگراه امام علی", "Imam Ali Expwy."],
  [/Kordestan|کردستان/i, "بزرگراه کردستان", "Kordestan Expwy."],
  [/Artesh|ارتش/i, "بزرگراه ارتش", "Artesh Expwy."],
  [/Baba[eiy]|بابایی/i, "بزرگراه بابایی", "Babaei Expwy."],
  [
    /Rafsanjani|رفسنجانی/i,
    "بزرگراه هاشمی رفسنجانی",
    "Hashemi Rafsanjani Expwy.",
  ],
  [/Shirazi|شیرازی/i, "بزرگراه صیاد شیرازی", "Sayyad Shirazi Expwy."],
  [/Yadegar|یادگار/i, "بزرگراه یادگار امام", "Yadegar-e Emam Expwy."],
  [/Shariati|شریعتی/i, "خیابان شریعتی", "Shariati St."],
  [/Amir Kabir|امیرکبیر/i, "تونل امیرکبیر", "Amir Kabir Tunnel"],
];
export function routeSign(name: string) {
  return routes.findIndex(([pattern]) => pattern.test(name));
}

export function roadSigns() {
  return paint(1024, 1024, (c) => {
    for (const [i, [, fa, en]] of routes.entries()) {
      c.save();
      c.translate((i % 2) * 512, (i >> 1) * 128);
      c.fillStyle = "#076042";
      c.fillRect(0, 0, 512, 128);
      c.fillStyle = c.strokeStyle = "#f7fff6";
      c.lineWidth = 3;
      c.beginPath();
      c.roundRect(6, 6, 500, 116, 11);
      c.stroke();
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(56, 98);
      c.lineTo(56, 31);
      c.moveTo(29, 58);
      c.lineTo(56, 31);
      c.lineTo(83, 58);
      c.stroke();
      c.textAlign = "center";
      c.direction = "rtl";
      c.font = "700 48px Vazirmatn, sans-serif";
      c.fillText(fa, 292, 57, 389);
      c.direction = "ltr";
      c.font = "600 34px Inter, sans-serif";
      c.fillText(en, 292, 102, 389);
      c.restore();
    }
  });
}

// The lamps cast overlapping pools onto the vaulted soffit and tiled wall.
// Bake their falloff into a repeating bay to keep the tunnel lit even on
// devices without dynamic shadows. The wall occupies the lower half.
export function tunnelLining() {
  return paint(512, 512, (c) => {
    const rand = random(790);
    c.fillStyle = "#33383c";
    c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 256; y += 64)
      for (let x = 0; x < 512; x += 128) {
        c.fillStyle = rand() > 0.5 ? "#54575a" : "#595a5b";
        c.fillRect(x, y, 127, 63);
      }
    for (let y = 256; y < 512; y += 16)
      for (let x = 0; x < 512; x += 32) {
        c.fillStyle =
          y >= 464
            ? "#414440"
            : y === 416
              ? "#ddb034"
              : y >= 368 && y < 416
                ? "#158276"
                : rand() > 0.5
                  ? "#b1b3aa"
                  : "#b6b8b2";
        c.fillRect(x, y, 31.4, 15.5);
      }
    const gradient = c.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, "#0a111a8a");
    gradient.addColorStop(0.39, "#0f141b60");
    gradient.addColorStop(0.5, "#f1e0b854");
    gradient.addColorStop(0.82, "#171c2418");
    gradient.addColorStop(1, "#05090e8a");
    c.fillStyle = gradient;
    c.fillRect(0, 0, 512, 512);
    const light = c.createRadialGradient(256, 246, 12, 256, 246, 256);
    light.addColorStop(0, "#fff2cfb5");
    light.addColorStop(0.45, "#ffe4b748");
    light.addColorStop(1, "#ffe6ba00");
    c.fillStyle = light;
    c.fillRect(0, 0, 512, 512);
  });
}
