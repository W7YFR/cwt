/* The Echo page's rules: how a returned word is checked, what it scores, how
 * the speed moves, and where the words come from. */

import { describe, expect, it } from "vitest";
import { afterRight, afterWrong, check, listsOf, pointsFor, savedRunOf, settingsOf, totalsOf, DEFAULT_SETTINGS, type Round } from "@/echo/echo";
import { drawFrom, dxCall, listWords, progressionFrom, randomEchoCall, STEPS, stepWords, wordsIn } from "@/echo/words";
import { seeded } from "@/audio/qsb";
import { overEnded } from "@/timing/live";
import { targetTiming } from "@/timing/model";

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

  it("keeps a call to the length asked for, not counting /P or /M", () => {
    const rand = seeded(11);
    for (const kind of ["any", "us", "dx"] as const) {
      for (let i = 0; i < 50; i++) expect(randomEchoCall(rand, kind, false, { min: 4, max: 4 })).toHaveLength(4);
      for (let i = 0; i < 50; i++) expect(randomEchoCall(rand, kind, true, { min: 5, max: 6 }).replace(/\/[PM]$/, "").length).toBeGreaterThanOrEqual(5);
    }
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

  it("keep a letter or character range only inside its slider", () => {
    expect(settingsOf({ letters: "2-8", callLength: "3-4" })).toMatchObject({ letters: "2-8", callLength: "3-4" });
    expect(settingsOf({ letters: "1-9", callLength: "5-3" })).toMatchObject({ letters: DEFAULT_SETTINGS.letters, callLength: DEFAULT_SETTINGS.callLength });
    expect(settingsOf({ callLength: "any" }).callLength).toBe("3-6");
    expect(settingsOf({ practice: "progression", step: 4 })).toMatchObject({ practice: "progression", step: 4 });
    expect(settingsOf({ step: 0 }).step).toBe(1);
    expect(settingsOf({ step: STEPS.length + 1 }).step).toBe(1);
    expect(settingsOf({ step: 2.5 }).step).toBe(1);
    expect(settingsOf({ stepOnly: true }).stepOnly).toBe(true);
    expect(settingsOf({ stepOnly: "yes" }).stepOnly).toBe(false);
  });

  it("replay a missed word by default, and every word for the old right-word box", () => {
    expect(settingsOf({}).replay).toBe("wrong");
    expect(settingsOf({ replayRight: true }).replay).toBe("always");
    expect(settingsOf({ replayRight: true, replay: "never" }).replay).toBe("never");
    expect(settingsOf({ replay: "sometimes" }).replay).toBe("wrong");
  });
});

describe("a run kept over a reload", () => {
  const open = {
    key: "calls",
    words: null,
    elapsedMs: 1000,
    start: AT,
    speed: AT,
    streak: 2,
    toneHz: 600,
    fistSeed: 1,
    sendKey: "keyer",
  };
  const done = { word: "W1AW", tries: ["W1AW"], outcome: "right", points: 40, speed: AT };

  it("keeps the words done and the run to go on with", () => {
    expect(savedRunOf({ rounds: [done], open })).toEqual({ rounds: [done], open });
    expect(savedRunOf({ rounds: [done], open: null })).toEqual({ rounds: [done], open: null });
    const step = { ...open, key: "progression", step: 3, stepOnly: true };
    expect(savedRunOf({ rounds: [done], open: step })).toEqual({ rounds: [done], open: step });
  });

  it("drops a word under way or one that does not check, and an empty run", () => {
    const run = savedRunOf({ rounds: [done, { ...done, outcome: null }, { word: 7 }], open: { ...open, sendKey: "kazoo" } });
    expect(run).toEqual({ rounds: [done], open: null });
    expect(savedRunOf({ rounds: [], open: null })).toBeNull();
    expect(savedRunOf("junk")).toBeNull();
  });

  it("keeps a word under way only as the last word of a paused run", () => {
    const under = { ...done, outcome: null };
    expect(savedRunOf({ rounds: [done, under], open })).toEqual({ rounds: [done, under], open });
    expect(savedRunOf({ rounds: [under, done], open })).toEqual({ rounds: [done], open });
  });

  it("goes on through a list in order from where it was", () => {
    const listed = drawFrom(["A", "B", "C"], false, seeded(1), 2);
    expect([listed.next(), listed.next()]).toEqual(["C", "A"]);
  });
});

describe("how soon a turn ends", () => {
  // At 25 wpm a dit is 48 ms: a right word ends after about 1.2 s of quiet,
  // a wrong one sent in full after about 2.2 s, anything else after 3 s.
  const timing = targetTiming(25, 25);
  const lenient = { word: "HAM", joined: true };
  const strict = { word: "HAM", joined: false };

  it("ends soon once the word is all there", () => {
    expect(overEnded("HAM", 1.1, timing, undefined, lenient)).toBe(false);
    expect(overEnded("HAM", 1.3, timing, undefined, lenient)).toBe(true);
    expect(overEnded("HA M", 1.3, timing, undefined, lenient)).toBe(true);
    expect(overEnded("HA M", 1.3, timing, undefined, strict)).toBe(false);
  });

  it("waits longer for a wrong word sent in full, or a ?, so the error sign can follow", () => {
    expect(overEnded("HUM", 1.3, timing, undefined, lenient)).toBe(false);
    expect(overEnded("HUM", 2.3, timing, undefined, lenient)).toBe(true);
    expect(overEnded("H?", 2.3, timing, undefined, lenient)).toBe(true);
  });

  it("waits the whole over's time while the word could still come right", () => {
    expect(overEnded("HA", 2.3, timing, undefined, lenient)).toBe(false);
    expect(overEnded("HA", 3.1, timing, undefined, lenient)).toBe(true);
  });
});

/** `b` is `a` with one letter changed, or one letter added. Never one taken
 *  away. */
function oneOn(a: string, b: string): boolean {
  if (a.length === b.length) return [...a].filter((c, i) => c !== b[i]).length === 1;
  if (b.length !== a.length + 1) return false;
  return [...b].some((_, i) => b.slice(0, i) + b.slice(i + 1) === a);
}

describe("lists as stored", () => {
  const list = { id: "a", name: "Calls", words: ["W1AW"], at: 0, file: false };

  it("gives a list from before its own order the order the page used then", () => {
    expect(listsOf([list], false)[0]!.shuffled).toBe(false);
    expect(listsOf([list], true)[0]!.shuffled).toBe(true);
  });

  it("keeps a list's own order, and drops a list that does not check", () => {
    expect(listsOf([{ ...list, shuffled: false }, { id: 7 }], true)).toEqual([{ ...list, shuffled: false }]);
    expect(listsOf("junk", true)).toEqual([]);
  });
});

describe("progression", () => {
  it("changes or adds one letter at a time within each ladder, and never takes one away", () => {
    for (const step of STEPS) {
      for (const ladder of step.ladders) {
        const words = ladder.split(" ");
        for (let i = 1; i < words.length; i++) expect(oneOn(words[i - 1]!, words[i]!), `${words[i - 1]} → ${words[i]}`).toBe(true);
      }
    }
  });

  it("uses only the letters each step has learned, and each step's new letters", () => {
    let known = "";
    for (const step of STEPS) {
      known += step.adds;
      const words = stepWords(step);
      for (const w of words) expect([...w].every((c) => known.includes(c)), w).toBe(true);
      for (const c of step.adds) expect(words.some((w) => w.includes(c)), c).toBe(true);
    }
  });

  it("sends no word twice", () => {
    const all = STEPS.flatMap(stepWords);
    expect(all.filter((w, i) => all.indexOf(w) !== i)).toEqual([]);
  });

  it("starts at the step chosen and wraps to step 1", () => {
    const all = STEPS.flatMap(stepWords);
    expect(progressionFrom(1)).toEqual(all);
    const third = progressionFrom(3);
    expect(third[0]).toBe(stepWords(STEPS[2]!)[0]);
    expect(third).toHaveLength(all.length);
    expect(third.slice(-stepWords(STEPS[1]!).length)).toEqual(stepWords(STEPS[1]!));
    expect(progressionFrom(3, true)).toEqual(stepWords(STEPS[2]!));
  });
});
