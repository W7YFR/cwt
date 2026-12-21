/* When the next station calls in a run: Consistent, Varied or Uncertain. */

import { describe, expect, it } from "vitest";
import { seeded } from "@/audio/qsb";
import { NOBODY_SHARE, WAIT_MAX_SEC, WAIT_MIN_SEC, whenNext, type NextCaller, type NextWait } from "@/qso/caller";

const WAIT: NextWait = { sec: 2.5, lowSec: 1, highSec: 4 };

/** `n` draws for `when`, from one seeded rand. */
function draws(when: NextCaller, wait = WAIT, n = 2000, seed = 7) {
  const rand = seeded(seed);
  return Array.from({ length: n }, () => whenNext(when, wait, rand));
}

describe("whenNext", () => {
  it("Consistent: a station always calls, after the wait set", () => {
    const all = draws("consistent");
    expect(all.every((d) => d.calls && d.sec === WAIT.sec)).toBe(true);
  });

  it("Varied: a station always calls, at a wait spread between the two ends", () => {
    const all = draws("varied");
    expect(all.every((d) => d.calls)).toBe(true);
    expect(all.every((d) => d.sec >= WAIT.lowSec && d.sec <= WAIT.highSec)).toBe(true);
    expect(Math.min(...all.map((d) => d.sec))).toBeLessThan(WAIT.lowSec + 0.1);
    expect(Math.max(...all.map((d) => d.sec))).toBeGreaterThan(WAIT.highSec - 0.1);
  });

  it("Varied: both ends the same is that wait every time", () => {
    const all = draws("varied", { sec: 1, lowSec: 3, highSec: 3 });
    expect(all.every((d) => d.sec === 3)).toBe(true);
  });

  it("Uncertain: now and then nobody calls, and the rest are as Varied", () => {
    const all = draws("uncertain");
    const nobody = all.filter((d) => !d.calls);
    expect(nobody.length / all.length).toBeGreaterThan(NOBODY_SHARE - 0.05);
    expect(nobody.length / all.length).toBeLessThan(NOBODY_SHARE + 0.05);
    // With nobody to call, the wait is the longest set.
    expect(nobody.every((d) => d.sec === WAIT.highSec)).toBe(true);
    const calls = all.filter((d) => d.calls);
    expect(calls.every((d) => d.sec >= WAIT.lowSec && d.sec <= WAIT.highSec)).toBe(true);
  });

  it("holds a wait out of range to the sliders' range", () => {
    expect(whenNext("consistent", { sec: 60, lowSec: 1, highSec: 2 }, Math.random).sec).toBe(WAIT_MAX_SEC);
    const low = draws("varied", { sec: 1, lowSec: -5, highSec: 0 }, 50);
    expect(low.every((d) => d.sec === WAIT_MIN_SEC)).toBe(true);
  });

  it("draws the same from the same seed", () => {
    expect(draws("uncertain", WAIT, 50, 3)).toEqual(draws("uncertain", WAIT, 50, 3));
  });
});
