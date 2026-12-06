/* The Vail adapter: its MIDI messages, and the tone the app renders from its
 * key messages. The tone has to read back as the exact keying it came from.
 */

import { describe, expect, it } from "vitest";
import { keyingPlan } from "@/audio/synth";
import { KeyedTape } from "@/capture/keyed";
import { keyedWpm, readMessage, speedMessage, speedValue } from "@/capture/vail";
import { segmentsFrom } from "@/dsp";
import { decodeSegments, targetTiming } from "@/timing";

describe("the adapter's messages", () => {
  it("sets the dit in 2 ms steps", () => {
    expect(speedValue(20)).toBe(30);
    expect(speedMessage(12)).toEqual([0xb0, 0x01, 50]);
    expect(keyedWpm(20)).toBe(20);
    expect(keyedWpm(25)).toBe(25);
    expect(keyedWpm(35)).toBeCloseTo(35.29, 2);
    expect(keyedWpm(45)).toBeCloseTo(46.15, 2);
  });

  it("keeps the dit inside what CC1 can say", () => {
    expect(speedValue(1)).toBe(127);
    expect(speedValue(1000)).toBe(1);
  });

  it("reads the key on any of its notes, and the mode", () => {
    expect(readMessage([0x90, 0, 0x7f])).toEqual({ kind: "key", note: 0, down: true });
    expect(readMessage([0x80, 0, 0])).toEqual({ kind: "key", note: 0, down: false });
    expect(readMessage([0x90, 0, 0])).toEqual({ kind: "key", note: 0, down: false });
    // A keyer's dit and dah, as the firmware sends them.
    expect(readMessage([0x90, 1, 0x7f])).toEqual({ kind: "key", note: 1, down: true });
    expect(readMessage([0x80, 2, 0])).toEqual({ kind: "key", note: 2, down: false });
    expect(readMessage([0x90, 60, 0x7f]).kind).toBe("other");
    expect(readMessage([0xb0, 0, 0])).toEqual({ kind: "mode", keyboard: false });
    expect(readMessage([0xb0, 0, 0x7f])).toEqual({ kind: "mode", keyboard: true });
    expect(readMessage([0xb0, 1, 50]).kind).toBe("other");
  });
});

describe("the tone rendered from key messages", () => {
  const WPM = 25;
  const timing = targetTiming(WPM, WPM);
  const TEXT = "CQ DE W7YFR";
  const LEAD = 0.5;

  /** The keying of TEXT, as key messages, and the marks it should read as. */
  function keyed(tape: KeyedTape): number[] {
    const marks: number[] = [];
    let at = LEAD;
    for (const [on, sec] of keyingPlan(TEXT, timing)) {
      if (on) {
        tape.key(true, at);
        tape.key(false, at + sec);
        marks.push(sec);
      }
      at += sec;
    }
    return marks;
  }

  function render(chunks: number[]): { samples: Float32Array; marks: number[] } {
    const tape = new KeyedTape(8000, 600);
    const marks = keyed(tape);
    const end = marks.length ? LEAD + keyingPlan(TEXT, timing).reduce((a, [, d]) => a + d, 0) + 0.5 : 1;
    const parts: Float32Array[] = [];
    let t = 0;
    let i = 0;
    while (t < end) {
      t = Math.min(end, t + chunks[i++ % chunks.length]!);
      parts.push(tape.render(t));
    }
    const n = parts.reduce((a, p) => a + p.length, 0);
    const samples = new Float32Array(n);
    let k = 0;
    for (const p of parts) {
      samples.set(p, k);
      k += p.length;
    }
    return { samples, marks };
  }

  it("renders the same in any size of piece", () => {
    const whole = render([100]).samples;
    const pieces = render([0.025, 0.013, 0.2]).samples;
    expect(pieces.length).toBe(whole.length);
    expect(pieces).toEqual(whole);
  });

  it("reads back as the text and the marks it was keyed with", () => {
    const { samples, marks } = render([0.025]);
    const { segments } = segmentsFrom(samples, 8000);
    expect(decodeSegments(segments, { targetWpm: WPM }).text).toBe(TEXT);
    const read = segments.filter(([s]) => s === 1).map(([, d]) => d);
    expect(read.length).toBe(marks.length);
    for (let i = 0; i < marks.length; i++) expect(Math.abs(read[i]! - marks[i]!)).toBeLessThan(0.0015);
  });

  it("places a message that comes after its time at the next sample", () => {
    const tape = new KeyedTape(8000, 600);
    tape.render(0.1);
    tape.key(true, 0.05);
    const out = tape.render(0.11);
    expect(out[out.length - 1]).not.toBe(0);
  });
});
