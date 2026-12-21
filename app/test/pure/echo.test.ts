/* The Echo page's rules: how a returned word is checked, what it scores, how
 * the speed moves, and where the words come from. */

import { describe, expect, it } from "vitest";
import { afterRight, afterWrong, check, pointsFor, settingsOf, totalsOf, DEFAULT_SETTINGS, type Round } from "@/echo/echo";
import { drawFrom, dxCall, listWords, randomEchoCall, wordsIn } from "@/echo/words";
import { seeded } from "@/audio/qsb";

const AT = { charWpm: 20, farnsworthWpm: 20 };

describe("checking what you sent back", () => {
  it("takes the word, and only the word", () => {
    expect(check("K7QX", "K7QX", "strict").verdict).toBe("right");
    expect(check("K7QX", "K7QA", "strict").verdict).toBe("wrong");
    expect(check("K7QX", "", "strict").verdict).toBe("nothing");
  });

  it("joins a word split by a long letter gap when lenient, not when strict", () => {
    expect(check("K7QX", "K7 QX", "lenient")).toEqual({ verdict: "right", returned: "K7QX" });
    expect(check("K7QX", "K7 QX", "strict")).toEqual({ verdict: "wrong", returned: "K7 QX" });
  });

  it("reads a ? at the end as a request for the word again", () => {
    expect(check("K7QX", "?", "strict").verdict).toBe("again");
    expect(check("K7QX", "K7 ?", "lenient").verdict).toBe("again");
    expect(check("K7QX", "K7Q?", "strict").verdict).toBe("again");
  });

  it("drops the word an error sign takes back", () => {
    expect(check("RIG", "RIF EEEEEEEE RIG", "strict").verdict).toBe("right");
  });
});

describe("points", () => {
  it("are 10 a letter at 20 wpm, more when faster", () => {
    expect(pointsFor("RIG", AT, 0, 1)).toBe(30);
    expect(pointsFor("RIG", { charWpm: 30, farnsworthWpm: 30 }, 0, 1)).toBe(45);
  });

  it("double after a streak of 10, and halve with each later try", () => {
    expect(pointsFor("RIG", AT, 10, 1)).toBe(60);
    expect(pointsFor("RIG", AT, 20, 1)).toBe(60);
    expect(pointsFor("RIG", AT, 0, 2)).toBe(15);
    expect(pointsFor("RIGS", AT, 0, 3)).toBe(10);
  });

  it("count a call's letters and digits, not its slash", () => {
    expect(pointsFor("K7QX/P", AT, 0, 1)).toBe(50);
  });
});

describe("speed up", () => {
  it("steps up after each streak of N, and back down after an X", () => {
    const start = { charWpm: 20, farnsworthWpm: 15 };
    expect(afterRight(start, 2, 3)).toEqual(start);
    const up = afterRight(start, 3, 3);
    expect(up).toEqual({ charWpm: 20, farnsworthWpm: 18 });
    expect(afterWrong(up, start, 3)).toEqual(start);
  });

  it("never goes under the speed you set, and does nothing when off", () => {
    const start = { charWpm: 20, farnsworthWpm: 15 };
    expect(afterWrong(start, start, 3)).toEqual(start);
    expect(afterRight(start, 3, 0)).toEqual(start);
    expect(afterWrong({ charWpm: 22, farnsworthWpm: 22 }, start, 0)).toEqual({ charWpm: 22, farnsworthWpm: 22 });
  });
});

describe("a run's totals", () => {
  const round = (word: string, tries: string[], outcome: Round["outcome"], points = 0): Round => ({ word, tries, outcome, points, speed: AT });

  it("count tries, misses and skips, and the longest streak", () => {
    const t = totalsOf([
      round("A", ["A"], "right", 10),
      round("B", ["B"], "right", 10),
      round("C", ["X", "C"], "right", 5),
      round("D", ["X"], "missed"),
      round("E", [], "skipped"),
      round("F", [], null),
    ]);
    expect(t.points).toBe(25);
    expect(t.right).toBe(3);
    expect(t.done).toBe(5);
    expect(t.bestStreak).toBe(2);
    expect(t.byTry).toEqual({ 1: 2, 2: 1, 3: 0, more: 0, missed: 1, skipped: 1 });
  });
});

describe("the words", () => {
  it("keeps to the letter range", () => {
    const words = wordsIn("common", { min: 4, max: 5 });
    expect(words.length).toBeGreaterThan(20);
    expect(words.every((w) => w.length >= 4 && w.length <= 5)).toBe(true);
  });

  it("makes DX calls with a digit, and US calls on US", () => {
    const rand = seeded(7);
    for (let i = 0; i < 50; i++) expect(dxCall(rand)).toMatch(/^[A-Z0-9]{1,3}\d[A-Z]{1,3}$/);
    for (let i = 0; i < 50; i++) expect(randomEchoCall(rand, "us", false)).toMatch(/^[AKNW][A-Z]?\d[A-Z]{2,3}$/);
  });

  it("adds /P or /M now and then with Portable on", () => {
    const rand = seeded(3);
    const calls = Array.from({ length: 200 }, () => randomEchoCall(rand, "any", true));
    expect(calls.some((c) => /\/[PM]$/.test(c))).toBe(true);
    expect(calls.some((c) => !c.includes("/"))).toBe(true);
  });

  it("reads a list split by spaces, new lines or commas", () => {
    expect(listWords("w1aw, N5ZO\nve3ki\tk7qx  rig")).toEqual(["W1AW", "N5ZO", "VE3KI", "K7QX", "RIG"]);
  });

  it("draws every word once before any again, or in order", () => {
    const words = ["A", "B", "C", "D"];
    const shuffled = drawFrom(words, true, seeded(1));
    expect([0, 1, 2, 3].map(() => shuffled.next()).sort()).toEqual(words);
    const listed = drawFrom(words, false, seeded(1));
    expect([0, 1, 2, 3, 4].map(() => listed.next())).toEqual(["A", "B", "C", "D", "A"]);
  });
});

describe("the settings as stored", () => {
  it("keep what is valid and default the rest", () => {
    expect(settingsOf(null)).toEqual(DEFAULT_SETTINGS);
    const s = settingsOf({ practice: "words", tries: 0, words: 7, view: "log", marks: "yes" });
    expect(s.practice).toBe("words");
    expect(s.tries).toBe(0);
    expect(s.words).toBe(DEFAULT_SETTINGS.words);
    expect(s.view).toBe("log");
    expect(s.marks).toBe(DEFAULT_SETTINGS.marks);
  });
});
