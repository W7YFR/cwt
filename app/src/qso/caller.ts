/* When the next station calls in a run, after your TU.
 *
 * On the air, a run's next caller often comes in right behind your TU, and
 * now and then only after a pause while stations tune in. When the band is
 * slow, nobody calls, and you call CQ again.
 */

import type { Rand } from "./station";

/** Consistent: the same wait every time. Varied: a wait drawn between two
 *  ends, changing from one station to the next. Uncertain: varied, and now
 *  and then nobody. */
export type NextCaller = "consistent" | "varied" | "uncertain";

/** The shortest and longest wait a slider sets, in seconds. */
export const WAIT_MIN_SEC = 0.5;
export const WAIT_MAX_SEC = 5;

/** A slider's step, in seconds. */
export const WAIT_STEP_SEC = 0.5;

/** The waits set in Settings, in seconds. `sec` is Consistent's. `lowSec`
 *  and `highSec` are the ends Varied and Uncertain draw between. */
export interface NextWait {
  readonly sec: number;
  readonly lowSec: number;
  readonly highSec: number;
}

/** The waits with nothing set. */
export const DEFAULT_WAIT: NextWait = { sec: 3, lowSec: 1, highSec: 4 };

/** Uncertain: how often nobody calls. */
export const NOBODY_SHARE = 0.2;

/** The wait before the next station calls. With nobody to call, the wait
 *  before the page says so: the longest wait set. */
export interface NextCall {
  readonly sec: number;
  readonly calls: boolean;
}

/** `sec` held to the sliders' range. */
export function clampWait(sec: number): number {
  return Math.min(WAIT_MAX_SEC, Math.max(WAIT_MIN_SEC, sec));
}

/** When the next station calls, and whether one does, for `when` with the
 *  waits in `wait`. */
export function whenNext(when: NextCaller, wait: NextWait, rand: Rand): NextCall {
  if (when === "consistent") return { sec: clampWait(wait.sec), calls: true };
  const lo = clampWait(Math.min(wait.lowSec, wait.highSec));
  const hi = clampWait(Math.max(wait.lowSec, wait.highSec));
  if (when === "uncertain" && rand() < NOBODY_SHARE) return { sec: hi, calls: false };
  return { sec: lo + rand() * (hi - lo), calls: true };
}
