/* The Vail adapter's MIDI messages.
 *
 * The adapter is a USB MIDI device on channel 1. The app sends it control
 * changes and a program change, and it sends back a note for each keyed
 * element. The protocol is the adapter's own MIDI_INTEGRATION_SPEC.md, in the
 * vail-adapter repository. Pure: adapter.ts owns the Web MIDI ports.
 */

/** One MIDI message, as raw bytes. */
export type MidiBytes = readonly number[];

/** The note the adapter's keyers and a straight key send for each keyed
 *  element. */
export const KEY_NOTE = 0;
/** The notes the adapter sends in passthrough, for the dit and dah paddles,
 *  not timed. */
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

/** The CC1 value for a character speed: the dit length in 2 ms steps. */
export function speedValue(wpm: number): number {
  const v = Math.round(600 / wpm);
  return Math.min(127, Math.max(1, Number.isFinite(v) ? v : 50));
}

/** The character speed the adapter keys for a CC1 value. */
export function valueWpm(value: number): number {
  return 600 / value;
}

/** The character speed the adapter keys when the app's speed is `wpm`. The
 *  adapter sets the dit in 2 ms steps, so above about 25 WPM this can differ
 *  from `wpm` by a WPM or more. */
export function keyedWpm(wpm: number): number {
  return valueWpm(speedValue(wpm));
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
  | { readonly kind: "key"; readonly down: boolean }
  /** A paddle in passthrough: the adapter is not timing the keying. */
  | { readonly kind: "paddle"; readonly down: boolean }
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
    if (a === KEY_NOTE) return { kind: "key", down };
    if (a === DIT_NOTE || a === DAH_NOTE) return { kind: "paddle", down };
    return { kind: "other" };
  }
  if (type === 0xb0 && a === 0) return { kind: "mode", keyboard: b > 0x3f };
  return { kind: "other" };
}
