// Rebuild the desktop and mobile sheets offline with Node 24 and local Chrome.
// Each repeated shop uses UVs into a single district sheet at runtime.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { shopMix } from "../src/shopMix.ts";

// Brand names are fictional combinations of a local name and a trade.
const names = [
  "زعفرانیه شمیران نیاوران یاسمن چنار تجریش دربند باغ‌فردوس قلهک دارآباد الهیه فرشته ولنجک کامرانیه پاسارگاد",
  "سرو دریا سعادت گلستان بامداد پونک آسمان جویبار نصر سپهر شهرک‌غرب مهستان مرزداران سارا گلدیس",
  "دروس ظفر میرداماد بنفشه جردن اختیاریه ونک شبنم دولت آرارات نگارستان دیبا زمرد دریاچه اشراق",
  "هروی تهرانپارس شمشاد حکیمیه بوستان رسالت پاسداران قنات هفت‌حوض وفا فتح دماوند باران سراج نارون",
  "کوهسار فردوس اکباتان ارکیده بلوار ستارخان جنت‌آباد پرواز باغ‌فیض اشرفی نیلوفر الماس اشکان ارم کاج",
  "ولیعصر دانشگاه حجاب نرگس لاله یوسف‌آباد فاطمی پارک شریعتی حافظ انقلاب سپید اندیشه دانشجو قلم",
  "بهار سبلان سهروردی بهارنارنج عباس‌آباد خواجه‌نظام عشرت‌آباد بهارک گیلان مطهری هفت‌تیر رخشان نیرو بهارستان ارغوان",
  "نارمک فدک دردشت رز مروارید کرمان مجیدیه زرین هلال دشتستان پریا بهمن شادی فردوسی ساعی",
  "استادمعین آزادی مهرآباد شب‌بو آبی آذری معین صداقت آریانا پرواز آریا جاده البرز قلمکار رویا",
  "جی هاشمی نواب لادن سلسبیل بریانک رودکی مهرورز آذربایجان کارون پارمیس نوین نیایش کشاورز سروستان",
  "منیریه امیریه راه‌آهن ریحان جمهوری حر کارگر امید قزوین جمالزاده سخن مرکب پیکان هما اطلس",
  "پانزده‌خرداد عودلاجان پامنار شمعدانی بازار سنگلج بهارستان سرچشمه خیام سیروس تیمچه ترنج تاج نقش‌جهان مشک",
  "پیروزی نیروی‌هوایی صفا محبوبه سیزده‌آبان دماوند اشراق آبان شرق تهران‌نو آرا سپیدار عنبر عسل لبخند",
  "دولاب آهنگ نبرد مینا پرستار شکوفه صددستگاه شیوا سلیمانیه پرستو زعفران سامان کوروش بیدمجنون پژوهش",
  "افسریه مسعودیه مشیریه صدف کیانشهر خاوران اتابک کوثر رضویه بی‌سیم فولاد اتحاد بهار فدک قند",
  "نازی‌آباد خزانه یاخچی‌آباد نیلو میدان راه‌آهن جوادیه بعثت تختی آبان رخش صحافی مهتاب توچال آچار",
  "امامزاده‌حسن فلاح باغ‌خزانه نسترن ابوذر وصفنارد آذری بهاران زمزم سجاد کارا پرنیان حکمت مغان تبریز",
  "یافت‌آباد شادآباد یاسر شقایق فردا تولیددارو خلیج مهرگان بهشتی رجایی پارس آهنگر تابان گره ریحان",
  "خانی‌آباد نعمت‌آباد عبدل‌آباد یاس باران فیروزه صالح‌آباد دولتخواه شهرک کوی‌زهرا ستون بادام مسافر همدان دفتر",
  "شهرری صفائیه حضرتی مریم چشمه‌علی جوانمرد دولت‌آباد دیلمان ابن‌بابویه میدان بافت پسته صبا عود گلاب",
  "تهرانسر وردآورد چیتگر شیدا بلوط ویلاشهر استقلال شهرک‌دانش چیتگرنو بهارآزادی شتاب صنعت دانش همراه پونه",
  "دریاچه دهکده المپیک پامچال آبشار زیبادشت صدرا جنگل کوهپایه نسیم بادبان دارچین شفق پنجره رایحه",
].map((row) => row.split(" "));

const trades = {
  market: [
    "سوپرمارکت",
    "خواربار  •  لبنیات  •  مواد غذایی",
    "205845",
    "e7c44e",
    "bottles",
  ],
  bakery: ["نان سنگک", "پخت سنتی  •  نان کنجدی", "663720", "efbb68", "bread"],
  pharmacy: [
    "داروخانه",
    "دارو  •  بهداشتی  •  مکمل",
    "086c59",
    "80eeca",
    "boxes",
  ],
  florist: [
    "گل‌فروشی",
    "گل شاخه‌ای  •  دسته‌گل  •  گیاه آپارتمانی",
    "394543",
    "f2a4a4",
    "flowers",
  ],
  cafe: ["کافه", "قهوه  •  صبحانه  •  کیک", "293531", "deae6c", "coffee"],
  produce: [
    "میوه و تره‌بار",
    "میوه فصل  •  سبزی تازه",
    "42661f",
    "ffc952",
    "fruit",
  ],
  property: ["املاک", "خرید  •  فروش  •  اجاره", "263d59", "d8b274", "office"],
  juice: ["آبمیوه", "بستنی سنتی  •  آبمیوه طبیعی", "a93824", "ffcf62", "fruit"],
  kitchen: [
    "چلوکبابی",
    "غذای ایرانی  •  کباب زغالی",
    "8d2623",
    "f4bf66",
    "coffee",
  ],
  mobile: [
    "موبایل",
    "فروش  •  تعمیرات  •  لوازم جانبی",
    "154482",
    "7bd9eb",
    "phones",
  ],
  jeweller: [
    "طلا و جواهر",
    "طلا  •  نقره  •  جواهر",
    "231e1f",
    "edc780",
    "jewelry",
  ],
  pastry: [
    "شیرینی‌سرای",
    "کیک  •  دسر  •  شیرینی تازه",
    "633850",
    "f8ce90",
    "cakes",
  ],
  boutique: ["پوشاک", "لباس  •  کیف  •  کفش", "35313d", "d7b8ad", "dresses"],
  nuts: ["آجیل", "خشکبار  •  زعفران  •  آجیل تازه", "712b22", "ecb65c", "nuts"],
  carpet: ["فرش", "دستباف  •  گلیم  •  قالیچه", "661d21", "dfb77b", "rugs"],
  books: [
    "کتاب‌فروشی",
    "کتاب  •  نشریات  •  نوشت‌افزار",
    "2c505e",
    "ffb969",
    "books",
  ],
  perfume: ["عطریات", "عطر  •  ادکلن  •  گلاب", "5f4061", "efbfd9", "perfume"],
  hardware: [
    "ابزار",
    "ابزارآلات  •  یراق  •  قفل",
    "2b3544",
    "ffad38",
    "tools",
  ],
  tyre: [
    "لاستیک",
    "آپاراتی  •  بالانس  •  تعویض روغن",
    "373535",
    "f28042",
    "tyres",
  ],
  print: ["چاپ", "چاپ دیجیتال  •  کپی  •  صحافی", "184d65", "ff8a9b", "office"],
};

const brands = shopMix.map((mix, i) =>
  mix.map((trade, k) => {
    const [title, line, base, accent, type] = trades[trade];
    return {
      trade,
      title,
      line,
      base: "#" + base,
      accent: "#" + accent,
      type,
      name: names[i][k],
    };
  }),
);
const all = new Set();
for (const row of brands) {
  assert.equal(row.length, 15);
  for (const b of row) {
    const title = b.title + " " + b.name;
    assert.ok(b.name && !all.has(title), title);
    all.add(title);
  }
}
assert.equal(all.size, 330);
const directory = new URL("../public/shops/", import.meta.url);
mkdirSync(directory, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  for (const weight of [400, 700, 900]) {
    const src = readFileSync(
      new URL(
        "../node_modules/@fontsource/vazirmatn/files/vazirmatn-arabic-" +
          weight +
          "-normal.woff2",
        import.meta.url,
      ),
    );
    await page.evaluate(
      async ({ data, weight }) => {
        const f = new FontFace(
          "Vazirmatn",
          "url(data:font/woff2;base64," + data + ")",
          { weight: String(weight) },
        );
        document.fonts.add(await f.load());
      },
      { data: src.toString("base64"), weight },
    );
  }
  let total = 0;
  for (const [i, row] of brands.entries()) {
    const sheets = await page.evaluate(draw, { district: i + 1, row });
    for (const [size, uri] of Object.entries(sheets)) {
      const buffer = Buffer.from(uri.split(",")[1], "base64");
      total += buffer.length;
      writeFileSync(new URL(i + 1 + "-" + size + ".webp", directory), buffer);
    }
  }
  console.log(
    all.size +
      " storefronts across " +
      brands.length +
      " districts, " +
      total +
      " bytes including mobile",
  );
} finally {
  await browser.close();
}

// 18 slots per sheet, each with a four-pixel gutter. Both sizes have the
// same normalized coordinates. Keep the 104 px fascia in sync with shops.ts.
function draw({ district, row }) {
  const canvas = document.createElement("canvas");
  canvas.width = 2304;
  canvas.height = 2016;
  const c = canvas.getContext("2d");
  let state = district * 7499;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const rect = (color, x, y, w, h) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const ellipse = (color, x, y, rx, ry = rx) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  };
  const polygon = (color, ...points) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  const gradient = (x, y, w, h, ...colors) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  const glow = (x, y, r, color) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    rect(g, x - r, y - r, 2 * r, 2 * r);
  };
  function label(text, x, y, size, weight, color, max = 730) {
    c.font = weight + " " + size + "px Vazirmatn";
    c.textAlign = "center";
    c.direction = "rtl";
    c.fillStyle = color;
    c.fillText(text, x, y, max);
  }
  const hues = [
    "#c17d47",
    "#cf4f37",
    "#e5d7af",
    "#ecb534",
    "#346184",
    "#3b8873",
    "#b94257",
    "#837052",
  ];
  const metal = gradient(
    0,
    0,
    0,
    328,
    "#f1e8d7",
    "#8c867d",
    "#e0e0e0",
    "#786f63",
  );
  function fascia(b, id) {
    const { name, title, line, trade, base, accent } = b;
    rect(base, 0, 0, 768, 109);
    const design = trade === "pharmacy" ? 1 : (id + district) % 6;
    const pale = design === 2;
    const ink = pale ? base : "#fff6e6";
    if (pale) rect("#e1dbca", 0, 0, 768, 109);
    if (design === 1 || design === 4) {
      for (let i = 0; i < 768; i += 8) {
        rect("#10090052", i, 0, 2, 108);
        rect("#fff8cf1a", i + 2, 0, 1, 108);
      }
      rect("#00000024", 132, 8, 508, 92);
      for (const x of [115, 650]) rect(accent, x, 12, 2, 84);
    } else if (design === 3) {
      for (let i = 0; i < 3; i++) {
        const t = i * 32;
        polygon(accent, t, 0, t + 22, 0, t + 80, 108, t + 58, 108);
        polygon(accent, 768 - t, 0, 746 - t, 0, 688 - t, 108, 710 - t, 108);
      }
    } else if (design === 0 || design === 5) {
      c.strokeStyle = accent;
      c.lineWidth = 2;
      c.strokeRect(12, 9, 744, 90);
      for (const x of [32, 736])
        for (const y of [22, 86]) ellipse(accent, x, y, 3);
    }
    rect(
      gradient(
        0,
        0,
        0,
        110,
        "#0000007a",
        "#00000000",
        "#ffd9bc0c",
        "#00000020",
      ),
      0,
      0,
      768,
      107,
    );
    rect("#1d1b19", 0, 106, 768, 3);
    if (trade === "pharmacy") {
      for (const x of [73, 695]) {
        rect(accent, x - 8, 20, 16, 64);
        rect(accent, x - 32, 44, 64, 16);
      }
    } else if (design !== 3) {
      // Letterpressed seals, modelled on hand-painted enamel and brass plaques.
      for (const x of [73, 695]) {
        const mark = pale ? base : accent;

        c.save();
        c.translate(x, 53);
        c.strokeStyle = mark;
        c.lineWidth = 2;
        if (trade === "cafe") {
          c.beginPath();
          c.arc(19, -1, 8, 0, Math.PI * 2);
          c.stroke();
          polygon(mark, -21, -8, 20, -8, 14, 13, -15, 13);
          for (let i = -1; i <= 1; i++) rect(mark, i * 10, -24, 2, 11);
          rect(mark, -25, 17, 50, 3);
        } else if (trade === "property") {
          polygon(mark, -31, -2, 0, -26, 31, -2, 22, -2, 0, -18, -22, -2);
          rect(mark, -18, -3, 36, 23);
          rect(pale ? "#e1dbca" : base, -4, 5, 8, 15);
        } else if (trade === "books" || trade === "print") {
          for (const s of [-1, 1]) {
            polygon(mark, 3 * s, -14, 29 * s, -21, 29 * s, 14, 3 * s, 21);
          }
        } else if (trade === "mobile") {
          c.lineWidth = 4;
          c.strokeRect(-15, -24, 30, 48);
          ellipse(mark, 0, 17, 2);
          rect(mark, -6, -19, 12, 2);
        } else if (
          trade === "carpet" ||
          trade === "jeweller" ||
          trade === "perfume"
        ) {
          for (const a of [22, 13, 4]) {
            c.beginPath();
            c.moveTo(0, -a * 1.35);
            c.lineTo(a, 0);
            c.lineTo(0, a * 1.35);
            c.lineTo(-a, 0);
            c.closePath();
            c.stroke();
          }
        } else {
          const petals = trade === "florist" ? 6 : 8;
          if (design === 0 || design === 1) {
            c.beginPath();
            c.arc(0, 0, 32, 0, 2 * Math.PI);
            c.stroke();
          }
          for (let n = 0; n < petals; n++) {
            if (trade === "florist") ellipse(mark, 0, -16, 6, 9);
            else polygon(mark, 0, -6, 5, -12, 0, -25, -5, -12);
            c.rotate((2 * Math.PI) / petals);
          }
          ellipse(mark, 0, 0, 4);
        }
        c.restore();
      }
    }
    const main = title + " " + name;
    if (design === 4 || design === 3) {
      label(title, 544, 69, 39, 700, accent, 161);
      label(name, 290, 77, 68, 900, ink, 248);
    } else {
      label(
        main,
        387,
        design === 5 ? 84 : 61,
        design === 5 ? 69 : 51,
        900,
        "#140e0d9e",
        480,
      );
      label(
        main,
        384,
        design === 5 ? 80 : 58,
        design === 5 ? 69 : 51,
        900,
        ink,
        480,
      );
      if (design !== 5)
        label(line, 384, 92, 21, 700, pale ? base : accent, 430);
    }
  }

  // Products are painted in shelf coordinates with the baseline at y=0.
  function products(type, w, h) {
    const count =
      type === "books"
        ? 26
        : type === "tyres" || type === "jewelry" || type === "coffee"
          ? 4
          : type === "rugs" || type === "dresses"
            ? 3
            : type === "phones" || type === "tools" || type === "flowers"
              ? 6
              : 10;
    const step = w / count;
    for (let i = 0; i < count; i++) {
      c.save();
      c.translate((i + 0.5) * step, 0);
      const v = h * (0.68 + rand() * 0.28),
        tint = pick(hues);
      const a = step * 0.4;
      if (type === "bottles" || type === "perfume") {
        const glass = gradient(-a, 0, 2 * a, 0, "#f2ffff76", tint, "#22160b");
        rect(glass, -a, -v * 0.75, 2 * a, v * 0.75);
        rect(glass, -a * 0.5, -v * 0.92, a, v * 0.2);
        rect(
          type === "perfume" ? "#d1ba7a" : "#efe8d9",
          -a * 0.6,
          -v,
          1.2 * a,
          v * 0.13,
        );
        rect("#efe4d0", -a, -v * 0.51, 2 * a, v * 0.24);
        rect(tint, -a * 0.7, -v * 0.44, 1.4 * a, 2);
        rect("#ffffff5c", -a * 0.72, -v * 0.73, 2, v * 0.65);
      } else if (type === "books" || type === "boxes") {
        const book = type === "books";
        const half = step * 0.48;
        rect(book ? tint : "#ede3cc", -half, -v, half * 2, v);
        rect(
          book ? "#f7dab7" : tint,
          -half,
          -v * 0.7,
          2 * half,
          v * (book ? 0.07 : 0.32),
        );
        rect(book ? "#e1dac6" : tint, -half, -v * 0.17, 2 * half, 2);
        rect("#00000046", half - 2, -v, 2, v);
      } else if (
        type === "fruit" ||
        type === "nuts" ||
        type === "cakes" ||
        type === "bread"
      ) {
        const radius = type === "nuts" ? 2.4 : type === "bread" ? 7 : 5;
        const mix =
          type === "fruit"
            ? pick(["#d65826", "#eca725", "#a4b83a", "#b83421", "#538637"])
            : type === "nuts"
              ? pick(["#c39160", "#966445", "#a6aa54", "#d2b88b"])
              : "#d39554";
        for (
          let j = 0;
          j < Math.ceil((a * v * 0.78) / (radius * radius));
          j++
        ) {
          const x = rand() * a * 2 - a,
            y = -v * (0.14 + rand() * 0.65);
          ellipse(mix, x, y, radius, type === "bread" ? radius * 1.6 : radius);
          ellipse(
            "#fffcd96b",
            x - 1,
            y - radius * 0.48,
            radius * 0.55,
            radius * 0.31,
          );
        }
        if (type === "cakes") {
          rect("#eed8b3", -a, -v * 0.72, 2 * a, v * 0.71);
          rect("#69372c", -a, -v * 0.28, 2 * a, v * 0.16);
          ellipse("#b4302e", 0, -v * 0.76, 4);
        }
        rect("#855539", -a - 1, -v * 0.22, 2 * a + 2, 0.22 * v);
        rect("#efdfb9", -a * 0.53, -v * 0.24, 1.1 * a, v * 0.17);
      } else if (type === "flowers") {
        const color = pick(["#ad2f45", "#faf7e2", "#ef7b50", "#d89ebe"]);
        for (let j = 0; j < 26; j++) {
          const x = (rand() - 0.5) * step,
            y = -v * (0.25 + rand() * 0.73);
          ellipse(pick(["#346338", "#49732f", "#738437"]), x, y, 4, 10);
          if (j % 2 === 0) {
            ellipse(color, x, y - 7, 4.7);
            ellipse("#efc84c", x, y - 7, 1.8);
          }
        }
        polygon(
          "#b26642",
          -a,
          -v * 0.37,
          a,
          -v * 0.37,
          a * 0.7,
          0,
          -a * 0.7,
          0,
        );
        rect("#cb8c70", -a, -v * 0.39, 2 * a, 3);
      } else if (type === "coffee") {
        rect("#352d25", -a * 0.52, -v * 0.95, a * 1.05, 0.94 * v);
        rect("#dfc59f", -a * 0.38, -v * 0.68, 0.78 * a, v * 0.53);
        ellipse("#513b2a", 0, -v * 0.4, a * 0.22);
        rect("#e19e52", -a * 0.5, -v, a, 0.1 * v);
      } else if (type === "phones") {
        rect("#171b20", -a * 0.64, -v, 1.28 * a, v);
        rect(
          gradient(0, -v, a, v, tint, "#222433"),
          -a * 0.56,
          -v + 3,
          1.12 * a,
          v - 7,
        );
        rect("#ced0c5", -a * 0.8, -4, 1.6 * a, 4);
      } else if (type === "jewelry") {
        polygon(
          "#312726",
          -a,
          -v * 0.8,
          -a * 0.38,
          -v,
          0.38 * a,
          -v,
          a,
          -v * 0.8,
          0.7 * a,
          0,
          -0.7 * a,
          0,
        );
        c.strokeStyle = "#f2d578";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, -v * 0.8, a * 0.77, 0, Math.PI);
        c.stroke();
        ellipse("#ffe7a4", 0, -v * 0.8 + a * 0.77, 4, 6);
      } else if (type === "rugs") {
        rect("#873736", -a, -h, 2 * a, h);
        rect("#dfb269", -a + 3, -h + 3, 2 * a - 6, h - 6);
        rect("#782623", -a + 6, -h + 6, 2 * a - 12, h - 12);
        for (let j = 0; j < 3; j++) {
          const x = a * 0.7 - j * 4,
            y = h * 0.36 - j * 7;
          polygon(
            ["#d6b780", "#364659", "#dbb78f"][j],
            0,
            -h / 2 - y,
            x,
            -h / 2,
            0,
            -h / 2 + y,
            -x,
            -h / 2,
          );
        }
      } else if (type === "dresses") {
        const fabric = gradient(-a, 0, 2 * a, 0, "#2b2b35", tint, "#242027");
        const k = h * 0.95;
        polygon(
          fabric,
          -a * 0.46,
          -k,
          a * 0.46,
          -k,
          a,
          -k * 0.56,
          a * 0.58,
          -k * 0.48,
          a * 0.41,
          -k * 0.68,
          a * 0.7,
          0,
          -a * 0.7,
          0,
          -a * 0.41,
          -k * 0.68,
          -a * 0.58,
          -k * 0.48,
          -a,
          -k * 0.56,
        );
        rect("#e7e1d24a", -1, -k, 2, k);
        rect("#2f2625", -a * 0.53, -k * 0.57, a * 1.1, 5);
      } else if (type === "tyres") {
        const rad = Math.min(a * 1.2, h * 0.45);
        for (let j = 0; j < 3; j++)
          ellipse(
            ["#1a1b1b", "#544d49", "#161718"][j],
            0,
            -rad,
            rad * (1 - 0.18 * j),
          );
        ellipse("#4f555c", 0, -rad, rad * 0.48);
        ellipse("#15161b", 0, -rad, rad * 0.38);
      } else if (type === "tools") {
        rect("#d6581a", -4, -v * 0.8, 8, v * 0.8);
        rect("#afada4", -a * 0.7, -v, a * 1.4, v * 0.29);
      } else {
        rect("#eee9d9", -a, -v, 2 * a, v);
        for (let j = 0; j < 3; j++)
          rect("#343638", -a * 0.78, -v * 0.84 + j * 4, 1.5 * a, 1.6);
        rect(tint, -a * 0.78, -v * 0.35, 1.5 * a, 4);
      }
      c.restore();
    }
  }

  function shop(b, id) {
    const { type, base, accent } = b;
    const tiny = [
      "books",
      "nuts",
      "boxes",
      "bottles",
      "perfume",
      "cakes",
      "bread",
      "fruit",
      "office",
    ].includes(type);
    const gold = [
      "coffee",
      "jewelry",
      "cakes",
      "bread",
      "rugs",
      "dresses",
    ].includes(type);
    const lamp = gold ? "#ffe09b" : "#fffce4";
    const wall = gold ? "#6c4a35" : "#536062";
    rect(
      gradient(0, 104, 0, 230, "#17171b", wall, "#1d1716"),
      0,
      106,
      768,
      230,
    );
    // Ceiling, back wall, return walls and receding pavement.
    polygon("#8c7865", 0, 108, 768, 108, 637, 151, 131, 151);
    rect(wall, 131, 151, 506, 134);
    polygon("#aa947c", 0, 336, 768, 336, 637, 285, 131, 285);
    for (let dx = 0; dx < 768; dx += 68) {
      rect("#00000028", dx, 151, 3, 133);
      polygon(
        "#382b2773",
        dx,
        336,
        dx + 2,
        336,
        dx * 0.66 + 132,
        285,
        dx * 0.66 + 131,
        285,
      );
    }
    for (const yy of [290, 301, 318]) rect("#544947", 0, yy, 768, 1);
    for (let x = 129; x < 650; x += 85) {
      rect(lamp, x - 11, 141, 22, 3);
      glow(x, 141, 36, gold ? "#ffcd6855" : "#fffad344");
    }
    rect(base, 323, 169, 122, 39);
    label(b.name, 384, 196, 22, 700, "#fff4d5", 115);
    for (const left of [20, 493]) {
      c.save();
      c.translate(left, 0);
      rect("#1c1917", 0, 155, 255, 158);
      const n = tiny ? 4 : ["dresses", "rugs"].includes(type) ? 1 : 2;
      const spacing = 149 / n;
      for (let j = 0; j < n; j++) {
        const y = 159 + (j + 1) * spacing;
        rect(
          gradient(0, y - spacing, 0, spacing, "#322d2b", "#655b50"),
          4,
          y - spacing,
          247,
          spacing,
        );
        c.save();
        c.translate(7, y - 4);
        products(type, 241, spacing - 6);
        c.restore();
        rect(gold ? "#90674a" : "#bab8b4", 0, y - 4, 255, 4);
        rect("#f8f6df", 0, y - 4, 255, 1);
        rect("#18181a69", 1, y, 254, 5);
      }
      if (["coffee", "jewelry", "cakes", "phones", "office"].includes(type)) {
        rect(base, -9, 277, 273, 48);
        rect(
          gradient(0, 270, 0, 55, "#15130da8", "#fff09c00", "#211e1a77"),
          -9,
          277,
          273,
          48,
        );
        rect(metal, -9, 271, 273, 6);
        rect(accent, -9, 277, 273, 2);
        label(b.name, 126, 309, 21, 700, accent, 220);
      }
      c.restore();
    }
    for (const x of [104, 267, 498, 671]) {
      if (gold) {
        rect("#121211", x, 108, 2, 43);
        polygon(base, x - 8, 132, x + 8, 132, x + 21, 152, x - 21, 152);
        rect(lamp, x - 21, 152, 42, 3);
        glow(x, 158, 52, "#fada8591");
      } else {
        rect(lamp, x - 63, 131, 126, 5);
        rect("#efe7d693", x - 63, 137, 126, 2);
      }
    }
    // Glass gathers a soft skyline and cool horizontal glints. Close-up
    // translucent glass and its world reflection are added by the renderer.
    rect("#93bdd016", 0, 110, 768, 220);
    for (let x = 0; x < 768; x += 67) {
      const y = 180 + rand() * 80;
      rect("#21364939", x, y, 67, 334 - y);
      for (let i = 0; i < 4; i++)
        rect("#c9e6f02c", x + i * 16 + 5, y + 9, 8, 24);
    }
    polygon("#d5edf419", 69, 109, 179, 109, 124, 334, 14, 334);
    polygon("#d5eff220", 537, 109, 568, 109, 513, 334, 482, 334);
    rect("#182c3f56", 288, 109, 192, 218);
    for (const x of [3, 136, 283, 382, 478, 626, 757]) {
      rect("#202225", x, 109, 7, 222);
      rect("#b9b09b", x, 109, 2, 222);
    }
    rect("#232429", 0, 156, 768, 5);
    rect("#aea89c", 0, 156, 768, 1);
    rect("#2e2a2a", 0, 318, 768, 16);
    rect(metal, 0, 318, 768, 3);
    rect(gradient(0, 109, 0, 42, "#110d0db4", "#120e1100"), 0, 109, 768, 42);
    if (id % 4 === 0) {
      rect("#ffefd9", 399, 206, 62, 29);
      label("باز است", 430, 226, 16, 700, "#73140b", 59);
    }
    fascia(b, id);
  }

  function residence(i) {
    const base = pick(["#9a8b7b", "#c7bcac", "#b3997a", "#b3aba1"]);
    rect(base, 0, 0, 768, 336);
    for (let y = 0; y < 330; y += 29) {
      rect("#4f47413f", 0, y, 768, 2);
      for (let x = (y % 2) * 59; x < 768; x += 118)
        rect("#3629242b", x, y, 2, 29);
    }
    const left = i === 15 ? 14 : 147;
    const w = 768 - left * 2;
    rect("#362c27", left, 58, w, 270);
    for (let x = left + 9; x < 768 - left - 9; x += 17) {
      rect(i === 16 ? "#885f40" : "#656059", x, 70, 14, 246);
      rect("#d3be9c60", x, 70, 2, 246);
    }
    if (i === 17) {
      for (let y = 75; y < 310; y += 12) rect(metal, left + 10, y, w - 20, 9);
    }
    for (const x of [left, 381, 768 - left - 7]) rect("#211f20", x, 66, 8, 259);
    for (const y of [74, 164, 304]) rect("#2e2a26", left, y, w, 8);
    rect("#1e1917", left - 8, 52, w + 16, 12);
    rect("#cfb68a", 364, 185, 5, 50);
    rect("#cfb68a", 401, 185, 5, 50);
    rect(gradient(0, 48, 0, 90, "#161a1c86", "#21171200"), left, 50, w, 90);
    if (i !== 15) {
      rect("#164879", 646, 110, 72, 48);
      label(
        new Intl.NumberFormat("fa-IR").format(district * 3 + i),
        682,
        145,
        29,
        700,
        "#eee",
        66,
      );
      rect("#413c3a", 655, 178, 42, 73);
      for (let y = 185; y < 220; y += 5) rect("#bbbbad", 660, y, 31, 2);
      ellipse("#cfcbad", 675, 234, 7);
    }
  }
  for (let id = 0; id < 18; id++) {
    c.save();
    c.translate((id % 3) * 768, Math.floor(id / 3) * 336);
    c.beginPath();
    c.rect(0, 0, 768, 336);
    c.clip();
    if (id < 15) shop(row[id], id);
    else residence(id);
    c.restore();
  }
  const image = c.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = (rand() - 0.5) * 9;
    for (let j = 0; j < 3; j++) image.data[i + j] += value;
  }
  c.putImageData(image, 0, 0);
  const mobile = document.createElement("canvas");
  mobile.width = canvas.width / 2;
  mobile.height = canvas.height / 2;
  const small = mobile.getContext("2d");
  small.imageSmoothingQuality = "high";
  small.drawImage(canvas, 0, 0, mobile.width, mobile.height);
  return {
    full: canvas.toDataURL("image/webp", 0.89),
    mobile: mobile.toDataURL("image/webp", 0.9),
  };
}
