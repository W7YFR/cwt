/* The rules of a playlist: when a drill is at its goal, what comes next, and
 * the speed each drill is sent at. */

import { describe, expect, it } from "vitest";
import { BUILT_IN, drillText } from "@/playlist/builtin";
import {
  bestOf,
  canGoOn,
  canOpen,
  emptied,
  finished,
  goOn,
  goTo,
  hasRuns,
  isPlaylistRun,
  justMet,
  met,
  newRun,
  nextAt,
  ownSpeed,
  scoreOf,
  sendSkipped,
  speedChanged,
  speedOf,
  takeIds,
  unmet,
  withRuns,
  withoutTakes,
  type Playlist,
  type PlaylistRun,
  type RunScore,
} from "@/playlist/playlist";

const LIST: Playlist = {
  id: "t/one",
  name: "One",
  goal: { accurate: 95 },
  skip: true,
  drills: [{ text: "PARIS" }, { text: "TEST" }, { text: "CQ" }],
};
const YOURS = { charWpm: 25, farnsworthWpm: 15 };
const score = (accurate: number | null, consistent = 80): RunScore => ({ accurate, consistent });
/** Drill `i` with a run for each score. */
const sent = (run: PlaylistRun, i: number, ...scores: RunScore[]): PlaylistRun =>
  withRuns(run, i, { ids: scores.map((_, k) => `t${i}-${k}`), selected: scores.length - 1, scores, speed: YOURS });

describe("the goal", () => {
  it("is met by what the page shows, at the same rounding", () => {
    expect(scoreOf(0.9996, 0.945)).toEqual({ accurate: 100, consistent: 95 });
    expect(scoreOf(0.9994, 0.944)).toEqual({ accurate: 99.9, consistent: 94 });
    expect(scoreOf(null, 1).accurate).toBeNull();
  });

  it("is met by one run at it, and stays met after a miss", () => {
    const run = sent(newRun(LIST), 0, score(94.9));
    expect(met(run, 0)).toBe(false);
    const hit = sent(run, 0, score(94.9), score(95));
    expect([met(hit, 0), justMet(hit, 0)]).toEqual([true, true]);
    const after = sent(run, 0, score(95), score(60));
    expect([met(after, 0), justMet(after, 0)]).toEqual([true, false]);
  });

  it("wants both scores from one run when it sets both", () => {
    const list = { ...LIST, goal: { accurate: 95, consistent: 90 } };
    expect(met(sent(newRun(list), 0, score(100, 50), score(50, 100)), 0)).toBe(false);
    expect(met(sent(newRun(list), 0, score(95, 90)), 0)).toBe(true);
  });

  it("can want several runs", () => {
    const list = { ...LIST, goal: { accurate: 95, runs: 2 } };
    expect(met(sent(newRun(list), 0, score(100), score(10)), 0)).toBe(false);
    expect(met(sent(newRun(list), 0, score(100), score(10), score(95)), 0)).toBe(true);
  });

  it("is any run with no goal, and a drill's own goal wins", () => {
    const list = { ...LIST, drills: [{ text: "A", goal: null }, { text: "B", goal: { accurate: 50 } }] };
    expect(met(newRun(list), 0)).toBe(false);
    expect(met(sent(newRun(list), 0, score(1)), 0)).toBe(true);
    expect(met(sent(newRun(list), 1, score(50)), 1)).toBe(true);
  });

  it("reads the best score by what the goal is about", () => {
    const runs = [score(90, 70), score(80, 99)];
    expect(bestOf(sent(newRun(LIST), 0, ...runs), 0)).toBe(90);
    expect(bestOf(sent(newRun({ ...LIST, goal: { consistent: 90 } }), 0, ...runs), 0)).toBe(99);
    expect(bestOf(newRun(LIST), 0)).toBeNull();
  });
});

describe("going on", () => {
  it("skips a drill before its goal, when the playlist lets you", () => {
    const on = goOn(newRun(LIST));
    expect(on.at).toBe(1);
    expect(on.steps[0]!.skipped).toBe(true);
    expect(goOn(sent(newRun(LIST), 0, score(99))).steps[0]!.skipped).toBe(false);
  });

  it("waits for the goal when it does not", () => {
    const run = newRun({ ...LIST, skip: false });
    expect(canGoOn(run)).toBe(false);
    expect(goOn(run)).toBe(run);
    expect([canOpen(run, 0), canOpen(run, 1)]).toEqual([true, false]);
    expect(goTo(run, 1)).toBe(run);
    const on = goOn(sent(run, 0, score(95)));
    expect(on.at).toBe(1);
    // Back, and on again to where you had been.
    expect(goTo(goTo(on, 0), 1).at).toBe(1);
  });

  it("keeps every run when you go back", () => {
    const run = goOn(sent(newRun(LIST), 0, score(99), score(80)));
    const back = goTo(run, 0);
    expect(back.at).toBe(0);
    expect(back.steps[0]!.ids).toEqual(["t0-0", "t0-1"]);
    expect(takeIds(back)).toEqual(["t0-0", "t0-1"]);
  });

  it("finishes after the last drill, and goes back through only the skipped ones", () => {
    let run = goOn(newRun(LIST));
    run = goOn(sent(run, 1, score(100)));
    run = goOn(run);
    expect(finished(run)).toBe(true);
    expect(canGoOn(run)).toBe(false);
    expect(unmet(run)).toEqual([0, 2]);
    run = sendSkipped(run);
    expect(run.at).toBe(0);
    // Past drill 2, which is at its goal.
    expect(nextAt(run)).toBe(2);
    expect(goOn(run).at).toBe(2);
  });
});

describe("a drill's runs", () => {
  it("still count when the browser did not keep them", () => {
    const run = withoutTakes(sent(newRun(LIST), 0, score(96), score(70)), 0, ["t0-0"]);
    expect(run.steps[0]!.ids).toEqual(["t0-1"]);
    expect(run.steps[0]!.selected).toBe(0);
    expect([met(run, 0), bestOf(run, 0), hasRuns(run)]).toEqual([true, 96, true]);
    // Until the drill's runs are cleared.
    expect(hasRuns(emptied(run, 0))).toBe(false);
  });
});

describe("the speed", () => {
  const NEW = { charWpm: 30, farnsworthWpm: 20 };

  it("is yours until a drill has a run, then the one it was sent at", () => {
    const run = sent(newRun(LIST), 0, score(50));
    expect(speedOf(run, 0, NEW)).toEqual(YOURS);
    expect(speedOf(run, 1, NEW)).toEqual(NEW);
    expect(speedOf(emptied(run, 0), 0, NEW)).toEqual(NEW);
    expect(ownSpeed(run, 0)).toBe(false);
  });

  it("is the drill's, then the playlist's, when they set one", () => {
    const run = newRun({ ...LIST, charWpm: 18, farnsworthWpm: 12, drills: [{ text: "A" }, { text: "B", charWpm: 20 }] });
    expect(speedOf(run, 0, NEW)).toEqual({ charWpm: 18, farnsworthWpm: 12 });
    expect(speedOf(run, 1, NEW)).toEqual({ charWpm: 20, farnsworthWpm: 20 });
  });

  it("changed on a playlist's drill, holds from there on", () => {
    const run = speedChanged(newRun({ ...LIST, charWpm: 18, farnsworthWpm: 12 }), 0, NEW);
    expect(speedOf(run, 1, YOURS)).toEqual(NEW);
    // Yours is not the playlist's to keep.
    const plain = newRun(LIST);
    expect(speedChanged(plain, 0, NEW)).toBe(plain);
  });
});

describe("a playlist under way, out of storage", () => {
  it("comes back as it went", () => {
    const run = withoutTakes(goOn(sent(newRun(LIST), 0, score(99), score(null))), 0, ["t0-0"]);
    expect(isPlaylistRun(JSON.parse(JSON.stringify(run)))).toBe(true);
  });

  it("is refused when a part of it cannot be right", () => {
    const run = newRun(LIST);
    for (const bad of [
      null,
      {},
      { ...run, at: 4 },
      { ...run, at: 0.5 },
      { ...run, steps: run.steps.slice(1) },
      { ...run, list: { ...LIST, drills: [] } },
      { ...run, list: { ...LIST, drills: [{}, {}, {}] } },
      { ...run, steps: run.steps.map(() => ({ ids: ["a"], selected: 0, scores: [] })) },
    ]) {
      expect(isPlaylistRun(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("the built-in playlists", () => {
  it("name drills the app has", () => {
    expect(BUILT_IN.map((l) => l.drills.length)).toEqual([4, 3, 4, 7, 8]);
    expect(new Set(BUILT_IN.map((l) => l.id)).size).toBe(BUILT_IN.length);
    for (const list of BUILT_IN) for (const d of list.drills) expect(drillText(d), d.id).not.toBe("");
  });

  it("is empty for a drill the app does not have", () => {
    expect(drillText({ id: "no/such/1" })).toBe("");
    expect(drillText({ text: "CQ TEST" })).toBe("CQ TEST");
  });
});
