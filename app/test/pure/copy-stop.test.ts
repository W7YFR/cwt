/* Where the Copy page stops so you can type: after each line or each word. */

import { describe, expect, it } from "vitest";
import type { Over, Recording } from "@/copy/decode";
import { emptyCopy, leadIn, wordSpans } from "@/copy/lines";
import { HOLD_PAD_SEC, heldSlot, heldWord, stopAt } from "@/copy/stop";

/** A word of one-letter characters, each 0.1 s long with 0.1 s between. */
function word(text: string, t0: number) {
  return { chars: [...text].map((char, k) => ({ char, t0: t0 + k * 0.2, t1: t0 + k * 0.2 + 0.1 })) };
}

/** A line of words, starting at `t0`, `gap` seconds between words. */
function line(sender: number, texts: readonly string[], t0: number, gap = 0.5): Over {
  const words = [];
  let t = t0;
  for (const text of texts) {
    const w = word(text, t);
    words.push(w);
    t = w.chars.at(-1)!.t1 + gap;
  }
  return { sender, words, text: texts.join(" "), t0, t1: words.at(-1)!.chars.at(-1)!.t1 };
}

/* Line 1: CQ at 0-0.3, DE at 0.8-1.1. Line 2, 2 s later: K at 3.1-3.2,
   NA at 3.7-4.0. */
const REC: Recording = {
  durationSec: 5,
  senders: [
    { toneHz: 600, call: null },
    { toneHz: 640, call: null },
  ],
  overs: [line(0, ["CQ", "DE"], 0), line(1, ["K", "NA"], 3.1)],
};
const open = REC.overs.map(emptyCopy);

describe("stopping after each word", () => {
  it("stops a little past the end of the word playing", () => {
    expect(stopAt(REC, 0, "word", open)).toBeCloseTo(0.3 + HOLD_PAD_SEC);
    expect(stopAt(REC, 0.15, "word", open)).toBeCloseTo(0.3 + HOLD_PAD_SEC);
  });

  it("goes on to the next word from a stop, and from the lead-in before it", () => {
    const stop = stopAt(REC, 0, "word", open)!;
    expect(stopAt(REC, stop, "word", open)).toBeCloseTo(1.1 + HOLD_PAD_SEC);
    expect(stopAt(REC, leadIn(wordSpans(REC), 0.8), "word", open)).toBeCloseTo(1.1 + HOLD_PAD_SEC);
  });

  it("stops after the last word of a line, before the next line", () => {
    expect(stopAt(REC, 1.0, "word", open)).toBeCloseTo(1.1 + HOLD_PAD_SEC);
  });

  it("never stops into the next word", () => {
    const tight: Recording = { ...REC, overs: [line(0, ["CQ", "DE"], 0, 0.15)] };
    const next = tight.overs[0]!.words[1]!.chars[0]!.t0;
    const stop = stopAt(tight, 0, "word", [emptyCopy(tight.overs[0]!)])!;
    expect(stop).toBeLessThan(next);
    expect(stop).toBeGreaterThan(0.3);
  });

  it("plays the last word to the end", () => {
    expect(stopAt(REC, 3.5, "word", open)).toBeNull();
  });

  it("passes over the words of a locked line", () => {
    const lines = open.map((l, i) => (i === 0 ? { ...l, locked: true } : l));
    expect(stopAt(REC, 0, "word", lines)).toBeCloseTo(3.2 + HOLD_PAD_SEC);
  });
});

describe("stopping after each line", () => {
  it("stops after the line, and goes on to the next from there", () => {
    const stop = stopAt(REC, 0, "line", open)!;
    expect(stop).toBeCloseTo(1.1 + HOLD_PAD_SEC);
    expect(stopAt(REC, stop, "line", open)).toBeNull();
  });

  it("does not stop with nothing chosen", () => {
    expect(stopAt(REC, 0, "nothing", open)).toBeNull();
  });
});

describe("the word it stopped after", () => {
  it("is the word whose stop the recording is at", () => {
    const stop = stopAt(REC, 0, "word", open)!;
    expect(heldWord(REC, stop, open)).toEqual({ line: 0, word: 0, t0: 0, next: 0.8 });
    const last = stopAt(REC, 0.9, "word", open)!;
    expect(heldWord(REC, last, open)).toMatchObject({ line: 0, word: 1, next: 3.1 });
  });

  it("is none anywhere else, or in a locked line", () => {
    expect(heldWord(REC, 0.6, open)).toBeNull();
    const stop = stopAt(REC, 0, "word", open)!;
    expect(heldWord(REC, stop, open.map((l) => ({ ...l, locked: true })))).toBeNull();
  });

  it("is typed in its first empty slot, or its first slot when all are filled", () => {
    const held = heldWord(REC, stopAt(REC, 0.9, "word", open)!, open)!;
    const copy = open[0]!;
    expect(heldSlot(REC, held, copy)).toBe(2);
    expect(heldSlot(REC, held, { ...copy, slots: ["C", "Q", "D", ""] })).toBe(3);
    expect(heldSlot(REC, held, { ...copy, slots: ["C", "Q", "D", "E"] })).toBe(2);
    expect(heldSlot(REC, held, { ...copy, kept: [true, true, true, false] })).toBe(3);
  });
});
