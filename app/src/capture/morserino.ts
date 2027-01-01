/* The Morserino-32 Pocket's MIDI messages.
 *
 * In CW Keyer mode, with its USB Keying setting on MIDI Keyer, the Pocket is
 * a USB MIDI device on channel 1. It sends notes 0 and 30 together for each
 * element its own keyer forms, already timed. It discards every message sent
 * to it, so nothing can be set from here and it never answers: it is known by
 * its port's name. The protocol is MorseUsbIO.cpp, in the Morserino-32
 * repository. Pure: adapter.ts owns the Web MIDI ports.
 */

/** The notes that follow the key. On MIDI Keyer both go on and off as one.
 *  On MIDI Paddles in Straight Key mode only note 30 is sent. */
export const MORSERINO_KEY_NOTES: readonly number[] = [0, 30];
/** The notes MIDI Paddles sends for the paddles as they are held, not
 *  timed: dit, then dah. */
export const MORSERINO_PADDLE_NOTES: readonly number[] = [20, 21];

/** What one message from the Morserino says. */
export type MorserinoEvent =
  | { readonly kind: "key"; readonly note: number; readonly down: boolean }
  /** A paddle, not timed: USB Keying is on MIDI Paddles. */
  | { readonly kind: "paddle" }
  | { readonly kind: "other" };

export function readMorserino(data: ArrayLike<number>): MorserinoEvent {
  const type = (data[0] ?? 0) & 0xf0;
  const note = data[1] ?? 0;
  if (type !== 0x90 && type !== 0x80) return { kind: "other" };
  if (MORSERINO_KEY_NOTES.includes(note)) return { kind: "key", note, down: type === 0x90 && (data[2] ?? 0) > 0 };
  return { kind: MORSERINO_PADDLE_NOTES.includes(note) ? "paddle" : "other" };
}

/** Whether a MIDI port is a Morserino, by its name. */
export function isMorserinoPort(name: string | null | undefined): boolean {
  return /morserino/i.test(name ?? "");
}
