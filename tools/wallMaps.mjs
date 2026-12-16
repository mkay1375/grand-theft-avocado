// Convert the original Poly Haven 2K JPEG pairs offline. No network calls.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { finishes } from "../src/wallFinishes.ts";

const source = process.argv[2];
if (!source) throw Error("Pass the directory of 2K source files");
const dest = "public/walls";
mkdirSync(dest, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  for (const id of finishes.flat()) {
    for (const kind of ["diff", "nor_gl"]) {
      const file = id + "_" + kind;
      const full =
        kind === "diff" && /brick_wall_00[13]$/.test(id)
          ? id + "_diffuse"
          : file;
      // Use a local route so large source images never need base64 encoding.
      await page.route(
        "https://art.invalid/**",
        (route) =>
          route.fulfill({
            path: join(source, full + "_2k.jpg"),
            contentType: "image/jpeg",
            headers: { "Access-Control-Allow-Origin": "*" },
          }),
        { times: 1 },
      );
      const result = await page.evaluate(
        async ({ file, kind }) => {
          const image = new Image();
          image.crossOrigin = "anonymous";
          image.src = "https://art.invalid/" + file;
          await image.decode();
          const canvas = document.createElement("canvas");
          const sizes = [];
          for (const width of [2048, 512]) {
            canvas.width = canvas.height = width;
            const ctx = canvas.getContext("2d", { alpha: false });
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(image, 0, 0, width, width);
            const quality =
              width === 512 ? 0.81 : kind === "diff" ? 0.91 : 0.87;
            sizes.push([
              width,
              canvas.toDataURL("image/webp", quality).split(",")[1],
            ]);
          }
          return sizes;
        },
        { file, kind },
      );
      for (const [width, data] of result)
        writeFileSync(
          join(dest, file + "_" + width + ".webp"),
          Buffer.from(data, "base64"),
        );
    }
    console.log(id);
  }
} finally {
  await browser.close();
}
