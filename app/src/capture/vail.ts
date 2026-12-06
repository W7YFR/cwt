/* The Vail adapter's MIDI messages.
 *
 * The adapter is a USB MIDI device on channel 1. The app sends it control
 * changes and a program change, and it sends back a note for each keyed
 * element. The protocol is the adapter's own MIDI_INTEGRATION_SPEC.md, in the
 * vail-adapter repository. Pure: adapter.ts owns the Web MIDI ports.
 */

import { speedValue } from "@/timing/model";

export { keyedWpm, speedValue, valueWpm } from "@/timing/model";

/** One MIDI message, as raw bytes. */
export type MidiBytes = readonly number[];

/** The notes the adapter sends for the key. A straight key sends note 0.
 *  A keyer sends note 1 for each element it keys from the dit paddle and
 *  note 2 for each from the dah paddle, already timed, one at a time.
 *  Passthrough sends notes 1 and 2 for the paddles as they are held, not
 *  timed, so two can be down at once. (The adapter's MIDI spec says a keyer
 *  sends note 0. Its firmware sends 1 and 2.) */
export const KEY_NOTE = 0;
export const DIT_NOTE = 1;
export const DAH_NOTE = 2;

/** CC0: the adapter sends MIDI notes, not keyboard keys. The adapter sends
 *  this message back, which is how the app knows it is a Vail adapter. */
export const MIDI_MODE: MidiBytes = [0xb0, 0x00, 0x00];
/** CC0: the adapter sends keyboard keys again, as it does from power-up. */
export const KEYBOARD_MODE: MidiBytes = [0xb0, 0x00, 0x7f];

/** The keyers the adapter runs, by program number. Passthrough (0) is left
 *  out: it sends the paddles without timing. */
export const KEYERS = [
  { program: 1, label: "Straight key" },
  { program: 2, label: "Bug" },
  { program: 3, label: "Electric bug" },
  { program: 4, label: "Single dot" },
  { program: 5, label: "Ultimatic" },
  { program: 6, label: "Plain iambic" },
  { program: 7, label: "Iambic A" },
  { program: 8, label: "Iambic B" },
  { program: 9, label: "Keyahead" },
] as const;

export type KeyerProgram = (typeof KEYERS)[number]["program"];

/** The keyers where you time every element yourself. With the others, the
 *  adapter times the dits, and with most the dahs and the gaps inside a
 *  character too. */
export const HAND_KEYERS: readonly KeyerProgram[] = [1];

/** Paddle swap, by the CC3 value the adapter reads for it. */
export const SWAPS = [
  { value: 0, label: "Off" },
  { value: 0x20, label: "Touch pads only" },
  { value: 0x40, label: "Paddle and touch pads" },
] as const;

export type SwapValue = (typeof SWAPS)[number]["value"];

/** The sidetone pitches offered, as MIDI notes: G4 (392 Hz) to A5 (880 Hz). */
export const PITCH_NOTES: readonly number[] = Array.from({ length: 15 }, (_, i) => 67 + i);

/** The adapter's own sidetone note from the factory: A4, 440 Hz. */
export const DEFAULT_PITCH_NOTE = 69;

/** The pitch of a MIDI note, Hz, in equal temperament, as the adapter
 *  tunes it. */
export function noteHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

export function speedMessage(wpm: number): MidiBytes {
  return [0xb0, 0x01, speedValue(wpm)];
}

export function pitchMessage(note: number): MidiBytes {
  return [0xb0, 0x02, Math.min(127, Math.max(0, Math.round(note)))];
}

export function swapMessage(swap: SwapValue): MidiBytes {
  return [0xb0, 0x03, swap];
}

export function buzzerMessage(on: boolean): MidiBytes {
  return [0xb0, 0x05, on ? 0x7f : 0x00];
}

export function keyerMessage(program: KeyerProgram): MidiBytes {
  return [0xc0, program];
}

/** What one message from the adapter says. */
export type AdapterEvent =
  /** One of the key notes, by number. */
  | { readonly kind: "key"; readonly note: number; readonly down: boolean }
  /** The adapter's answer to CC0. */
  | { readonly kind: "mode"; readonly keyboard: boolean }
  | { readonly kind: "other" };

/** Read one message from the adapter. A note on at velocity 0 is a note off,
 *  as in any MIDI stream. */
export function readMessage(data: ArrayLike<number>): AdapterEvent {
  const status = data[0] ?? 0;
  const a = data[1] ?? 0;
  const b = data[2] ?? 0;
  const type = status & 0xf0;
  if (type === 0x90 || type === 0x80) {
    const down = type === 0x90 && b > 0;
    if (a === KEY_NOTE || a === DIT_NOTE || a === DAH_NOTE) return { kind: "key", note: a, down };
    return { kind: "other" };
  }
  if (type === 0xb0 && a === 0) return { kind: "mode", keyboard: b > 0x3f };
  return { kind: "other" };
}
