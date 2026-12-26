import { random } from "./art";
import streetUrl from "./street.mp3";
import landingUrl from "./landing.wav";
import { createSpeech } from "./speech";

// The audio sprite has three male and three female takes in padded slots,
// followed by the full blast. One download and decode serves the whole crowd.
const slotSeconds = 1.6;
const takes = 3;

// The dashboard changes up every 42 km/h. Match those shifts even when the
// car is coasting downhill, and keep reverse in first.
export function gear(speed: number) {
  return 1 + Math.floor(Math.round(Math.abs(speed) * 3.6) / 42);
}

// Synthesize once per pistol. The short crack sits above a lower pressure
// pulse, two mechanical clicks and a band-limited street reflection.
function gunshot(context: BaseAudioContext, heavy: boolean) {
  const index = Number(heavy);
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.56), rate);
  const pcm = buffer.getChannelData(0);
  const rand = random(382 + index);
  let low = 0,
    mid = 0;
  const decay = (t: number, d: number) => (t < 0 ? 0 : Math.exp(-t / d));
  for (let i = 0; i < pcm.length; i++) {
    const t = i / rate,
      n = rand() * 2 - 1;
    mid += (n - mid) * (1 - Math.exp(-12000 / rate));
    low += (mid - low) * (1 - Math.exp(-1600 / rate));
    const crack =
      0.46 * n * decay(t, 0.007) + mid * decay(t, heavy ? 0.035 : 0.021);
    const thump = Math.sin(
      2 * Math.PI * ((heavy ? 63 : 101) * t + 2.7 * (1 - decay(t, 0.013))),
    );
    const body = (0.33 * thump + 1.5 * low) * decay(t, heavy ? 0.055 : 0.032);
    const clicks =
      (n - mid) * 0.16 * (decay(t - 0.032, 0.004) + decay(t - 0.084, 0.006));
    const echo =
      (low * 0.65 + mid * 0.1) *
      (decay(t - 0.068, 0.11) + decay(t - 0.117, 0.078));
    pcm[i] = 0.64 * Math.tanh(crack + body + clicks + echo);
  }
  return buffer;
}

export function createMix(ctx: BaseAudioContext) {
  const reports: AudioBuffer[] = [];
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 5;
  master.connect(limiter).connect(ctx.destination);
  const speech = createSpeech(ctx, master);

  function follow(param: AudioParam, value: number, seconds = 0.045) {
    param.setTargetAtTime(value, ctx.currentTime, seconds);
  }
  function volume() {
    const node = ctx.createGain();
    node.gain.value = 0;
    node.connect(master);
    return node;
  }
  function resonator(hz: number, q: number) {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = q;
    return filter;
  }
  function tone(hz: number, harmonics: number[]) {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(
      ctx.createPeriodicWave(
        new Float32Array(harmonics.length),
        Float32Array.from(harmonics),
      ),
    );
    osc.frequency.value = hz;
    osc.start();
    return osc;
  }

  // Skids and nitro share a noise source, silent during normal driving.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const skid = resonator(950, 14);
  const tyres = volume();
  noise.connect(skid).connect(tyres);
  noise.start();
  const rush = resonator(400, 0.85);
  const boost = volume();
  noise.connect(rush).connect(boost);
  let boosting = false;
  const trafficMotor = tone(47, [0, 0.35, 1, 0.22, 0.55, 0.16, 0.24]);
  const passing = volume();
  trafficMotor.connect(passing);

  // The firing pulses dominate the second harmonic.
  const engine = tone(
    17,
    [0, 0.34, 1, 0.16, 0.64, 0.09, 0.43, 0.14, 0.29, 0.08, 0.17, 0.04, 0.11],
  );
  const exhaust = ctx.createBiquadFilter();
  exhaust.type = "lowpass";
  const motor = volume();
  engine.connect(exhaust).connect(motor);

  // Run the sweep on the audio clock so even fast yelps stay smooth on
  // slow frames. A short reflection trails the direct sound.
  const wail = tone(1010, [0, 1, 0.32, 0.43, 0.12, 0.18, 0.04, 0.07]);
  const sweep = ctx.createOscillator();
  sweep.frequency.value = 0.32;
  const range = ctx.createGain();
  range.gain.value = 390;
  sweep.connect(range).connect(wail.frequency);
  sweep.start();
  const air = ctx.createBiquadFilter();
  air.type = "lowpass";
  const siren = volume();
  wail.connect(air).connect(siren);
  const echo = ctx.createDelay(0.1);
  echo.delayTime.value = 0.078;
  const reflection = ctx.createGain();
  reflection.gain.value = 0.2;
  air.connect(echo).connect(reflection).connect(siren);

  // Two differently tuned diaphragms come up to pitch at slightly
  // different rates and ring out after the switch opens.
  const horns = [403, 508].map((hz) => {
    const osc = tone(hz, [0, 1, 0.76, 0.51, 0.28, 0.39, 0.13, 0.2, 0.08, 0.06]);
    const level = volume();
    osc.connect(level);
    return { hz, osc, level };
  });
  // Feed only road sounds into the tunnel return. The radio and voices
  // retain their own mix, and muting master also silences the decay.
  const reflectionSend = ctx.createGain();
  const reflected = ctx.createDelay(0.25);
  reflected.delayTime.value = 0.115;
  const damping = ctx.createBiquadFilter();
  damping.type = "lowpass";
  damping.frequency.value = 2150;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.44;
  reflectionSend.gain.value = 0;
  for (const sound of [
    motor,
    tyres,
    passing,
    siren,
    ...horns.map((h) => h.level),
  ])
    sound.connect(reflectionSend);
  reflectionSend.connect(reflected).connect(damping).connect(master);
  damping.connect(feedback).connect(reflected);
  let enclosed = false;
  let sounding = false;
  function horn(on: boolean) {
    if (sounding === on) return;
    sounding = on;
    for (const { hz, osc, level } of horns) {
      follow(level.gain, on ? 0.145 : 0, on ? 0.009 : 0.026);
      if (on) {
        osc.frequency.setValueAtTime(hz * 0.94, ctx.currentTime);
        follow(osc.frequency, hz, hz > 450 ? 0.02 : 0.01);
      } else follow(osc.frequency, hz * 0.975, 0.03);
    }
  }

  function envelope(level: number, length: number) {
    const node = volume();
    const now = ctx.currentTime;
    node.gain.setValueAtTime(0, now);
    node.gain.linearRampToValueAtTime(level, now + 0.004);
    node.gain.exponentialRampToValueAtTime(0.0001, now + length);
    return node;
  }
  function thump(hz: number, level: number, length: number) {
    const oscillator = ctx.createOscillator();
    const now = ctx.currentTime;
    oscillator.frequency.setValueAtTime(hz, now);
    oscillator.frequency.exponentialRampToValueAtTime(hz * 0.25, now + length);
    oscillator.connect(envelope(level, length));
    oscillator.start();
    oscillator.stop(now + length);
  }
  function burst(hz: number, level: number, length: number) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(resonator(hz, 0.72)).connect(envelope(level, length));
    source.start(ctx.currentTime, Math.random(), length);
  }

  let street: AudioBuffer | undefined, landing: AudioBuffer | undefined;
  async function decode(url: string) {
    const response = await fetch(url);
    if (!response.ok)
      throw Error(`Audio sample ${url} returned ${response.status}`);
    return ctx.decodeAudioData(await response.arrayBuffer());
  }
  const voices = new Set<AudioBufferSourceNode>();
  const landings = new Set<AudioBufferSourceNode>();
  const nextTake = [0, 0];
  function stopSamples() {
    speech.stop();
    for (const group of [voices, landings]) {
      for (const source of group) source.stop();
      group.clear();
    }
  }
  return {
    master,
    speech,
    horn,
    tunnel(inside: boolean) {
      if (inside === enclosed) return;
      enclosed = inside;
      follow(reflectionSend.gain, inside ? 0.52 : 0, 0.16);
    },
    nitro(active: boolean) {
      if (boosting === active) return;
      boosting = active;
      if (active) {
        thump(135, 0.16, 0.24);
        rush.frequency.setValueAtTime(2400, ctx.currentTime);
      }
      follow(rush.frequency, active ? 850 : 240, 0.19);
      follow(boost.gain, active ? 0.37 : 0, active ? 0.014 : 0.06);
    },
    stopSamples,
    async loadSamples() {
      // Install independently so one failed download doesn't silence both.
      await Promise.all([
        decode(streetUrl).then((buffer) => {
          street = buffer;
        }),
        decode(landingUrl).then((buffer) => {
          landing = buffer;
        }),
      ]);
    },
    land(force: number, distance: number) {
      if (!landing || force <= 0 || distance >= 50) return;
      const source = ctx.createBufferSource();
      source.buffer = landing;
      source.playbackRate.value = 1.08 - 0.14 * force;
      const level = volume();
      level.gain.value =
        ((0.16 + 0.78 * force) * (1 - distance / 50)) / (1 + distance / 10);
      source.connect(level);
      landings.add(source);
      source.onended = () => landings.delete(source);
      source.start();
      return source;
    },
    scream(female: boolean, distance: number) {
      if (!street || voices.size >= 3) return;
      const group = Number(female);
      const slot = group * takes + nextTake[group];
      nextTake[group] = (nextTake[group] + 1) % takes;
      const source = ctx.createBufferSource();
      source.buffer = street;
      source.playbackRate.value = 0.94 + Math.random() * 0.12;
      const level = volume();
      level.gain.value = (speech.busy ? 0.1 : 0.38) / (1 + distance / 9);
      source.connect(level);
      // Offset simultaneous reactions instead of starting in unison.
      const when = ctx.currentTime + 0.09 * voices.size;
      source.start(when, slot * slotSeconds, slotSeconds);
      voices.add(source);
      source.onended = () => voices.delete(source);
      return source;
    },
    blast(distance: number) {
      const gain = 0.82 / (1 + distance / 16);
      if (!street) {
        thump(105, gain * 0.65, 0.85);
        burst(420, gain, 0.7);
        return;
      }
      const source = ctx.createBufferSource();
      source.buffer = street;
      source.playbackRate.value = 0.93 + Math.random() * 0.11;
      const level = volume();
      level.gain.value = gain;
      source.connect(level);
      source.start(ctx.currentTime, 2 * takes * slotSeconds);
      return source;
    },
    quiet(on: boolean) {
      speech.quiet(on);
      if (on) stopSamples();
      follow(master.gain, on ? 0 : 1, 0.008);
    },
    chime(hz: number, length = 0.18) {
      thump(hz, 0.12, length);
    },
    impact(speed: number) {
      const force = Math.min(1, speed / 24);
      thump(118 + Math.random() * 26, 0.12 + 0.3 * force, 0.25 + 0.22 * force);
      burst(650, 0.32 + 0.55 * force, 0.19 + 0.28 * force);
      burst(3600, force * 0.47, 0.12);
    },
    fire(heavy: boolean) {
      const source = ctx.createBufferSource();
      source.buffer = reports[Number(heavy)] ??= gunshot(ctx, heavy);
      source.playbackRate.value = 0.96 + Math.random() * 0.08;
      source.connect(master);
      source.start();
      return source;
    },
    step(speed: number) {
      thump(115 + Math.random() * 20, 0.04 + speed * 0.007, 0.13);
      burst(900 + Math.random() * 500, 0.12, 0.135);
    },
    drive(speed: number, power: number, throttle: boolean, slip: number) {
      const load = throttle ? 1 : 0;
      const pace = Math.min(1, speed / 40);
      const rpm = Math.max(850 + 850 * load, (speed * 480) / gear(speed));
      const idle =
        Math.sin(ctx.currentTime * 12) + 0.5 * Math.sin(ctx.currentTime * 17);
      const hz = ((rpm + idle * 21) / 60) * (power > 190 ? 1.5 : 1);
      follow(engine.frequency, hz, 0.075);
      follow(exhaust.frequency, 390 + hz * 4 + 850 * load);
      follow(motor.gain, power ? 0.061 + 0.063 * load + 0.03 * pace : 0);
      follow(skid.frequency, 820 + 260 * slip + 52 * idle);
      follow(tyres.gain, 0.86 * slip, 0.03);
    },
    street(traffic: number, patrolDistance: number) {
      follow(trafficMotor.frequency, 47 + 26 * traffic, 0.16);
      follow(passing.gain, 0.035 * traffic, 0.11);
      const proximity = Math.max(0, 1 - patrolDistance / 105);
      follow(siren.gain, 0.088 * proximity);
      follow(air.frequency, 1450 + 4200 * proximity, 0.14);
      follow(sweep.frequency, patrolDistance < 27 ? 3.1 : 0.32, 0.23);
    },
  };
}
