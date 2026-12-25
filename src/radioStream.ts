import type Hls from "hls.js";

export type RadioStatus = "off" | "connecting" | "live" | "unavailable";
export const radioRange = 40;

export function createRadioStream(
  context: AudioContext,
  output: AudioNode,
  report: (status: RadioStatus) => void,
) {
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = -3;
  const level = context.createGain();
  level.gain.value = 0;
  filter.connect(level).connect(output);
  let lastDistance: number | undefined;
  function listen(distance: number) {
    if (distance === lastDistance) return;
    lastDistance = distance;
    const inside = distance < 0;
    const gain = inside
      ? 0.58
      : (0.25 * Math.max(0, 1 - distance / radioRange)) / (1 + distance / 5);
    level.gain.setTargetAtTime(gain, context.currentTime, 0.06);
    filter.frequency.setTargetAtTime(
      inside ? 18000 : 940,
      context.currentTime,
      0.06,
    );
  }
  listen(-1);

  const hiss = context.createBuffer(
    1,
    Math.ceil(context.sampleRate * 0.16),
    context.sampleRate,
  );
  const samples = hiss.getChannelData(0);
  for (let i = 0; i < samples.length; i++)
    samples[i] = 0.14 * (Math.random() * 2 - 1) * (1 - i / samples.length) ** 2;
  let noise: AudioBufferSourceNode | undefined;
  let stop: (() => void) | undefined;

  function tune(url: string | null, staticNoise = false) {
    stop?.();
    stop = undefined;
    noise?.stop();
    noise = undefined;
    if (!url) {
      report("off");
      return;
    }
    if (staticNoise) {
      noise = context.createBufferSource();
      noise.buffer = hiss;
      noise.connect(filter);
      noise.start();
    }

    // Each selection owns its element. A pending import or rejected play()
    // from an earlier station must never start or stop the new one.
    const media = new Audio();
    media.crossOrigin = "anonymous";
    let input: MediaElementAudioSourceNode | undefined;
    let player: Hls | undefined;
    let timeout: number | undefined;
    function close() {
      stop = undefined;
      window.removeEventListener("offline", fail);
      clearTimeout(timeout);
      media.onwaiting =
        media.onplaying =
        media.onpause =
        media.onerror =
        media.onended =
          null;
      input?.disconnect();
      player?.destroy();
      media.pause();
      media.removeAttribute("src");
      media.load();
    }
    function fail() {
      if (stop !== close) return;
      close();
      report("unavailable");
      const retry = () => tune(url);
      window.addEventListener("online", retry, { once: true });
      stop = () => window.removeEventListener("online", retry);
    }
    function waiting() {
      if (timeout !== undefined) return;
      timeout = window.setTimeout(fail, 20000);
      report("connecting");
    }
    async function play(src: string) {
      input = context.createMediaElementSource(media);
      input.connect(filter);
      const { default: Hls } = await import("hls.js");
      if (stop !== close) return;
      if (Hls.isSupported()) {
        const origin = new URL(src).origin;
        player = new Hls({
          backBufferLength: 10,
          enableWorker: false,
          // Sepehr redirects playlists to an edge that rejects direct
          // cross-origin requests. Send relative segments through the same
          // load balancer as the playlist, even after a redirect.
          xhrSetup(xhr, url) {
            const request = new URL(url);
            xhr.open("GET", origin + request.pathname + request.search);
          },
        });
        player.on(Hls.Events.ERROR, (_, error) => {
          if (error.fatal) fail();
        });
        player.attachMedia(media);
        player.loadSource(src);
      } else if (media.canPlayType("application/vnd.apple.mpegurl")) {
        media.src = src;
      } else {
        return fail();
      }
      await media.play();
    }
    stop = close;
    if (!navigator.onLine) return fail();
    window.addEventListener("offline", fail);
    media.onpause = media.onerror = media.onended = fail;
    media.onwaiting = waiting;
    media.onplaying = () => {
      clearTimeout(timeout);
      timeout = undefined;
      report("live");
    };
    waiting();
    void play(url).catch(fail);
  }

  return { tune, listen };
}
