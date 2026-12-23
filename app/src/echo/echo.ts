/* The Echo page's rules: what a run holds, how a returned word is checked,
 * what it scores, and how the speed moves.
 *
 * Pure.
 */

import { erased } from "@/qso/cq";
import { faster, slower, type Speed } from "@/qso/speed";
import { STEPS, type CallKind, type WordList } from "./words";

/** What a run sends. */
export type Practice = "calls" | "words" | "list" | "progression";
export const PRACTICE_KEYS: readonly Practice[] = ["calls", "words", "list", "progression"];
/** When a run ends: after a number of words, after a time, or at Stop. */
export type RunLength = "words" | "time" | "endless";
/** Tries for each word. 0 is no limit. */
export type Tries = 0 | 1 | 2 | 3;
/** Words right in a row for one step faster. 0 is off. */
export type SpeedUp = 0 | 3 | 5 | 10;
export type View = "stage" | "log";
export type Check = "lenient" | "strict";
/** Which words play again as they show, once their turn is over: every
 *  word, a word missed or skipped, a word got right, or none. */
export type Replay = "always" | "wrong" | "right" | "never";
const REPLAYS: readonly Replay[] = ["always", "wrong", "right", "never"];

/** What the Echo page keeps of your choices. */
export interface EchoSettings {
  practice: Practice;
  calls: CallKind;
  portable: boolean;
  wordList: WordList;
  /** The letter range of a word, as "3-5": from `WORD_LETTERS`. */
  letters: string;
  /** The length range of a call sign, as "4-5": from `CALL_CHARS`. */
  callLength: string;
  /** Speed up sets the Vail adapter's keyer speed too. */
  adapterFollows: boolean;
  /** The step Progression starts at, from 1. */
  step: number;
  /** Progression repeats its step and never moves on to the next. */
  stepOnly: boolean;
  /** The list My list sends, by id. */
  listId: string | null;
  length: RunLength;
  words: number;
  minutes: number;
  tries: Tries;
  speedUp: SpeedUp;
  view: View;
  check: Check;
  /** Your sending shows as you send it. */
  showSending: boolean;
  /** The Log view marks each letter of a finished word. */
  marks: boolean;
  replay: Replay;
}

export const DEFAULT_SETTINGS: EchoSettings = {
  practice: "calls",
  calls: "any",
  portable: false,
  wordList: "ham",
  letters: "3-5",
  callLength: "4-5",
  adapterFollows: true,
  step: 1,
  stepOnly: false,
  listId: null,
  length: "words",
  words: 25,
  minutes: 5,
  tries: 3,
  speedUp: 0,
  view: "stage",
  check: "lenient",
  showSending: true,
  marks: true,
  replay: "wrong",
};

/** The shortest and longest word Letters can choose. */
export const WORD_LETTERS = { min: 2, max: 8 } as const;
/** The shortest and longest call Characters can choose, not counting /P
 *  or /M. No call made is longer. */
export const CALL_CHARS = { min: 3, max: 6 } as const;

/** A range as stored, "3-5", if it is one inside `within`. */
function rangeIn(v: unknown, within: { min: number; max: number }): string | null {
  const m = typeof v === "string" ? /^(\d+)-(\d+)$/.exec(v) : null;
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a >= within.min && b <= within.max && a <= b ? `${a}-${b}` : null;
}
export const WORD_COUNTS = [10, 25, 50, 100] as const;
export const MINUTES = [2, 5, 10, 20] as const;

/** The letter range "3-5" as numbers. */
export function lettersOf(range: string): { min: number; max: number } {
  const [a, b] = range.split("-").map(Number);
  return { min: a ?? 3, max: b ?? a ?? 5 };
}

function oneOf<T>(v: unknown, values: readonly T[], fallback: T): T {
  return values.includes(v as T) ? (v as T) : fallback;
}

/** The settings as stored, checked field by field. What fails takes its
 *  default. */
export function settingsOf(raw: unknown): EchoSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof EchoSettings, unknown>>;
  const d = DEFAULT_SETTINGS;
  return {
    practice: oneOf(r.practice, PRACTICE_KEYS, d.practice),
    calls: oneOf(r.calls, ["any", "us", "dx"] as const, d.calls),
    portable: typeof r.portable === "boolean" ? r.portable : d.portable,
    wordList: oneOf(r.wordList, ["ham", "common", "both"] as const, d.wordList),
    letters: rangeIn(r.letters, WORD_LETTERS) ?? d.letters,
    // "any", from before the slider: the whole range.
    callLength: r.callLength === "any" ? `${CALL_CHARS.min}-${CALL_CHARS.max}` : (rangeIn(r.callLength, CALL_CHARS) ?? d.callLength),
    adapterFollows: typeof r.adapterFollows === "boolean" ? r.adapterFollows : d.adapterFollows,
    step: typeof r.step === "number" && Number.isInteger(r.step) && r.step >= 1 && r.step <= STEPS.length ? r.step : d.step,
    stepOnly: typeof r.stepOnly === "boolean" ? r.stepOnly : d.stepOnly,
    listId: typeof r.listId === "string" ? r.listId : null,
    length: oneOf(r.length, ["words", "time", "endless"] as const, d.length),
    words: oneOf(r.words, WORD_COUNTS, d.words),
    minutes: oneOf(r.minutes, MINUTES, d.minutes),
    tries: oneOf(r.tries, [0, 1, 2, 3] as const, d.tries),
    speedUp: oneOf(r.speedUp, [0, 3, 5, 10] as const, d.speedUp),
    view: oneOf(r.view, ["stage", "log"] as const, d.view),
    check: oneOf(r.check, ["lenient", "strict"] as const, d.check),
    showSending: typeof r.showSending === "boolean" ? r.showSending : d.showSending,
    marks: typeof r.marks === "boolean" ? r.marks : d.marks,
    // replayRight on, from before Replay word had its four choices: every word.
    replay: oneOf(r.replay ?? ((r as { replayRight?: unknown }).replayRight === true ? "always" : undefined), REPLAYS, d.replay),
  };
}

/** What you sent back, checked against the word: right, wrong, a ? for the
 *  word again, or nothing at all. */
export type Verdict = "right" | "wrong" | "again" | "nothing";

/** Your turn, as the page reads it. `returned` is what shows as yours. */
export interface Checked {
  verdict: Verdict;
  returned: string;
}

/** Check `heard` against `word`. An error sign takes back the word before
 *  it. A ? at the end, alone or after part of the word, asks for the word
 *  again. Lenient joins what you sent, so a letter gap read as a word gap
 *  still counts. Strict takes only the word, sent as one word. */
export function check(word: string, heard: string, mode: Check): Checked {
  const words = erased(heard.trim().split(/\s+/).filter(Boolean));
  if (words.length === 0) return { verdict: "nothing", returned: "" };
  const returned = mode === "lenient" ? words.join("") : words.join(" ");
  if (returned.endsWith("?")) return { verdict: "again", returned };
  const right = mode === "lenient" ? returned === word : words.length === 1 && words[0] === word;
  return { verdict: right ? "right" : "wrong", returned };
}

/** Points for each letter of a word. */
export const LETTER_POINTS = 10;
/** The speed a word scores its letters at, in wpm. Faster scores more. */
export const BASE_WPM = 20;
/** The streak that doubles a word's points. */
export const FULL_STREAK = 10;

/** The points a word scores, right on try `tryNo` (from 1), sent at
 *  `speed`, after `streak` words right in a row. Each try after the first
 *  halves them. */
export function pointsFor(word: string, speed: Speed, streak: number, tryNo: number): number {
  const letters = word.replace(/[^A-Z0-9]/g, "").length;
  const pace = speed.farnsworthWpm / BASE_WPM;
  const bonus = 1 + Math.min(streak, FULL_STREAK) / FULL_STREAK;
  return Math.round(letters * LETTER_POINTS * pace * bonus * 0.5 ** (tryNo - 1));
}

/** The speed after a word right, with `streak` right in a row now: one step
 *  faster every `every` in a row. */
export function afterRight(speed: Speed, streak: number, every: SpeedUp): Speed {
  return every > 0 && streak > 0 && streak % every === 0 ? faster(speed) : speed;
}

/** The speed after an X: one step slower, never under `start`. */
export function afterWrong(speed: Speed, start: Speed, every: SpeedUp): Speed {
  if (every === 0) return speed;
  const down = slower(speed);
  return down.farnsworthWpm < start.farnsworthWpm ? speed : down;
}

/** How one word ended: right on a try, missed, or skipped. */
export type Outcome = "right" | "missed" | "skipped";

/** One word of a run. */
export interface Round {
  word: string;
  /** What you sent back on each try. A ? is a try. */
  tries: string[];
  outcome: Outcome | null;
  points: number;
  /** The speed it was sent at. */
  speed: Speed;
}

/** What a run is of, for its best scores. */
export type BestKey = Practice;

/** The best streak and score, for each kind of practice. */
export type Bests = Partial<Record<BestKey, { streak: number; score: number }>>;

/** A run's totals. */
export interface Totals {
  points: number;
  right: number;
  done: number;
  bestStreak: number;
  topSpeed: Speed | null;
  /** Words right on each try, by try (from 1), and missed. */
  byTry: { 1: number; 2: number; 3: number; more: number; missed: number; skipped: number };
}

export function totalsOf(rounds: readonly Round[]): Totals {
  let streak = 0;
  let best = 0;
  let top: Speed | null = null;
  const byTry = { 1: 0, 2: 0, 3: 0, more: 0, missed: 0, skipped: 0 };
  for (const r of rounds) {
    if (!r.outcome) continue;
    if (!top || r.speed.farnsworthWpm > top.farnsworthWpm || r.speed.charWpm > top.charWpm) top = r.speed;
    // A wrong try breaks the streak, even when the word comes right later.
    if (r.outcome === "right") {
      streak = r.tries.length === 1 ? streak + 1 : 1;
      const n = r.tries.length;
      if (n === 1) byTry[1]++;
      else if (n === 2) byTry[2]++;
      else if (n === 3) byTry[3]++;
      else byTry.more++;
    } else {
      streak = 0;
      if (r.outcome === "missed") byTry.missed++;
      else byTry.skipped++;
    }
    best = Math.max(best, streak);
  }
  const done = rounds.filter((r) => r.outcome);
  return {
    points: done.reduce((n, r) => n + r.points, 0),
    right: done.filter((r) => r.outcome === "right").length,
    done: done.length,
    bestStreak: best,
    topSpeed: top,
    byTry,
  };
}

/** A run that a reload cut short, as kept: enough to go on with it. */
export interface OpenRun {
  key: Practice;
  /** The words of a run of the missed words, or null. */
  words: string[] | null;
  /** The step a Progression run started at. */
  step?: number;
  /** The Progression run stays on its step. */
  stepOnly?: boolean;
  /** How long the run had gone, ms, for a run of a set time. */
  elapsedMs: number;
  start: Speed;
  speed: Speed;
  streak: number;
  toneHz: number;
  fistSeed: number;
  sendKey: "keyer" | "bug" | "straight";
}

/** The run as kept: its words so far, and the run itself while it can go
 *  on. */
export interface SavedRun {
  rounds: Round[];
  open: OpenRun | null;
}

function isSpeed(v: unknown): v is Speed {
  const s = v as Partial<Speed> | null;
  return !!s && typeof s.charWpm === "number" && typeof s.farnsworthWpm === "number";
}

function isRound(v: unknown): v is Round {
  const r = v as Partial<Round> | null;
  return (
    !!r &&
    typeof r.word === "string" &&
    Array.isArray(r.tries) &&
    r.tries.every((t) => typeof t === "string") &&
    (r.outcome === "right" || r.outcome === "missed" || r.outcome === "skipped" || r.outcome === null) &&
    typeof r.points === "number" &&
    isSpeed(r.speed)
  );
}

function isOpenRun(v: unknown): v is OpenRun {
  const o = v as Partial<OpenRun> | null;
  return (
    !!o &&
    PRACTICE_KEYS.includes(o.key as Practice) &&
    (o.step === undefined || typeof o.step === "number") &&
    (o.stepOnly === undefined || typeof o.stepOnly === "boolean") &&
    (o.words === null || (Array.isArray(o.words) && o.words.every((w) => typeof w === "string"))) &&
    typeof o.elapsedMs === "number" &&
    isSpeed(o.start) &&
    isSpeed(o.speed) &&
    typeof o.streak === "number" &&
    typeof o.toneHz === "number" &&
    typeof o.fistSeed === "number" &&
    (o.sendKey === "keyer" || o.sendKey === "bug" || o.sendKey === "straight")
  );
}

/** The run as stored, checked. A word that does not check is dropped. */
export function savedRunOf(raw: unknown): SavedRun | null {
  const r = raw as Partial<SavedRun> | null;
  if (!r || !Array.isArray(r.rounds)) return null;
  const open = isOpenRun(r.open) ? r.open : null;
  // A word under way is kept only as the last word of a paused run.
  const rounds = r.rounds.filter(isRound).filter((x, i, all) => x.outcome !== null || (open !== null && i === all.length - 1));
  return rounds.length || open ? { rounds, open } : null;
}

/** A list of your own, typed in or opened from a file. */
export interface EchoList {
  id: string;
  name: string;
  words: string[];
  /** When it was opened or typed, ms since 1970. */
  at: number;
  /** Opened from a file, not typed in. */
  file: boolean;
  /** The words come in a random order, not as listed. */
  shuffled: boolean;
}

/** The lists as stored, checked. A list from before each list had its own
 *  order takes `shuffled`, the order the page used for every list then. */
export function listsOf(raw: unknown, shuffled: boolean): EchoList[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v) => (v && typeof v === "object" && typeof (v as Partial<EchoList>).shuffled !== "boolean" ? { ...v, shuffled } : v) as unknown)
    .filter(isList);
}

export function isList(v: unknown): v is EchoList {
  const l = v as Partial<EchoList> | null;
  return (
    !!l &&
    typeof l.id === "string" &&
    typeof l.name === "string" &&
    Array.isArray(l.words) &&
    l.words.every((w) => typeof w === "string") &&
    typeof l.at === "number" &&
    typeof l.file === "boolean" &&
    typeof l.shuffled === "boolean"
  );
}
