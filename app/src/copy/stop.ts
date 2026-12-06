/* Where the Copy page stops so you can type what you heard: after each line,
 * after each word, or nowhere. A stop is a point in the recording just past
 * the end of a line or a word, and never into the next one. */

import { charsOf, type LineCopy } from "./lines";
import type { Recording } from "./decode";

/** Where the QSO stops: nowhere, after each line, or after each word. */
export type StopAfter = "nothing" | "line" | "word";

/** How far past the end of its line or word the QSO stops, so the last
 *  character is heard whole. */
export const HOLD_PAD_SEC = 0.2;

/** A stop ends this far before the next line or word, so none of it is
 *  heard. */
const BEFORE_NEXT_SEC = 0.02;

/** How close to a word's stop the recording must be to be stopped there. */
const AT_STOP_SEC = 0.03;

/** A word, where it is: its line, its place in the line, and its span. */
interface Spot {
  readonly line: number;
  readonly word: number;
  readonly t0: number;
  readonly t1: number;
}

/** Every word in order, with where it is. */
function spotsOf(rec: Recording): Spot[] {
  return rec.overs.flatMap((o, line) =>
    o.words.map((w, word): Spot => ({ line, word, t0: w.chars[0]!.t0, t1: w.chars.at(-1)!.t1 })),
  );
}

/** Where the stop after a span is: a little past its end, but not into the
 *  next span or past the end of the recording. */
function stopOf(t1: number, next: number, duration: number): number {
  return Math.min(t1 + HOLD_PAD_SEC, next - BEFORE_NEXT_SEC, duration);
}

/** Where playing from `at` stops: after the next line or word that is not
 *  locked. Null when it plays to the end, as after the last line or word. */
export function stopAt(
  rec: Recording,
  at: number,
  stop: StopAfter,
  lines: readonly Pick<LineCopy, "locked">[],
): number | null {
  if (stop === "line") {
    // Starting from a stop, that line is behind it, and it goes on to the next.
    const i = rec.overs.findIndex((o, k) => o.t1 + HOLD_PAD_SEC > at + 0.01 && !lines[k]?.locked);
    const next = i >= 0 ? rec.overs[i + 1] : undefined;
    return next ? stopOf(rec.overs[i]!.t1, next.t0, rec.durationSec) : null;
  }
  if (stop === "word") {
    // The word playing at `at`, or the next to start. Starting from a stop,
    // that word has ended, and it goes on to the next.
    const spots = spotsOf(rec);
    const i = spots.findIndex((w) => w.t1 > at + 0.01 && !lines[w.line]?.locked);
    const next = i >= 0 ? spots[i + 1] : undefined;
    return next ? stopOf(spots[i]!.t1, next.t0, rec.durationSec) : null;
  }
  return null;
}

/** The word the QSO stopped after. */
export interface HeldWord {
  /** Its line, and its place in the line. */
  readonly line: number;
  readonly word: number;
  /** Where it starts. */
  readonly t0: number;
  /** Where the next word starts, which plays next. */
  readonly next: number;
}

/** The word the QSO is stopped after, when `pos` is at its stop and its line
 *  is not locked. Null anywhere else. */
export function heldWord(rec: Recording, pos: number, lines: readonly Pick<LineCopy, "locked">[]): HeldWord | null {
  const spots = spotsOf(rec);
  for (let i = 0; i + 1 < spots.length; i++) {
    const w = spots[i]!;
    const next = spots[i + 1]!;
    if (lines[w.line]?.locked) continue;
    if (Math.abs(pos - stopOf(w.t1, next.t0, rec.durationSec)) < AT_STOP_SEC) {
      return { line: w.line, word: w.word, t0: w.t0, next: next.t0 };
    }
  }
  return null;
}

/** The slot to type a held word in: its first empty slot that is not kept
 *  from the last attempt, or its first slot when every one is filled. */
export function heldSlot(rec: Recording, held: HeldWord, copy: LineCopy): number {
  const over = rec.overs[held.line]!;
  let start = 0;
  for (let k = 0; k < held.word; k++) start += over.words[k]!.chars.length;
  const size = over.words[held.word]!.chars.length;
  for (let s = start; s < start + size; s++) if (!copy.kept?.[s] && !copy.slots[s]) return s;
  return start;
}

/** Where the character of slot `slot` of line `line` starts. */
export function slotTime(rec: Recording, line: number, slot: number): number | null {
  const over = rec.overs[line];
  return (over && charsOf(over)[slot]?.t0) ?? null;
}
