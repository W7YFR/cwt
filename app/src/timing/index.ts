/* Segments in, a graded review out.
 *
 * `reviewTake` is the one function the UI calls. It is pure and synchronous:
 * the same take and the same settings always give the same review, and moving
 * a slider is a recompute rather than a mutation. That is what makes the whole
 * review re-derivable from a saved file with no audio present.
 */

import { PACE_LEAD_DEFAULT_SEC } from "@/render/geometry";
import {
  ADAPTER_SOURCE,
  isLiveSource,
  type Review,
  type ReviewSettings,
  type Segment,
  type Take,
  type Timeline,
  type Timing,
} from "@/types";
import { BREAK } from "@/morse";
import { compareText } from "./align";
import { grade } from "./grade";
import { pair, retarget } from "./pair";
import {
  BREAK_DEFAULT_SEC,
  buildTimeline,
  idealTimeline,
  PAUSE_FACTOR,
} from "./timeline";
import { estimateTiming } from "./estimate";
import { keyedWpm, targetTiming } from "./model";

export * from "./align";
export * from "./estimate";
export * from "./grade";
export * from "./model";
export * from "./pair";
export * from "./timeline";

/** Build every derived structure for one take at one set of settings.
 *
 * The order matters and is not arbitrary:
 *   1. build the decode against the *target* timing, so measured and target
 *      units are comparable;
 *   2. pair it against the intended message, which reads `kind`;
 *   3. retarget, which writes `targetKind` and leaves `kind` alone;
 *   4. grade, which reads only `targetKind`.
 * Swapping 2 and 3 would have the pairing read classes the pairing itself
 * produced. */
/** How many times one message may make up a take.
 *
 * The ceiling is about what the browser is asked to do rather than about
 * practice: every repeat is more target audio to synthesize and more chart to
 * draw, and the whole target is built at once. Twenty passes of a callsign is
 * already a long drill. */
export const TIMES_MIN = 1;
export const TIMES_MAX = 20;

/** The message as it will actually be sent: one instance, or several.
 *
 * Passes are joined by a BREAK, like a line break in the box: the ideal
 * timeline holds a rest there, and the rest is not graded.
 *
 * Only ever applied to a message you supplied. With the box empty the target
 * falls back to your own decode, and repeating THAT would claim you meant to
 * send, five times, whatever came out once. */
/** How many passes a setting actually asks for.
 *
 * Shared, so the audio, the grading and the sheet you read while sending
 * cannot disagree about it. They did: the obvious clamp is
 * `Math.max(1, Math.floor(times))`, which for a NaN is NaN — harmless where it
 * was compared against 1, and an empty sheet where it was used as a length. */
export function passCount(times: number): number {
  return Number.isFinite(times) ? Math.min(Math.max(Math.floor(times), TIMES_MIN), TIMES_MAX) : TIMES_MIN;
}

export function targetText(expected: string, times: number): string {
  const one = expected.trim();
  const n = passCount(times);
  return one && n > 1 ? Array.from({ length: n }, () => one).join(` ${BREAK} `) : one;
}

/** The speeds a take from `source` is graded at. The Vail adapter sets its dit
 *  in 2 ms steps, so a take keyed on it is graded at the speed it keys. */
export function speedsFor(
  source: string,
  settings: Pick<ReviewSettings, "charWpm" | "farnsworthWpm">,
): { charWpm: number; farnsworthWpm: number } {
  if (source !== ADAPTER_SOURCE) return { charWpm: settings.charWpm, farnsworthWpm: settings.farnsworthWpm };
  const charWpm = keyedWpm(settings.charWpm);
  const farnsworthWpm =
    settings.farnsworthWpm >= settings.charWpm ? charWpm : Math.min(settings.farnsworthWpm, charWpm);
  return { charWpm, farnsworthWpm };
}

/** The timing a take is graded against. See `speedsFor`. */
export function targetFor(take: Take, settings: ReviewSettings): Timing {
  const { charWpm, farnsworthWpm } = speedsFor(take.source, settings);
  return targetTiming(charWpm, farnsworthWpm);
}

export function reviewTake(take: Take, settings: ReviewSettings): Review {
  const ref = targetFor(take, settings);
  /* The one place the repeat is applied. Everything downstream of here — the
     ideal timeline, the row the chart draws, the audio the player synthesizes
     from it, the pacing schedule, and the text the decode is compared against
     — reads this rather than the box, so none of them has to know the setting
     exists.

     And not for a file. `times` says how many passes you are ABOUT to send,
     which is a fact about a take being made; a recording opened from disk
     holds whatever it holds, and grading one pass of it against five is a
     failing score for something the operator never did. Barred in the panel
     too, but decided here, so it cannot come back by the setting being changed
     while the file is on screen. */
  const passes = isLiveSource(take.source) ? settings.times : 1;
  const expected = targetText(settings.expected, passes);

  const actual = buildTimeline(
    take.segments,
    ref,
    settings.collapseRests ? PAUSE_FACTOR : Infinity,
  );
  const ideal = idealTimeline(expected || actual.text, ref, { breakSec: settings.breakSec });

  const slots = pair(actual, ideal);
  const retargeted = expected ? retarget(slots) : 0;

  const analysis = grade(
    actual,
    ref,
    take.measured,
    settings.tolerance,
    settings.ignoreConstruction,
  );
  const comparison = expected ? compareText(expected, actual.text) : null;

  return { take, ref, actual, ideal, slots, analysis, comparison, retargeted };
}

export interface DecodeOptions {
  readonly targetWpm?: number | undefined;
  readonly targetFarnsworth?: number | null | undefined;
  readonly tolerance?: number;
  readonly expected?: string | null | undefined;
}

export interface DecodeResult {
  readonly text: string;
  readonly measured: Timing;
  readonly timeline: Timeline;
  readonly ref: Timing | null;
}

/** Decode segments and, if a target speed is given, grade against it.
 *
 * The headless counterpart to `reviewTake`, used by the oracle test and by
 * anything that wants the text without building a review. */
export function decodeSegments(
  segments: readonly Segment[],
  options: DecodeOptions = {},
): DecodeResult {
  const measured = estimateTiming(segments, options.expected ?? null);
  if (options.targetWpm === undefined) {
    return {
      text: buildTimeline(segments, measured).text,
      measured,
      timeline: buildTimeline(segments, measured),
      ref: null,
    };
  }

  const ref = targetTiming(options.targetWpm, options.targetFarnsworth ?? null);
  const timeline = buildTimeline(segments, ref);
  const expected = (options.expected ?? "").trim();
  if (expected) retarget(pair(timeline, idealTimeline(expected, ref)));
  return { text: timeline.text, measured, timeline, ref };
}

/** The settings a take opens at, before the user touches anything. */
export function defaultSettings(take: Take): ReviewSettings {
  return {
    charWpm: take.target.charWpm,
    farnsworthWpm: take.target.farnsworthWpm,
    tolerance: 0.3,
    expected: take.expected ?? take.decoded,
    times: 1,
    collapseRests: true,
    paceCursor: false,
    paceLeadSec: PACE_LEAD_DEFAULT_SEC,
    breakSec: BREAK_DEFAULT_SEC,
    paceAbsolute: true,
    charMarkers: false,
    runScores: true,
    captionAll: false,
    letterSize: "medium",
    advancedGrading: true,
    ignoreConstruction: true,
    showDownloads: false,
    showHints: true,
    showChartControls: true,
    showRuns: "all",
    zenMode: false,
    plainFollow: true,
    plainGrading: true,
    zenProgress: true,
    zenGrading: false,
    runSort: "oldest",
    gainDb: 0,
    view: "per-char",
    ppu: 12,
  };
}
