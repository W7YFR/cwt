/* The playlist under way on the Send page.
 *
 * The session on the page is the open drill's, and `useTake` owns it. This
 * hook keeps the rest: which drill is open, every drill's runs and scores, and
 * what happens once a run reaches the goal. It opens a session for each drill
 * it goes to, and it writes the whole of it to the preferences, so a reload
 * comes back to the same drill.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { forgetTakes, loadPrefs, loadSpeed, savePrefs, type Prefs } from "@/io/storage";
import { isBlankTake } from "@/io/take";
import { drillText } from "@/playlist/builtin";
import {
  emptied,
  finished,
  goOn,
  goTo,
  hasRuns,
  justMet,
  newRun,
  nextAt,
  ownSpeed,
  scoreOf,
  sendSkipped,
  speedChanged,
  speedOf,
  takeIds,
  withRuns,
  withoutTakes,
  type Playlist,
  type PlaylistRun,
} from "@/playlist/playlist";
import { passCount } from "@/timing";
import type { ReviewSettings } from "@/types";
import { DEFAULT_SPEED, type TakeState } from "./useTake";

export type AtGoal = NonNullable<Prefs["playlistAtGoal"]>;

/** How long the next drill, or another go at this one, waits after a run, in
 *  seconds. */
export const COUNT_SEC = 3;

/** What one drill sends. */
export interface DrillText {
  message: string;
  times: number;
}

export interface PlaylistHandle {
  /** The playlist on the page, or one you left part way. */
  run: PlaylistRun | null;
  /** It is on the page. */
  open: boolean;
  /** You are at the end of it. */
  done: boolean;
  /** Changes with each drill opened, so the page can start it afresh. */
  drill: string;
  /** What the open drill sends. Null with no playlist on the page. */
  sends: DrillText | null;
  /** What the drill after it sends. Null on the last one. */
  then: DrillText | null;
  textOf(i: number): string;
  /** Seconds until the next drill opens by itself, or null. */
  left: number | null;
  /** Seconds until this drill records again by itself, or null. */
  againLeft: number | null;
  atGoal: AtGoal;
  setAtGoal(atGoal: AtGoal): void;
  /** A recording is on its way by itself: a run is being read, a count runs, or
   *  the recording is starting. Zen mode stays up through it. */
  onward: boolean;
  /** The next recording starts once the drill is on the page. */
  wantsRecord: boolean;
  recordStarting(): void;
  recordStarted(): void;
  /** A drill's recordings are coming back from storage. */
  opening: boolean;
  start(list: Playlist): void;
  resume(): void;
  /** Bring back the open drill after a reload. False with no playlist open. */
  restore(): Promise<boolean>;
  leave(): void;
  /** Delete every run and take the playlist off the page. */
  clear(): void;
  startOver(): void;
  go(i: number): void;
  next(): void;
  /** Record this drill again. */
  again(): void;
  sendSkipped(): void;
  clearDrill(): void;
  /** A recording just joined the session. */
  landed(): void;
  stopCount(): void;
  /** The speed was changed on the page. */
  speedSet(patch: Partial<ReviewSettings>): void;
  /** The open drill takes up a speed saved on another page. */
  takesSavedSpeed: boolean;
}

export function usePlaylist(take: TakeState, yours: () => Partial<ReviewSettings>): PlaylistHandle {
  /* `on` is the drill whose runs the session holds. It is not always `run.at`:
     at the end, the session still holds the last drill's. Null until one is
     opened. */
  const [state, setState] = useState<{ run: PlaylistRun | null; on: number | null }>(() => ({
    run: loadPrefs().playlistRun ?? null,
    on: null,
  }));
  const [atGoal, setAtGoalRaw] = useState<AtGoal>(() => loadPrefs().playlistAtGoal ?? "wait");
  const [left, setLeft] = useState<number | null>(null);
  /* The count is for another go at this drill, not for the next one. */
  const [retry, setRetry] = useState(false);
  const [opening, setOpening] = useState(false);
  const [record, setRecord] = useState<"no" | "wanted" | "starting">("no");
  /* Counts the recordings that joined the session, and those acted on. */
  const [landedN, setLandedN] = useState(0);
  const [seenN, setSeenN] = useState(0);

  /* The run as it is now: the open drill's part read off the session itself,
     so a dropped run or a new tolerance counts at once. */
  const { on } = state;
  const run = useMemo(() => {
    if (!state.run?.open || on === null) return state.run;
    const kept = take.runs.flatMap((r, i) => (isBlankTake(r.take) ? [] : [i]));
    return withRuns(state.run, on, {
      ids: kept.map((i) => take.runs[i]!.take.id),
      selected: take.selected,
      scores: kept.map((i) => {
        const review = take.reviews[i]!;
        return scoreOf(review.comparison?.accuracy ?? null, review.analysis.withinTolFrac);
      }),
      speed: take.settings,
    });
  }, [state.run, on, take.runs, take.reviews, take.selected, take.settings]);
  const runRef = useRef(run);
  runRef.current = run;
  const onRef = useRef(on);
  onRef.current = on;
  const takeRef = useRef(take);
  takeRef.current = take;
  const yoursRef = useRef(yours);
  yoursRef.current = yours;

  const written = useRef<string | null>(null);
  useEffect(() => {
    const now = JSON.stringify(run);
    if (written.current === null && run === state.run) {
      // As it was read, before any drill is open.
      written.current = now;
      return;
    }
    if (written.current === now) return;
    written.current = now;
    const { playlistRun: _was, ...prefs } = loadPrefs();
    savePrefs(run ? { ...prefs, playlistRun: run } : prefs);
  }, [run, state.run]);

  const stopCount = useCallback(() => setLeft(null), []);

  /* Opening a drill waits for its recordings. A later one asked for meanwhile
     wins. */
  const asked = useRef(0);
  /** Put drill `i` of `next` on the page, with its runs. */
  const open = useCallback(async (next: PlaylistRun, i: number, thenRecord = false): Promise<void> => {
    const mine = ++asked.current;
    setLeft(null);
    const { borrow, fetch, show, reset } = takeRef.current;
    borrow({ speed: ownSpeed(next, i) });
    const drill = next.list.drills[i]!;
    const settings = {
      expected: drillText(drill),
      times: passCount(drill.times ?? 1),
      ...speedOf(next, i, loadSpeed() ?? DEFAULT_SPEED),
    };
    const { ids, selected } = next.steps[i]!;
    let runs: Awaited<ReturnType<typeof fetch>> = [];
    if (ids.length) {
      setOpening(true);
      runs = await fetch(ids);
      if (mine !== asked.current) return;
      setOpening(false);
    }
    const have = new Set(runs.map((r) => r.take.id));
    if (runs.length) show(runs, selected, settings);
    else reset(settings);
    setState({ run: withoutTakes(next, i, ids.filter((id) => !have.has(id))), on: i });
    setRecord(thenRecord ? "wanted" : "no");
  }, []);

  /** Take the playlist off the page. The session goes back to your message. */
  const off = useCallback((kept: PlaylistRun | null, settings: Partial<ReviewSettings> = {}) => {
    asked.current++;
    setLeft(null);
    setOpening(false);
    setRecord("no");
    setState({ run: kept, on: null });
    takeRef.current.borrow(null);
    takeRef.current.reset({
      ...(loadSpeed() ?? DEFAULT_SPEED),
      times: loadPrefs().times ?? 1,
      ...yoursRef.current(),
      ...settings,
    });
  }, []);

  const start = useCallback((list: Playlist) => void open(newRun(list), 0), [open]);

  const resume = useCallback(() => {
    const r = runRef.current;
    if (r && !r.open) void open({ ...r, open: true }, r.at);
  }, [open]);

  const restore = useCallback(async () => {
    const r = runRef.current;
    if (!r?.open) return false;
    await open(r, Math.min(r.at, r.list.drills.length - 1));
    return true;
  }, [open]);

  const leave = useCallback(() => {
    const r = runRef.current;
    if (!r?.open) return;
    // Nothing to go on with at the end, or before the first run.
    off(finished(r) || (r.at === 0 && !hasRuns(r)) ? null : { ...r, open: false });
  }, [off]);

  const clear = useCallback(() => {
    const r = runRef.current;
    if (!r) return;
    void forgetTakes(takeIds(r));
    off(null, { expected: "", times: 1 });
  }, [off]);

  const startOver = useCallback(() => {
    const r = runRef.current;
    if (!r) return;
    void forgetTakes(takeIds(r));
    void open(newRun(r.list), 0);
  }, [open]);

  const go = useCallback(
    (i: number) => {
      const r = runRef.current;
      if (!r?.open || i === r.at) return;
      const next = goTo(r, i);
      if (next !== r) void open(next, i);
    },
    [open],
  );

  const counting = useRef(false);
  counting.current = left !== null && !retry;
  const atGoalRef = useRef(atGoal);
  atGoalRef.current = atGoal;
  const next = useCallback(() => {
    const r = runRef.current;
    if (!r?.open) return;
    // Pressed during the count, the button does what the count would.
    const thenRecord = counting.current && atGoalRef.current === "record";
    const to = goOn(r);
    if (to === r) return;
    if (finished(to)) {
      setLeft(null);
      setState({ run: to, on: onRef.current });
    } else void open(to, to.at, thenRecord);
  }, [open]);

  const again = useCallback(() => {
    setLeft(null);
    setRecord("wanted");
  }, []);

  /* A run that reached the goal counts to the next drill. Any other run counts
     to another go, when the playlist records by itself, and waits when not. */
  useEffect(() => {
    if (landedN === seenN) return;
    setSeenN(landedN);
    const r = runRef.current;
    if (!r?.open || finished(r) || atGoalRef.current === "wait") return;
    const hit = justMet(r, r.at);
    if (!hit && atGoalRef.current !== "record") return;
    setRetry(!hit);
    setLeft(COUNT_SEC);
  }, [landedN, seenN]);

  useEffect(() => {
    if (left === null) return;
    const timer = window.setTimeout(() => {
      const r = runRef.current;
      // The run it counts from was deleted, or is graded another way now.
      if (!r || !r.steps[r.at]?.scores.length || justMet(r, r.at) === retry) setLeft(null);
      else if (left > 1) setLeft(left - 1);
      else if (retry) again();
      else next();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [left, retry, next, again]);

  const isOpen = run?.open === true && on !== null;
  const sendsOf = (i: number): DrillText | null => {
    const drill = run?.list.drills[i];
    return drill ? { message: drillText(drill), times: passCount(drill.times ?? 1) } : null;
  };

  return {
    run,
    open: isOpen,
    done: isOpen && finished(run),
    drill: isOpen ? `${run.list.id}:${on}` : "",
    sends: isOpen ? sendsOf(on) : null,
    then: isOpen ? sendsOf(nextAt(run)) : null,
    textOf: (i) => (run ? drillText(run.list.drills[i]!) : ""),
    left: isOpen && !retry ? left : null,
    againLeft: isOpen && retry ? left : null,
    atGoal,
    setAtGoal: useCallback((to: AtGoal) => {
      setAtGoalRaw(to);
      setLeft(null);
      savePrefs({ ...loadPrefs(), playlistAtGoal: to });
    }, []),
    onward:
      isOpen && atGoal === "record" &&
      // The count to the end has no recording after it.
      (record !== "no" || landedN !== seenN || (left !== null && (retry || nextAt(run) < run.list.drills.length))),
    wantsRecord: record === "wanted",
    recordStarting: useCallback(() => setRecord("starting"), []),
    recordStarted: useCallback(() => setRecord("no"), []),
    opening,
    start,
    resume,
    restore,
    leave,
    clear,
    startOver,
    go,
    next,
    again,
    sendSkipped: useCallback(() => {
      const r = runRef.current;
      if (!r?.open) return;
      const back = sendSkipped(r);
      if (back !== r) void open(back, back.at);
    }, [open]),
    clearDrill: useCallback(() => {
      const r = runRef.current;
      if (r?.open && onRef.current !== null) void open(emptied(r, onRef.current), onRef.current);
    }, [open]),
    landed: useCallback(() => setLandedN((n) => n + 1), []),
    stopCount,
    speedSet: useCallback((patch: Partial<ReviewSettings>) => {
      const at = onRef.current;
      if (at === null || (patch.charWpm === undefined && patch.farnsworthWpm === undefined)) return;
      const now = { ...takeRef.current.settings, ...patch };
      const speed = { charWpm: now.charWpm, farnsworthWpm: Math.min(now.farnsworthWpm, now.charWpm) };
      setLeft(null);
      setState((s) => (s.run?.open ? { ...s, run: speedChanged(s.run, at, speed) } : s));
    }, []),
    takesSavedSpeed: !isOpen || !ownSpeed(run, on),
  };
}
