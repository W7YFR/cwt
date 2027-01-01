/* A stand-in Morserino-32 Pocket, for trying its path with none plugged in:
 * `__cwt.mockMorserino()` in the console, and the tests.
 *
 * It takes the place of `navigator.requestMIDIAccess`. Its one port is there
 * only while it is in CW Keyer mode, and it answers nothing (see
 * morserino.ts).
 */

import { keyText } from "./mockVail";
import { MORSERINO_KEY_NOTES, MORSERINO_PADDLE_NOTES } from "./morserino";

type Listener = (ev: { data: Uint8Array; timeStamp: number }) => void;

export interface MockMorserino {
  /** Every message the app sent. The app should send none. */
  readonly sent: number[][];
  /** Key `text` at `wpm`, the speed set on the Morserino. Resolves when it
   *  is sent. */
  key(text: string, wpm?: number): Promise<void>;
  /** The key down or up now, stamped `timeStamp` (default: now). */
  press(down: boolean, timeStamp?: number): void;
  /** A paddle down or up now, as MIDI Paddles sends it. */
  paddle(which: "dit" | "dah", down: boolean): void;
  /** Leave CW Keyer mode, which takes the MIDI port away, or start it. */
  leaveKeyer(): void;
  startKeyer(): void;
  /** Put the real `requestMIDIAccess` back. */
  remove(): void;
}

const NAME = "Morserino-32 Pocket (USB kbd+MIDI)";

export function installMockMorserino(options: { inKeyer?: boolean } = {}): MockMorserino {
  let inKeyer = options.inKeyer ?? true;
  const listeners = new Set<Listener>();
  const sent: number[][] = [];

  const emit = (bytes: number[], timeStamp = performance.now()) => {
    if (!inKeyer) return;
    for (const l of listeners) l({ data: new Uint8Array(bytes), timeStamp });
  };
  const press = (down: boolean, timeStamp?: number) => {
    // Note 30, then note 0, as the firmware sends them.
    for (const note of [...MORSERINO_KEY_NOTES].reverse()) emit(down ? [0x90, note, 0x7f] : [0x80, note, 0], timeStamp);
  };

  const input = {
    id: "mock-morserino-in",
    name: NAME,
    type: "input",
    get state() {
      return inKeyer ? "connected" : "disconnected";
    },
    open: () => Promise.resolve(input),
    addEventListener: (_type: string, l: Listener) => listeners.add(l),
    removeEventListener: (_type: string, l: Listener) => listeners.delete(l),
  };
  const output = { id: "mock-morserino-out", name: NAME, type: "output", send: (data: number[]) => void sent.push([...data]) };
  const midi = {
    get inputs() {
      return new Map(inKeyer ? [[input.id, input]] : []);
    },
    get outputs() {
      return new Map(inKeyer ? [[output.id, output]] : []);
    },
    onstatechange: null as ((ev: unknown) => void) | null,
  };

  const real = (navigator as unknown as { requestMIDIAccess?: unknown }).requestMIDIAccess;
  Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: () => Promise.resolve(midi) });

  const turn = (on: boolean) => {
    inKeyer = on;
    midi.onstatechange?.({ port: input });
  };

  return {
    sent,
    key: (text, wpm = 25) => keyText(text, 1200 / wpm, (down, at) => press(down, at)),
    press,
    paddle(which, down) {
      const note = MORSERINO_PADDLE_NOTES[which === "dit" ? 0 : 1]!;
      emit(down ? [0x90, note, 0x7f] : [0x80, note, 0]);
    },
    leaveKeyer: () => turn(false),
    startKeyer: () => turn(true),
    remove() {
      Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: real });
    },
  };
}
