/* Recording from the Vail adapter.
 *
 * The adapter sends the time of each key-down and key-up. This renders those
 * as a clean tone, sample by sample, and hands it on as a `Recorder`, so
 * everything that reads a microphone take reads this the same way: the live
 * decode, the review, the stored audio and its download.
 *
 * The tone is rendered a little behind the clock (`HOLD_MS`). A key message
 * handled late still lands at the time it arrived, as long as it is no later
 * than that.
 */

import { micLog } from "@/micdebug";
import type { AudioClip } from "@/types";
import { keyIsDown, onKey, sidetoneHz } from "./adapter";
import { bandGate, loadWorklets, DEFAULT_MAX_SECONDS, type BandGate, type RecordOptions, type Recorder } from "./mic";

/** The rate the tone is rendered at. The app's own target audio uses the
 *  same. */
export const KEYED_RATE = 8000;
/** Raised-cosine edge length, s, as in `synthesize`. Both edges ramp from the
 *  key message, so every mark keeps its length. */
const RAMP_SEC = 0.005;
/** How far behind the clock the tone is rendered, ms. */
const HOLD_MS = 60;
/** How often the tone is rendered, ms. */
const RENDER_MS = 25;
const AMPLITUDE = 0.5;

/** Key-downs and key-ups in, a keyed tone out. Times are seconds from the
 *  start of the tape. */
export class KeyedTape {
  readonly rate: number;
  private readonly w: number;
  private readonly ramp: number;
  /** Samples rendered so far. */
  private n = 0;
  private events: Array<{ down: boolean; at: number }> = [];
  private level = 0;
  private from = 0;
  private to = 0;
  /** Samples into the ramp under way, or -1 for none. */
  private pos = -1;

  constructor(rate: number, toneHz: number) {
    this.rate = rate;
    this.w = (2 * Math.PI * toneHz) / rate;
    this.ramp = Math.max(1, Math.round(RAMP_SEC * rate));
  }

  /** Seconds rendered so far. */
  get renderedSec(): number {
    return this.n / this.rate;
  }

  /** The key went down or up at `atSec`. A time already rendered counts as
   *  the next sample. */
  key(down: boolean, atSec: number): void {
    const at = Math.max(this.n, Math.round(atSec * this.rate));
    if (at > Math.round(atSec * this.rate)) micLog("vail: a key message came too late to place", { atSec, renderedSec: this.renderedSec });
    this.events.push({ down, at });
  }

  /** The tone from where the last render ended up to `untilSec`. */
  render(untilSec: number): Float32Array {
    const end = Math.max(this.n, Math.floor(untilSec * this.rate));
    const out = new Float32Array(end - this.n);
    for (let i = 0; i < out.length; i++) {
      const at = this.n + i;
      while (this.events.length > 0 && this.events[0]!.at <= at) {
        const ev = this.events.shift()!;
        this.from = this.level;
        this.to = ev.down ? 1 : 0;
        this.pos = 0;
      }
      if (this.pos >= 0) {
        const p = Math.min(1, this.pos / this.ramp);
        this.level = this.from + ((this.to - this.from) * (1 - Math.cos(Math.PI * p))) / 2;
        this.pos = p >= 1 ? -1 : this.pos + 1;
      }
      out[i] = this.level * AMPLITUDE * Math.sin(this.w * at);
    }
    this.n = end;
    return out;
  }
}

/** The band, cut while you key, and the input played back: the same as a
 *  microphone recorder offers, driven by the key. Null without Web Audio. */
async function keyedAudio(toneHz: number): Promise<{
  band: BandGate;
  monitor(gain: number): void;
  key(down: boolean): void;
  close(): Promise<void>;
} | null> {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  try {
    await loadWorklets(ctx);
  } catch (e) {
    micLog("vail: no band player", e instanceof Error ? e.message : String(e));
    await ctx.close();
    return null;
  }
  const osc = ctx.createOscillator();
  osc.frequency.value = toneHz;
  const keyed = ctx.createGain();
  keyed.gain.value = keyIsDown() ? 1 : 0;
  osc.connect(keyed);
  osc.start();
  const { node: gate, band } = bandGate(ctx, keyed);
  const monitor = ctx.createGain();
  monitor.gain.value = 0;
  keyed.connect(monitor).connect(ctx.destination);
  return {
    band,
    monitor: (gain) => monitor.gain.setTargetAtTime(Math.max(0, gain), ctx.currentTime, 0.02),
    key: (down) => keyed.gain.setTargetAtTime(down ? 1 : 0, ctx.currentTime, 0.001),
    async close() {
      osc.stop();
      gate.disconnect();
      monitor.disconnect();
      keyed.disconnect();
      await ctx.close();
    },
  };
}

/** Record from the adapter. It must be connected. */
export async function startKeyedRecording(options: RecordOptions = {}): Promise<Recorder> {
  const rate = KEYED_RATE;
  const toneHz = sidetoneHz();
  const maxFrames = Math.ceil((options.maxSeconds ?? DEFAULT_MAX_SECONDS) * rate);
  const keepFrames = options.keepSeconds ? Math.ceil(options.keepSeconds * rate) : Infinity;
  const audio = await keyedAudio(toneHz);

  const origin = performance.now();
  const tape = new KeyedTape(rate, toneHz);
  if (keyIsDown()) tape.key(true, 0);
  const dropKey = onKey((down, atMs) => {
    tape.key(down, (atMs - origin) / 1000);
    audio?.key(down);
  });
  micLog("vail: recording", { rate, toneHz });

  let chunks: Float32Array[] = [];
  let total = 0;
  let dropped = 0;
  let restarts = 0;
  let lastReport = 0;
  let stopped = false;

  const take = (chunk: Float32Array) => {
    if (chunk.length === 0) return;
    chunks.push(chunk);
    total += chunk.length;
    while (chunks.length > 1 && total - dropped - chunks[0]!.length >= keepFrames) dropped += chunks.shift()!.length;
  };
  const timer = setInterval(() => {
    if (stopped) return;
    const chunk = tape.render((performance.now() - HOLD_MS - origin) / 1000);
    take(chunk);
    if (total >= maxFrames) {
      stopped = true;
      options.onLimit?.();
      return;
    }
    if (total - lastReport > rate / 8) {
      lastReport = total;
      let peak = 0;
      for (let i = 0; i < chunk.length; i++) peak = Math.max(peak, Math.abs(chunk[i]!));
      options.onLevel?.(peak, total / rate);
    }
  }, RENDER_MS);

  async function release(): Promise<void> {
    stopped = true;
    clearInterval(timer);
    dropKey();
    await audio?.close();
  }

  function collect(): AudioClip {
    const samples = new Float32Array(total - dropped);
    let at = 0;
    for (const c of chunks) {
      samples.set(c, at);
      at += c.length;
    }
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    return { samples, rate, peak };
  }

  return {
    elapsed: () => total / rate,
    peek: () => chunks[chunks.length - 1] ?? new Float32Array(0),
    rate,
    since(from) {
      const out = new Float32Array(Math.max(0, total - from));
      let end = total;
      let at = out.length;
      for (let i = chunks.length - 1; i >= 0 && end > from; i--) {
        const c = chunks[i]!;
        const start = end - c.length;
        const part = start >= from ? c : c.subarray(from - start);
        at -= part.length;
        out.set(part, at);
        end = start;
      }
      return out;
    },
    ...(audio ? { band: audio.band, monitor: audio.monitor } : {}),
    restarts: () => restarts,
    restart() {
      chunks = [];
      total = 0;
      dropped = 0;
      lastReport = 0;
      restarts++;
    },
    async stop() {
      // Everything up to now: the messages still to come are not waited for.
      if (!stopped) take(tape.render((performance.now() - origin) / 1000));
      await release();
      return collect();
    },
    async cancel() {
      chunks = [];
      total = 0;
      dropped = 0;
      await release();
    },
  };
}
