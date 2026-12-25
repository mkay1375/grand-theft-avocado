import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  cacheDir: "node_modules/.vite-radio",
  server: { host: "127.0.0.1", port: 4198, hmr: false },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://**", (route) => route.abort());
  // Keep the real media lifecycle and Web Audio graph. Play a local loop
  // instead of contacting the broadcaster, including on Chrome without HLS.
  await page.addInitScript(() => {
    window.MediaSource = window.ManagedMediaSource = undefined;
    window.streams = [];
    const src = Object.getOwnPropertyDescriptor(
      HTMLMediaElement.prototype,
      "src",
    );
    HTMLAudioElement.prototype.canPlayType = () => "probably";
    Object.defineProperty(HTMLAudioElement.prototype, "src", {
      ...src,
      set(url) {
        window.streams.push({ media: this, url });
        this.loop = true;
        src.set.call(this, "/src/street.mp3");
      },
    });
    const connect = MediaElementAudioSourceNode.prototype.connect;
    MediaElementAudioSourceNode.prototype.connect = function (filter) {
      window.radioFilter = filter;
      return connect.call(this, filter);
    };
  });
  const stations = [
    "ava",
    "payam",
    "javan",
    "tehran",
    "saba",
    "varzesh",
    "iran",
    "quran",
  ];
  const press = (key) => page.keyboard.press(key);
  const tap = (selector) => page.locator(selector).tap();
  const saved = () =>
    page.evaluate(() => localStorage.getItem("avocado.radio"));
  const ready = () => page.waitForSelector("#model:not(:empty)");
  async function check(index, status = index < 0 ? "off" : "live") {
    await page.waitForSelector(
      `#radio-toggle[data-station="${index}"][data-status="${status}"]`,
    );
    const active = await page.evaluate(() =>
      window.streams
        .filter(({ media }) => media.hasAttribute("src"))
        .map(({ url }) => url),
    );
    assert.deepEqual(
      active,
      status === "live"
        ? [
            `https://lb-cdn.sepehrtv.ir/securelive3/radio${stations[index]}/radio${stations[index]}.m3u8`,
          ]
        : [],
    );
  }

  await page.goto(server.resolvedUrls.local[0] + "?quality=low");
  await ready();
  await check(-1);
  for (let i = 0; i < stations.length; i++) {
    await press("q");
    await check(i);
    if (i === 0) assert.equal(await saved(), "avaa");
  }
  await press("q");
  await check(-1);
  assert.equal(await saved(), null);

  // The left neighbor of Off is Quran. Releasing Q confirms it once.
  await page.keyboard.down("q");
  await page.waitForSelector("#radio-wheel[open]");
  await press("ArrowLeft");
  await page.keyboard.up("q");
  await check(7);
  await page.keyboard.down("q");
  await page.waitForSelector("#radio-wheel[open]");
  await press("ArrowRight");
  await press("Escape");
  await page.keyboard.up("q");
  assert(await page.locator("#menu").isHidden());
  assert(await page.locator("#radio-wheel").isHidden());
  assert.equal(await saved(), "quran");

  await page.reload();
  await ready();
  assert.equal(await page.evaluate(() => window.streams.length), 0);
  await press("Shift");
  await check(7);
  await page.keyboard.down("q");
  await page.waitForSelector("#radio-wheel[open]");
  await page.keyboard.up("q");
  await check(7);
  await press("f");
  await page.waitForSelector("#fire");
  await press("q");
  assert(await page.locator("#radio-toggle").isHidden());
  assert.equal(await saved(), "quran");
  await page.waitForFunction(() => window.radioFilter.frequency.value < 1500);
  await press("f");
  await check(7);
  await page.waitForFunction(() => window.radioFilter.frequency.value > 10000);
  assert.equal(await page.evaluate(() => window.streams.length), 1);
  console.log(
    "Cycled all stations, confirmed and cancelled the wheel, restored and muffled Quran",
  );

  await press("m");
  await check(7, "muted");
  await press("m");
  await check(7);
  await press("h");
  await page.waitForSelector("#menu[open]");
  assert(
    await page.evaluate(() =>
      window.streams.every(({ media }) => media.paused),
    ),
  );
  await press("Escape");
  await check(7);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await check(7, "unavailable");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await check(7);

  await tap("#radio-toggle");
  await tap('#radio-wheel [data-station="1"]');
  await check(1);
  await page.setViewportSize({ width: 320, height: 568 });
  await tap("#radio-toggle");
  await tap('#radio-wheel [data-station="-1"]');
  await check(-1);
  assert.deepEqual(errors, []);
  console.log(
    "Muted, paused, reconnected and tuned by touch in both orientations",
  );

  // Exercise hls.js separately from the native audio test. The browser
  // resolves relative fragments against the redirected playlist URL.
  const hls = await browser.newPage();
  const base = "https://lb-cdn.sepehrtv.ir/securelive3/radioava/";
  await hls.route("**/radio-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
  await hls.goto(server.resolvedUrls.local[0] + "radio-test");
  await hls.route("https://**", (route) => {
    if (!route.request().url().endsWith(".m3u8")) return route.abort();
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      body: "#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\naudio.ts?part=1\n#EXT-X-ENDLIST\n",
    });
  });
  const fragment = hls.waitForRequest(/audio\.ts/);
  await hls.evaluate(async (url) => {
    Object.defineProperty(XMLHttpRequest.prototype, "responseURL", {
      get: () => url.replace("lb-cdn", "s1-cdn"),
    });
    const { createRadioStream } = await import("/src/radioStream.ts");
    const context = new AudioContext();
    createRadioStream(context, context.destination, () => {}).tune(url);
  }, base + "radioava.m3u8");
  assert.equal((await fragment).url(), base + "audio.ts?part=1");
  console.log(
    "Requested redirected HLS fragments through Sepehr's load balancer",
  );
} finally {
  await browser?.close();
  await server.close();
}
