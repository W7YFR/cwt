/* A playlist: drills for the Send page, one after the other.
 *
 * One drill is one session: one message, many runs, one chart. Going on opens
 * a session at the next drill, and going back opens the earlier one with every
 * run in it. This module holds the rules: when a drill is at its goal, which
 * drill comes next, and the speed each one is sent at. The runs themselves are
 * takes in the browser's storage. A playlist under way keeps their ids and a
 * copy of their scores.
 *
 * Pure: nothing here reads or writes storage. See docs/playlists.md.
 */

/** What a run has to reach, in percent as the page shows the two scores. With
 *  both, one run has to reach both. */
export interface Goal {
  accurate?: number;
  consistent?: number;
  /** How many runs have to reach it. They need not be in a row. Absent: 1. */
  runs?: number;
}

/** One drill: a catalog drill by its id, or any other by its text. What it
 *  does not set comes from the playlist. */
export interface PlaylistDrill {
  id?: string;
  text?: string;
  times?: number;
  /** Null: this drill has no goal. Absent: the playlist's. */
  goal?: Goal | null;
  charWpm?: number;
  farnsworthWpm?: number;
}

export interface Playlist {
  id: string;
  name: string;
  /** A line under the name, as "Day 2". */
  subtitle?: string;
  /** Null: no goal. You go on after any run. */
  goal: Goal | null;
  /** You can go on before the goal. */
  skip: boolean;
  /** Its own speed. Absent: yours. */
  charWpm?: number;
  farnsworthWpm?: number;
  drills: readonly PlaylistDrill[];
}

export interface Speed {
  readonly charWpm: number;
  readonly farnsworthWpm: number;
}

/** A run's two scores, in percent as the page shows them. */
export interface RunScore {
  accurate: number | null;
  consistent: number;
}

/** One drill of a playlist under way. */
export interface Step {
  /** Its runs, oldest first, as the ids of their takes. */
  ids: readonly string[];
  /** The run being read. */
  selected: number;
  /** A score for each run, so the strip does not wait for recordings. */
  scores: readonly RunScore[];
  /** The scores of runs the browser did not keep. They still count. */
  gone?: readonly RunScore[];
  /** You went on before the goal. */
  skipped?: boolean;
  /** The speed it was sent at, once it is set. */
  charWpm?: number;
  farnsworthWpm?: number;
}

/** A playlist under way. Left, it is kept so you can go on with it. */
export interface PlaylistRun {
  list: Playlist;
  /** It is on the page. False: you left it. */
  open: boolean;
  /** The drill you are on. The number of drills once you finish. */
  at: number;
  steps: readonly Step[];
  /** Sending the skipped drills: go on past the ones at their goal. */
  again?: boolean;
  /** The speed you changed the playlist to, for this time through. */
  charWpm?: number;
  farnsworthWpm?: number;
}

const EMPTY: Step = { ids: [], selected: 0, scores: [] };

export function newRun(list: Playlist): PlaylistRun {
  return { list, open: true, at: 0, steps: list.drills.map(() => EMPTY) };
}

/* ---- the goal ------------------------------------------------------------ */

/** Two scores as the page rounds them, so a goal is met by what you read. */
export function scoreOf(accuracy: number | null, withinTolFrac: number): RunScore {
  return {
    accurate: accuracy === null ? null : Math.round(accuracy * 1000) / 10,
    consistent: Math.round(withinTolFrac * 100),
  };
}

export function goalOf(run: PlaylistRun, i: number): Goal | null {
  const own = run.list.drills[i]?.goal;
  return own === undefined ? run.list.goal : own;
}

/** One run reaches the goal. */
export function passes(score: RunScore, goal: Goal | null): boolean {
  if (!goal) return true;
  if (goal.accurate !== undefined && (score.accurate ?? 0) < goal.accurate) return false;
  return goal.consistent === undefined || score.consistent >= goal.consistent;
}

/** Every run's scores, those the browser did not keep included. */
export function scoresOf(step: Step): readonly RunScore[] {
  return step.gone?.length ? [...step.gone, ...step.scores] : step.scores;
}

/** The drill is at its goal. With no goal, one run is enough. */
export function met(run: PlaylistRun, i: number): boolean {
  const step = run.steps[i];
  if (!step) return false;
  const goal = goalOf(run, i);
  return scoresOf(step).filter((s) => passes(s, goal)).length >= Math.max(1, goal?.runs ?? 1);
}

/** The latest run of the drill reached the goal, and the drill is at it. A
 *  miss after the goal is not this: the playlist then waits. */
export function justMet(run: PlaylistRun, i: number): boolean {
  const last = run.steps[i]?.scores.at(-1);
  return last !== undefined && passes(last, goalOf(run, i)) && met(run, i);
}

/** The score the goal is about: Consistent when it asks only for that. */
export function scoreKey(goal: Goal | null): keyof RunScore {
  return goal?.consistent !== undefined && goal.accurate === undefined ? "consistent" : "accurate";
}

/** The best score of a drill, by what its goal is about. Null: no run. */
export function bestOf(run: PlaylistRun, i: number): number | null {
  const key = scoreKey(goalOf(run, i));
  const all = scoresOf(run.steps[i] ?? EMPTY).map((s) => s[key] ?? 0);
  return all.length ? Math.max(...all) : null;
}

/* ---- going on, and back -------------------------------------------------- */

export const finished = (run: PlaylistRun): boolean => run.at >= run.list.drills.length;

/** Any drill has a run. */
export const hasRuns = (run: PlaylistRun): boolean => run.steps.some((s) => scoresOf(s).length > 0);

/** You can go on from the drill you are on. */
export const canGoOn = (run: PlaylistRun): boolean => !finished(run) && (run.list.skip || met(run, run.at));

/** You can open drill `i`: one you have been to, or any when you can skip. */
export function canOpen(run: PlaylistRun, i: number): boolean {
  if (i < 0 || i >= run.list.drills.length) return false;
  return run.list.skip || i <= run.at || run.steps.slice(0, i).every((_, k) => met(run, k));
}

/** The drill after this one, or the number of drills at the end. */
export function nextAt(run: PlaylistRun): number {
  const n = run.list.drills.length;
  let i = run.at + 1;
  while (run.again && i < n && met(run, i)) i++;
  return Math.min(i, n);
}

function patchStep(run: PlaylistRun, i: number, patch: Partial<Step>): PlaylistRun {
  return { ...run, steps: run.steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) };
}

/** On to the next drill. Before the goal, this one is skipped. */
export function goOn(run: PlaylistRun): PlaylistRun {
  if (!canGoOn(run)) return run;
  return { ...patchStep(run, run.at, { skipped: !met(run, run.at) }), at: nextAt(run) };
}

/** To drill `i`, as you left it. */
export const goTo = (run: PlaylistRun, i: number): PlaylistRun => (canOpen(run, i) ? { ...run, at: i, again: false } : run);

/** The drills not at their goal. */
export const unmet = (run: PlaylistRun): number[] => run.steps.flatMap((_, i) => (met(run, i) ? [] : [i]));

/** Back from the end to the first drill not at its goal. */
export function sendSkipped(run: PlaylistRun): PlaylistRun {
  const first = unmet(run)[0];
  return first === undefined ? run : { ...run, at: first, again: true };
}

/** Every take the playlist under way holds. */
export const takeIds = (run: PlaylistRun): string[] => run.steps.flatMap((s) => [...s.ids]);

/* ---- each drill's runs --------------------------------------------------- */

/** Drill `i` with these runs in it. Once it has one, it keeps the speed it was
 *  sent at, whatever the speed is changed to later. */
export function withRuns(
  run: PlaylistRun,
  i: number,
  now: { ids: readonly string[]; selected: number; scores: readonly RunScore[]; speed: Speed },
): PlaylistRun {
  const pin = now.ids.length > 0 || ownSpeed(run, i);
  return patchStep(run, i, {
    ids: now.ids,
    selected: Math.max(0, Math.min(now.selected, now.ids.length - 1)),
    scores: now.scores,
    ...(pin ? { charWpm: now.speed.charWpm, farnsworthWpm: now.speed.farnsworthWpm } : {}),
  });
}

/** Drill `i` with no runs. */
export const emptied = (run: PlaylistRun, i: number): PlaylistRun => ({
  ...run,
  steps: run.steps.map((s, k) => (k === i ? EMPTY : s)),
});

/** Drill `i` without the takes the browser no longer has. Their scores stay. */
export function withoutTakes(run: PlaylistRun, i: number, missing: readonly string[]): PlaylistRun {
  const step = run.steps[i];
  if (!step || !missing.length) return run;
  const lost = new Set(missing);
  const has = (_: unknown, k: number) => !lost.has(step.ids[k]!);
  const ids = step.ids.filter(has);
  return patchStep(run, i, {
    ids,
    scores: step.scores.filter(has),
    gone: [...(step.gone ?? []), ...step.scores.filter((_, k) => lost.has(step.ids[k]!))],
    selected: Math.max(0, Math.min(step.selected, ids.length - 1)),
  });
}

/* ---- the speed ----------------------------------------------------------- */

/** Drill `i` is sent at a speed of the playlist's or its own, not yours. */
export function ownSpeed(run: PlaylistRun, i: number): boolean {
  return run.list.drills[i]?.charWpm !== undefined || run.list.charWpm !== undefined;
}

const pair = (s: { charWpm?: number; farnsworthWpm?: number } | undefined): Speed | null =>
  s?.charWpm === undefined
    ? null
    : { charWpm: s.charWpm, farnsworthWpm: Math.min(s.farnsworthWpm ?? s.charWpm, s.charWpm) };

/** The speed of drill `i`. `yours` is the speed you have set. */
export function speedOf(run: PlaylistRun, i: number, yours: Speed): Speed {
  const step = run.steps[i];
  const own = ownSpeed(run, i);
  const set = step && (step.ids.length > 0 || own) ? pair(step) : null;
  if (set) return set;
  return own ? (pair(run.list.drills[i]) ?? pair(run) ?? pair(run.list)!) : yours;
}

/** The speed changed on drill `i`. It holds from that drill on, this time
 *  through only, when the speed is the playlist's. When it is yours, your own
 *  setting already carries it on. */
export function speedChanged(run: PlaylistRun, i: number, speed: Speed): PlaylistRun {
  if (run.list.charWpm === undefined || run.list.drills[i]?.charWpm !== undefined) return run;
  return { ...run, charWpm: speed.charWpm, farnsworthWpm: speed.farnsworthWpm };
}

/* ---- reading one back from storage --------------------------------------- */

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);
const opt = (v: unknown, check: (v: unknown) => boolean): boolean => v === undefined || check(v);
const isStr = (v: unknown): boolean => typeof v === "string";
const isBool = (v: unknown): boolean => typeof v === "boolean";

const isGoal = (v: unknown): boolean =>
  v === null || (isBag(v) && opt(v.accurate, isNum) && opt(v.consistent, isNum) && opt(v.runs, isNum));
const hasSpeed = (v: Bag): boolean => opt(v.charWpm, isNum) && opt(v.farnsworthWpm, isNum);
const isScore = (v: unknown): boolean => isBag(v) && (v.accurate === null || isNum(v.accurate)) && isNum(v.consistent);

const isDrill = (v: unknown): boolean =>
  isBag(v) && (isStr(v.id) || isStr(v.text)) && opt(v.id, isStr) && opt(v.text, isStr) &&
  opt(v.times, isNum) && opt(v.goal, isGoal) && hasSpeed(v);

export function isPlaylist(v: unknown): v is Playlist {
  return (
    isBag(v) && isStr(v.id) && isStr(v.name) && opt(v.subtitle, isStr) && isGoal(v.goal) && isBool(v.skip) && hasSpeed(v) &&
    Array.isArray(v.drills) && v.drills.length > 0 && v.drills.every(isDrill)
  );
}

const isStep = (v: unknown): boolean =>
  isBag(v) && Array.isArray(v.ids) && v.ids.every(isStr) && isNum(v.selected) &&
  Array.isArray(v.scores) && v.scores.length === v.ids.length && v.scores.every(isScore) &&
  opt(v.gone, (g) => Array.isArray(g) && g.every(isScore)) && opt(v.skipped, isBool) && hasSpeed(v);

export function isPlaylistRun(v: unknown): v is PlaylistRun {
  return (
    isBag(v) && isPlaylist(v.list) && isBool(v.open) &&
    Number.isInteger(v.at) && (v.at as number) >= 0 && (v.at as number) <= v.list.drills.length &&
    Array.isArray(v.steps) && v.steps.length === v.list.drills.length && v.steps.every(isStep) &&
    opt(v.again, isBool) && hasSpeed(v)
  );
}
