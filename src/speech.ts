import { assetUrl } from "./assets";
import type { Point } from "./mapViewport";

// A single voice channel. An interruption also cancels a clip which has
// started downloading but hasn't made it through decodeAudioData yet.
export function createSpeech(ctx: BaseAudioContext, master: AudioNode) {
  const radio = ctx.createGain();
  radio.connect(master);
  const pan = ctx.createStereoPanner();
  pan.connect(master);
  const recent = new Map<string, number>();
  let silent = false;
  let current:
    | {
        priority: number;
        request: AbortController;
        source?: AudioBufferSourceNode;
        gain: GainNode;
        origin?: Point;
      }
    | undefined;
  function stop() {
    if (!current) return;
    const { source, request, gain } = current;
    current = undefined;
    request.abort();
    if (source) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      source.stop(ctx.currentTime + 0.04);
    }
    radio.gain.setTargetAtTime(1, ctx.currentTime, 0.18);
  }

  // Keep positional speech in the world when the camera turns. The phone
  // and police radio have no street position.
  function listen(at: Point, yaw: number) {
    if (!current?.origin) return;
    const dx = current.origin.x - at.x;
    const dz = current.origin.z - at.z;
    const d = Math.hypot(dx, dz);
    const range = current.priority === 0 ? 25 : 52;
    if (d >= range) return stop();
    const side = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(3, d);
    pan.pan.setTargetAtTime(0.7 * side, ctx.currentTime, 0.06);
    current.gain.gain.setTargetAtTime(
      (0.98 * (1 - d / range)) / (1 + d / 29),
      ctx.currentTime,
      0.06,
    );
  }

  // Choose before fetching. Production URLs carry a content hash, so even
  // a long session can reuse HTTP cache entries without retaining decoded PCM.
  function say(ids: string[], origin?: Point, priority = 1) {
    if (silent || (current && current.priority >= priority)) return false;
    const now = ctx.currentTime;
    const choices = ids.filter((id) => (recent.get(id) ?? 0) <= now);
    if (!choices.length) return false;
    const id = choices[Math.floor(Math.random() * choices.length)];
    recent.set(id, now + 75);
    stop();
    const request = new AbortController();
    const gain = ctx.createGain();
    gain.connect(pan);
    if (origin) gain.gain.value = 0.65;
    else pan.pan.setTargetAtTime(0, now, 0.01);
    const clip: NonNullable<typeof current> = {
      request,
      priority,
      gain,
      origin,
    };
    current = clip;
    const timeout = setTimeout(() => {
      if (current === clip) stop();
    }, 2200);
    async function play() {
      try {
        const response = await fetch(assetUrl("voices/" + id + ".mp3"), {
          signal: request.signal,
          cache: import.meta.env.DEV ? "default" : "force-cache",
        });
        if (!response.ok) throw Error(String(response.status));
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        if (current !== clip) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        radio.gain.setTargetAtTime(0.35, ctx.currentTime, 0.055);
        source.onended = () => {
          if (current !== clip) return;
          current = undefined;
          radio.gain.setTargetAtTime(1, ctx.currentTime, 0.18);
        };
        source.start(Math.max(ctx.currentTime, now + 0.12));
        clip.source = source;
      } catch {
        if (current === clip) {
          recent.set(id, ctx.currentTime + 12);
          stop();
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    void play();
    return true;
  }
  return {
    radio,
    listen,
    say,
    stop,
    get busy() {
      return !!current;
    },
    quiet(on: boolean) {
      silent = on;
      if (on) stop();
    },
  };
}
