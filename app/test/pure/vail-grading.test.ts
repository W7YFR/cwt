/* Grading a take keyed on the Vail adapter.
 *
 * The adapter sets its dit in 2 ms steps, so at some speeds it keys a little
 * off the speed asked for. Its take is graded at the speed it keyed. It is
 * also a take recorded here, so Times applies to it, as to a microphone take.
 */

import { describe, expect, it } from "vitest";
import { blankTake } from "@/io/take";
import { defaultSettings, reviewTake, targetFor } from "@/timing";
import { ADAPTER_SOURCE, MIC_SOURCE, MORSERINO_SOURCE, isLiveSource, type Take } from "@/types";

const take = (source: string): Take => ({
  ...blankTake({ expected: "CQ", charWpm: 35, farnsworthWpm: 35 }),
  source,
});
const at = (t: Take, charWpm: number, farnsworthWpm: number) => ({
  ...defaultSettings(t),
  charWpm,
  farnsworthWpm,
});

describe("the speed an adapter take is graded at", () => {
  it("is the speed the adapter keys", () => {
    const t = take(ADAPTER_SOURCE);
    expect(targetFor(t, at(t, 35, 35)).charWpm).toBeCloseTo(600 / 17, 6);
  });

  it("keeps no Farnsworth spacing when none was asked for", () => {
    const t = take(ADAPTER_SOURCE);
    const ref = targetFor(t, at(t, 35, 35));
    expect(ref.farnsworthWpm).toBe(ref.charWpm);
  });

  it("keeps the Farnsworth speed asked for", () => {
    const t = take(ADAPTER_SOURCE);
    expect(targetFor(t, at(t, 35, 20)).farnsworthWpm).toBe(20);
  });

  it("is the speed asked for, for a microphone take", () => {
    const t = take(MIC_SOURCE);
    expect(targetFor(t, at(t, 35, 35)).charWpm).toBe(35);
  });

  it("is the speed asked for, for a Morserino take", () => {
    const t = take(MORSERINO_SOURCE);
    expect(targetFor(t, at(t, 35, 35)).charWpm).toBe(35);
  });

  it("reaches the review", () => {
    const t = take(ADAPTER_SOURCE);
    expect(reviewTake(t, at(t, 45, 45)).ref.charWpm).toBeCloseTo(600 / 13, 6);
  });
});

describe("an adapter take is recorded here", () => {
  it("counts as live, as a microphone take does, and a file does not", () => {
    expect(isLiveSource(ADAPTER_SOURCE)).toBe(true);
    expect(isLiveSource(MORSERINO_SOURCE)).toBe(true);
    expect(isLiveSource(MIC_SOURCE)).toBe(true);
    expect(isLiveSource("take.wav")).toBe(false);
  });

  it("is sent as many times as Times says", () => {
    const t = take(ADAPTER_SOURCE);
    const review = reviewTake(t, { ...at(t, 25, 25), expected: "CQ", times: 3 });
    expect(review.ideal.text.replace(/[^Q]/g, "").length).toBe(3);
  });
});
