/* A stand-in Vail adapter, for trying the adapter's path with none plugged
 * in: `__cwt.mockVail()` in the console, and the tests.
 *
 * It takes the place of `navigator.requestMIDIAccess` with one MIDI port
 * that answers as the adapter does (see vail.ts): CC0 is sent back, CC1 sets
 * the speed, a program change sets the keyer. `key("CQ")` keys text at that
 * speed, as the adapter's keyer would, each message stamped with the time it
 * was meant for.
 */

import { keyingPlan } from "@/audio/synth";
import { targetTiming } from "@/timing/model";
import { DAH_NOTE, DIT_NOTE, KEY_NOTE } from "./vail";

type Listener = (ev: { data: Uint8Array; timeStamp: number }) => void;

export interface MockVail {
  /** Every message the app sent, oldest first. */
  readonly sent: number[][];
  /** The adapter is in keyboard mode, as from power-up. */
  readonly keyboard: boolean;
  /** The dit length CC1 set, ms. */
  readonly ditMs: number;
  /** The keyer a program change set. */
  readonly keyer: number;
  /** Key `text` at the speed the app set, as the adapter's keyer does.
   *  Resolves when it is sent. */
  key(text: string): Promise<void>;
  /** The key down or up now, stamped `timeStamp` (default: now). */
  press(down: boolean, timeStamp?: number): void;
  /** A paddle down or up now, as the adapter sends it in passthrough. */
  paddle(which: "dit" | "dah", down: boolean): void;
  /** Unplug the adapter, or plug it in again. */
  unplug(): void;
  plug(): void;
  /** Put the real `requestMIDIAccess` back. */
  remove(): void;
}

/** Key `text` with a dit of `ditMs`: `edge` is called at each key-down and
 *  key-up, with the time it was meant for. Resolves when it is sent. */
export function keyText(text: string, ditMs: number, edge: (down: boolean, atMs: number, dah: boolean) => void): Promise<void> {
  const timing = targetTiming(1200 / ditMs, 1200 / ditMs);
  const start = performance.now() + 20;
  let at = 0;
  const timers: Array<Promise<void>> = [];
  const later = (down: boolean, atMs: number, dah: boolean) =>
    timers.push(
      new Promise((resolve) =>
        setTimeout(() => {
          edge(down, atMs, dah);
          resolve();
        }, atMs - performance.now()),
      ),
    );
  for (const [on, sec] of keyingPlan(text, timing)) {
    if (on) {
      const dah = sec >= 2 * timing.unitSec;
      later(true, start + at * 1000, dah);
      later(false, start + (at + sec) * 1000, dah);
    }
    at += sec;
  }
  return Promise.all(timers).then(() => undefined);
}

const NAME = "Seeed XIAO M0 (mock Vail adapter)";

export function installMockVail(options: { answers?: boolean } = {}): MockVail {
  const answers = options.answers ?? true;
  const listeners = new Set<Listener>();
  let connected = true;
  let keyboard = true;
  let ditMs = 100;
  let keyer = 8;
  const sent: number[][] = [];
  let access: { onstatechange: ((ev: unknown) => void) | null } | null = null;

  const emit = (bytes: number[], timeStamp = performance.now()) => {
    if (!connected || keyboard) return;
    const ev = { data: new Uint8Array(bytes), timeStamp };
    for (const l of listeners) l(ev);
  };

  const input = {
    id: "mock-in",
    name: NAME,
    type: "input",
    get state() {
      return connected ? "connected" : "disconnected";
    },
    open: () => Promise.resolve(input),
    addEventListener: (_type: string, l: Listener) => listeners.add(l),
    removeEventListener: (_type: string, l: Listener) => listeners.delete(l),
  };
  const output = {
    id: "mock-out",
    name: NAME,
    type: "output",
    send(data: number[]) {
      if (!connected) throw new Error("the port is disconnected");
      sent.push([...data]);
      const [status = 0, a = 0, b = 0] = data;
      if (status === 0xb0 && a === 0) {
        keyboard = b > 0x3f;
        // Sent back, as the adapter does, in keyboard mode too.
        if (answers) setTimeout(() => {
          const ev = { data: new Uint8Array([0xb0, 0, b]), timeStamp: performance.now() };
          for (const l of listeners) l(ev);
        }, 2);
      } else if (status === 0xb0 && a === 1) ditMs = b * 2;
      else if (status === 0xc0) keyer = a;
    },
  };
  const midi = {
    inputs: new Map([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    onstatechange: null as ((ev: unknown) => void) | null,
  };
  access = midi;

  const nav = navigator as unknown as { requestMIDIAccess?: unknown };
  const real = nav.requestMIDIAccess;
  Object.defineProperty(navigator, "requestMIDIAccess", {
    configurable: true,
    value: () => Promise.resolve(midi),
  });

  const portChange = () => access?.onstatechange?.({ port: input });

  return {
    sent,
    get keyboard() {
      return keyboard;
    },
    get ditMs() {
      return ditMs;
    },
    get keyer() {
      return keyer;
    },
    key: (text) =>
      // As the adapter's keyer sends them: a dit on note 1, a dah on 2.
      keyText(text, ditMs, (down, at, dah) => {
        const note = dah ? DAH_NOTE : DIT_NOTE;
        emit(down ? [0x90, note, 0x7f] : [0x80, note, 0], at);
      }),
    press(down, timeStamp) {
      emit(down ? [0x90, KEY_NOTE, 0x7f] : [0x80, KEY_NOTE, 0], timeStamp);
    },
    paddle(which, down) {
      const note = which === "dit" ? DIT_NOTE : DAH_NOTE;
      emit(down ? [0x90, note, 0x7f] : [0x80, note, 0]);
    },
    unplug() {
      connected = false;
      portChange();
    },
    plug() {
      connected = true;
      keyboard = true;
      portChange();
    },
    remove() {
      Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: real });
    },
  };
}
