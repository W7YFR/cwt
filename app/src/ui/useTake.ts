/* The one piece of app-level state: which recording is loaded, and how it is
 * being looked at.
 *
 * Kept in a hook rather than in a store because there is exactly one of it and
 * it never needs to be read from two places at once. The review itself is
 * derived — `reviewTake` is pure and fast enough to run on every settings
 * change, so nothing here caches a graded result that could go stale.
 *
 * It is also the place that remembers. Whatever is loaded gets written to
 * IndexedDB along with the settings it is being viewed at, so a reload comes
 * back to it; see io/storage.ts for why that never fails loudly.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { encodeWav } from "@/audio/wav";
import { decodeAudioFile } from "@/dsp";
import { PACE_LEAD_DEFAULT_SEC } from "@/render/geometry";
import {
  MIC_SOURCE,
  isLiveSource,
  analyzeClip,
  blankTake,
  isBlankTake,
  type AnalyzeOptions,
} from "@/io/take";
import { profileForSource, type Profile } from "@/io/profiles";
import {
  forgetCurrentTake,
  rememberPracticing,
  loadPrefs,
  loadSpeed,
  recallTakes,
  rememberSettings,
  rememberSession,
  rememberTake,
  savePrefs,
  saveSpeed,
} from "@/io/storage";
import { defaultSettings, reviewTake } from "@/timing";
import { BREAK_DEFAULT_SEC } from "@/timing/timeline";
import type { AudioClip, Review, ReviewSettings, Take } from "@/types";
import { readTake } from "./readTake";

export interface LoadedTake {
  take: Take;
  /** The audio as recorded, for playback and for the download. */
  clip: AudioClip;
  /** The original file bytes, when the audio came from a file — so playback is
   *  the file itself rather than a re-encode of our decode of it. */
  data: ArrayBuffer | null;
}

/** One attempt as it comes back out of storage. */
export interface StoredRun {
  take: Take;
  audio: ArrayBuffer;
  settings?: ReviewSettings | undefined;
}

export interface AdoptOptions {
  /** Settings to open at, instead of this take's defaults. Used when the take
   *  is coming back out of storage and should look the way it was left. */
  readonly settings?: ReviewSettings | undefined;
  /** Whether to write it to storage. False when it just came from there. */
  readonly remember?: boolean;
}

export interface TakeState {
  loaded: LoadedTake | null;
  /** Every attempt in this session, oldest first. */
  runs: readonly LoadedTake[];
  /** Which of them is being read in detail. */
  selected: number;
  /** Restore a whole session from storage — see `recallSession`. */
  adoptSession(entries: readonly StoredRun[], selected: number): void;
  /** One review per run, all against the same target. */
  reviews: readonly Review[];
  selectRun(i: number): void;
  /** Throw away one attempt and keep the rest — a sneeze, a dropped paddle.
   *
   * Distinct from `reset`, which wipes the whole session. A bad run is the
   * common case and wants one click; starting over is the rarer one. */
  dropRun(i: number): void;
  settings: ReviewSettings;
  review: Review | null;
  setSettings(patch: Partial<ReviewSettings>): void;
  /** Read a recording and add it to the session. Resolves once it is on
   *  screen. The clip's samples are not usable after. */
  load(clip: AudioClip, options: AnalyzeOptions, data?: ArrayBuffer | null): Promise<void>;
  /** Adopt a Take somebody else already analyzed — see io/bundle.ts, and the
   *  restore path in ui/App.tsx. */
  adopt(take: Take, audio: ArrayBuffer, options?: AdoptOptions): void;
  /** Read every recording in the session again under a different calibration.
   *
   * The same computation that ran when each was recorded, on the same audio,
   * with one input changed — so it is a re-analysis and not a re-grading.
   * Everything downstream of the segments already re-grades on every settings
   * change, across the whole session; this is the one input that lives
   * upstream of them, so it has to be applied the same way.
   *
   * The whole session rather than the attempt being looked at, because the
   * rows of a session are meant to be read against each other. One run read
   * through the new correction and the rest through the old are still each
   * correct on their own, and comparing them says nothing about anybody's
   * sending.
   *
   * It is also the most useful measuring tool in the app. Recording the same
   * message twice to compare calibrations leaves the room, the placement and
   * the operator's fist free to vary; switching the profile under a recording
   * holds all three fixed by construction. */
  recalibrate(profile: Profile | null): Promise<void>;
  /** Practice at the saved speed.
   *
   * Called on the way back from the calibration wizard, which can change it.
   * A recording already on screen keeps its own — the speed there is what the
   * take is graded against and changing it would re-grade somebody's work
   * behind their back — so this only moves a session that has nothing
   * recorded in it yet. */
  adoptSavedSpeed(): void;
  /** Throw the recording away and stay here, ready to make another.
   *
   * Not the same as `clear`, which leaves the review entirely. This keeps the
   * session — the message you are practicing, the speeds, the pacing cursor —
   * and drops only what was recorded into it, which is the loop: set it up,
   * hear the target, send it, look at it, wipe it, send it again. */
  reset(overrides?: Partial<ReviewSettings>): void;
  clear(): void;
  /** The kept runs with these ids, in this order, for `show`. One the browser
   *  no longer has is left out. */
  fetch(ids: readonly string[]): Promise<LoadedTake[]>;
  /** Replace the session with these runs, at these settings. */
  show(runs: readonly LoadedTake[], selected: number, overrides: Partial<ReviewSettings>): void;
  /** While a playlist is on the page, the passes are its drill's and are not
   *  saved as yours. With `speed`, nor is the speed. Null: all yours again. */
  borrow(what: { speed: boolean } | null): void;
  /** A run on the page that the browser did not keep. It goes on a reload. */
  unsaved: boolean;
}

/** Settings worth remembering between recordings.
 *
 * The speed and the intended message belong to a take; the tolerance, the
 * listening level and which view you prefer are about you, and having to set
 * them again after every recording would be the most annoying thing about the
 * app. */
function restorePrefs(base: ReviewSettings): ReviewSettings {
  const p = loadPrefs();
  return {
    ...base,
    ...(loadSpeed() ?? {}),
    tolerance: p.tolerance ?? base.tolerance,
    gainDb: p.gainDb ?? base.gainDb,
    times: p.times ?? base.times,
    collapseRests: p.collapseRests ?? base.collapseRests,
    paceCursor: p.paceCursor ?? base.paceCursor,
    paceLeadSec: p.paceLeadSec ?? base.paceLeadSec,
    breakSec: p.breakSec ?? base.breakSec,
    paceAbsolute: p.paceAbsolute ?? base.paceAbsolute,
    charMarkers: p.charMarkers ?? base.charMarkers,
    runScores: p.runScores ?? base.runScores,
    advancedGrading: p.advancedGrading ?? base.advancedGrading,
    ignoreConstruction: p.ignoreConstruction ?? base.ignoreConstruction,
    showDownloads: p.showDownloads ?? base.showDownloads,
    showHints: p.showHints ?? base.showHints,
    showChartControls: p.showChartControls ?? base.showChartControls,
    showRuns: p.showRuns ?? base.showRuns,
    captionAll: p.captionAll ?? base.captionAll,
    letterSize: p.letterSize ?? base.letterSize,
    zenMode: p.zenMode ?? base.zenMode,
    plainFollow: p.plainFollow ?? base.plainFollow,
    plainGrading: p.plainGrading ?? base.plainGrading,
    zenProgress: p.zenProgress ?? base.zenProgress,
    zenGrading: p.zenGrading ?? base.zenGrading,
    runSort: (p.runSort as ReviewSettings["runSort"]) ?? base.runSort,
    view: (p.view as ReviewSettings["view"]) ?? base.view,
    ppu: p.ppu ?? base.ppu,
  };
}

/** The settings that belong to the person rather than to a take. Every take
 *  opens with these as they are, whatever was saved with it. */
function personal(prev: ReviewSettings) {
  return {
    tolerance: prev.tolerance,
    gainDb: prev.gainDb,
    times: prev.times,
    collapseRests: prev.collapseRests,
    paceCursor: prev.paceCursor,
    paceLeadSec: prev.paceLeadSec,
    breakSec: prev.breakSec,
    paceAbsolute: prev.paceAbsolute,
    charMarkers: prev.charMarkers,
    runScores: prev.runScores,
    advancedGrading: prev.advancedGrading,
    ignoreConstruction: prev.ignoreConstruction,
    showDownloads: prev.showDownloads,
    showHints: prev.showHints,
    showChartControls: prev.showChartControls,
    showRuns: prev.showRuns,
    captionAll: prev.captionAll,
    letterSize: prev.letterSize,
    zenMode: prev.zenMode,
    plainFollow: prev.plainFollow,
    plainGrading: prev.plainGrading,
    zenProgress: prev.zenProgress,
    zenGrading: prev.zenGrading,
    runSort: prev.runSort,
    view: prev.view,
  } satisfies Partial<ReviewSettings>;
}

/** The settings a freshly loaded take should open at: its own defaults, but
 *  keeping the preferences that belong to the person rather than the take. */
function openingSettings(take: Take, prev: ReviewSettings): ReviewSettings {
  const own = defaultSettings(take);
  return {
    ...own,
    /* The message being practiced is one of those, and it outlives every
       attempt at it. A take falls back to its own decode when nothing was
       declared — which is the right answer for the first thing you open, and
       the wrong one for everything after: record against a message already in
       the box and the box would be rewritten with whatever came out, so the
       attempt would be graded against itself and score a meaningless hundred
       percent.

       Only ever filled in, never replaced. Whatever put it there — typed on
       the landing screen, set in the New session dialog, or decoded off the
       first recording when the box was empty — is what the session is about
       until somebody says otherwise. */
    expected: prev.expected || own.expected,
    ...personal(prev),
  };
}

/** The speed before you set one. */
export const DEFAULT_SPEED = { charWpm: 25, farnsworthWpm: 25 } as const;

/** A take out of storage. Its samples stay in its audio until they are read. */
const stored = (take: Take, audio: ArrayBuffer): LoadedTake => ({
  take,
  clip: { samples: new Float32Array(0), rate: take.rate, peak: take.peak },
  data: audio,
});

export function useTake(): TakeState {
  /* A session is several attempts at one message, so what is held is a list.
   * `loaded` is whichever of them is being read in detail — everything below
   * the chart is about one attempt, and the list is what the chart draws. */
  const [runs, setRuns] = useState<LoadedTake[]>([]);
  const [selected, setSelected] = useState(0);
  const loaded = runs[selected] ?? runs[runs.length - 1] ?? null;
  const [settings, setSettingsRaw] = useState<ReviewSettings>(() =>
    restorePrefs({
      ...DEFAULT_SPEED,
      tolerance: 0.3,
      expected: "",
      times: 1,
      collapseRests: true,
      paceCursor: false,
      paceLeadSec: PACE_LEAD_DEFAULT_SEC,
      breakSec: BREAK_DEFAULT_SEC,
      paceAbsolute: true,
      charMarkers: false,
      /* On, because it is what a stack is for: several attempts side by side
         and which went better readable without clicking through them. */
      runScores: true,
      /* On until turned off. A hint nobody has seen cannot be asked for, and
         the tables are the answer to "why" — which is the next question after
         a score you did not like. */
      advancedGrading: true,
      /* On: most people practicing will be on a keyer, which forms each
         character itself, so its dits and dahs are not theirs to grade. */
      ignoreConstruction: true,
      showDownloads: false,
      showHints: true,
      showChartControls: true,
      showRuns: "all",
      /* Off. One row of text is a caption; six is a wall, and the rows under
         it are the thing being compared. */
      captionAll: false,
      letterSize: "medium",
      zenMode: false,
      plainFollow: true,
      plainGrading: true,
      zenProgress: true,
      zenGrading: false,
      runSort: "oldest",
      gainDb: 0,
      view: "per-char",
      ppu: 12,
    }),
  );

  const runsRef = useRef(runs);
  runsRef.current = runs;

  /* Written from one place rather than from each of load, drop, select, reset
     and recalibrate. Those are five chances to forget, and forgetting shows up
     as a reload quietly losing an attempt — which looks like the recording
     failed rather than like the bookkeeping did. */
  useEffect(() => {
    const ids = runs.filter((r) => !isBlankTake(r.take)).map((r) => r.take.id);
    /* Only ever written, never cleared from here. On the first render there is
       nothing loaded yet — and this effect runs before the one that restores a
       session, so clearing on an empty list would wipe the thing we are about
       to come back to, every single reload. Forgetting a session is Clear's
       job, and it says so explicitly. */
    if (ids.length === 0) return;
    rememberSession(ids, Math.min(selected, ids.length - 1));
  }, [runs, selected]);

  /** Start a session over with one attempt in it. */
  const showOnly = useCallback((entry: LoadedTake) => {
    setRuns([entry]);
    setSelected(0);
    runsRef.current = [entry];
  }, []);

  /* Read by the callbacks below, which are deliberately stable: a settings
     change must not rebuild `load`, or every consumer of it re-renders on
     every slider frame. */
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const takeIdRef = useRef<string | null>(null);
  const loadedRef = useRef<LoadedTake | null>(null);
  useEffect(() => {
    takeIdRef.current = loaded?.take.id ?? null;
    loadedRef.current = loaded;
  }, [loaded]);

  // Persisting on every slider frame would write to localStorage sixty times a
  // second; the trailing edge is the only one that matters.
  const persistTimer = useRef<number | null>(null);
  /* Set by any change to a speed since the last save. A take opens at its own
     speed without saving it, so a speed reaches the shared pair only when
     somebody sets it. */
  const speedDirty = useRef(false);
  const borrowed = useRef<{ speed: boolean } | null>(null);
  const borrow = useCallback((what: { speed: boolean } | null) => {
    // A speed set a moment ago is saved now, before another one is on show.
    if (speedDirty.current) {
      saveSpeed(settingsRef.current.charWpm, settingsRef.current.farnsworthWpm);
      speedDirty.current = false;
    }
    borrowed.current = what;
  }, []);
  const persist = useCallback((next: ReviewSettings, speed: boolean) => {
    if (persistTimer.current !== null) window.clearTimeout(persistTimer.current);
    // As the change was made: another drill may be open once it is saved.
    const id = takeIdRef.current;
    const theirs = borrowed.current;
    speedDirty.current ||= speed && !theirs?.speed;
    persistTimer.current = window.setTimeout(() => {
      if (speedDirty.current) {
        saveSpeed(next.charWpm, next.farnsworthWpm);
        speedDirty.current = false;
      }
      savePrefs({
        ...loadPrefs(),
        tolerance: next.tolerance,
        gainDb: next.gainDb,
        ...(theirs ? {} : { times: next.times }),
        collapseRests: next.collapseRests,
        paceCursor: next.paceCursor,
        paceLeadSec: next.paceLeadSec,
        breakSec: next.breakSec,
        paceAbsolute: next.paceAbsolute,
        charMarkers: next.charMarkers,
        runScores: next.runScores,
        advancedGrading: next.advancedGrading,
        ignoreConstruction: next.ignoreConstruction,
        showDownloads: next.showDownloads,
        showHints: next.showHints,
        showChartControls: next.showChartControls,
        showRuns: next.showRuns,
        captionAll: next.captionAll,
        letterSize: next.letterSize,
        zenMode: next.zenMode,
        plainFollow: next.plainFollow,
        plainGrading: next.plainGrading,
        zenProgress: next.zenProgress,
        zenGrading: next.zenGrading,
        runSort: next.runSort,
        view: next.view,
        ppu: next.ppu,
      });
      // The rest of the settings belong to the take, so they ride along with
      // it rather than becoming preferences for every future recording.
      if (id) void rememberSettings(id, next);
    }, 400);
  }, []);

  const setSettings = useCallback(
    (patch: Partial<ReviewSettings>) => {
      setSettingsRaw((prev) => {
        const next = { ...prev, ...patch };
        // Overall speed can never exceed character speed; dragging one drags
        // the other rather than letting the pair go invalid.
        if (next.farnsworthWpm > next.charWpm) next.farnsworthWpm = next.charWpm;
        persist(next, "charWpm" in patch || "farnsworthWpm" in patch);
        return next;
      });
    },
    [persist],
  );

  /* Moved on by everything that replaces the session. A take still being read
     when that happens belongs to a session that is gone, and is dropped. */
  const generation = useRef(0);

  const load = useCallback(
    async (clip: AudioClip, options: AnalyzeOptions, data: ArrayBuffer | null = null) => {
      /* What this attempt was aimed at.
       *
       * A session declares its speeds — in the New session dialog, or on the
       * controls — and every microphone take in it is an attempt to hit them.
       * Left unsaid, `analyzeClip` falls back to the speed it MEASURES off the
       * recording, which then flows back into the settings through
       * `openingSettings`: declare 25 over 12, send at 26 over 14, and the
       * targets quietly become 26 and 14. The reading "wpm overall (target N)"
       * is then comparing you against yourself, which can never be wrong and
       * so can never be useful.
       *
       * A file is the exception and keeps inferring. It was made somewhere
       * else, possibly by somebody else, and nobody declared anything about
       * it. */
      const aimed: AnalyzeOptions =
        isLiveSource(options.source) && options.targetWpm === undefined
          ? {
              ...options,
              targetWpm: settingsRef.current.charWpm,
              targetFarnsworth: settingsRef.current.farnsworthWpm,
            }
          : options;
      const started = generation.current;
      const { take, clip: analyzed } = await readTake(clip, aimed);
      if (generation.current !== started) return;
      const entry: LoadedTake = { take, clip: analyzed, data };
      /* The first attempt establishes what the session is about; later ones
         join it. So only the first sets the speed and the intended message —
         letting run 2 do that would replace the target halfway through a
         session with whatever that run happened to be recorded against, and
         re-grade everything already on screen. */
      const first = runsRef.current.filter((r) => !isBlankTake(r.take)).length === 0;
      const next = first ? openingSettings(take, settingsRef.current) : settingsRef.current;

      const stacked = first ? [entry] : [...runsRef.current, entry];
      setRuns(stacked);
      runsRef.current = stacked;
      setSelected(stacked.length - 1);
      loadedRef.current = entry;
      takeIdRef.current = take.id;
      setSettingsRaw(next);

      /* A file keeps its own bytes; a microphone take has none until they are
         encoded, and storing one means encoding it now rather than at download
         time. Trimmed, because `analyzed` is what every time in the take is
         measured against — storing the untrimmed original would shift the
         whole chart by the lead on reload. */
      const audio = data
        ? new Blob([data])
        : encodeWav(analyzed.samples, analyzed.rate);
      void rememberTake({ take, audio, settings: next }).then((kept) => {
        if (!kept) setLost((prev) => new Map(prev).set(take.id, entry));
      });
    },
    [],
  );

  /* Runs the browser did not keep. Held here, so a playlist can still come
     back to one until the page is reloaded. */
  const [lost, setLost] = useState<ReadonlyMap<string, LoadedTake>>(new Map());
  const lostRef = useRef(lost);
  lostRef.current = lost;

  const fetch = useCallback(async (ids: readonly string[]): Promise<LoadedTake[]> => {
    const kept = new Map(
      await Promise.all(
        (await recallTakes(ids.filter((id) => !lostRef.current.has(id)))).map(
          async (e) => [e.take.id, stored(e.take, await e.audio.arrayBuffer())] as const,
        ),
      ),
    );
    return ids.flatMap((id) => lostRef.current.get(id) ?? kept.get(id) ?? []);
  }, []);

  const show = useCallback(
    (lanes: readonly LoadedTake[], at: number, overrides: Partial<ReviewSettings>) => {
      if (lanes.length === 0) return;
      generation.current++;
      const pick = Math.min(Math.max(at, 0), lanes.length - 1);
      setRuns([...lanes]);
      runsRef.current = [...lanes];
      setSelected(pick);
      loadedRef.current = lanes[pick]!;
      takeIdRef.current = lanes[pick]!.take.id;
      const next = { ...settingsRef.current, ...overrides };
      settingsRef.current = next;
      setSettingsRaw(next);
    },
    [],
  );

  const adopt = useCallback(
    (take: Take, audio: ArrayBuffer, options: AdoptOptions = {}) => {
      generation.current++;
      // No DSP here: the segments arrived already measured. Everything from the
      // grading onward is the same code path a browser recording takes, which is
      // the point of shipping the take raw rather than pre-graded.
      const entry: LoadedTake = {
        take,
        clip: { samples: new Float32Array(0), rate: take.rate, peak: take.peak },
        data: audio,
      };
      showOnly(entry);
      loadedRef.current = entry;
      takeIdRef.current = take.id;
      const next = options.settings ?? openingSettings(take, settingsRef.current);
      setSettingsRaw(next);
      if (options.remember !== false) {
        void rememberTake({ take, audio: new Blob([audio]), settings: next });
      }
    },
    [],
  );

  const rereadOne = useCallback(
    async (entry: LoadedTake, profile: Profile | null): Promise<LoadedTake> => {
      // A session waiting for its first recording. No audio, nothing to read.
      if (isBlankTake(entry.take)) return entry;
      const take = entry.take;
      /* A file is never corrected, wherever the request came from. It was made
         somewhere else — possibly by somebody else, possibly through a loopback
         with nothing in the path at all — and applying this machine's
         calibration to it would quietly alter numbers that were already
         measured. Decided per run, because a session can hold a file. */
      const applied = profileForSource(profile, take.source === MIC_SOURCE);

      /* Coming back from a reload there are no samples in memory, only the wav
         that was stored. It decodes to the same audio the take was measured
         from, because what gets stored is the trimmed clip. */
      const clip: AudioClip = entry.clip.samples.length
        ? entry.clip
        : await decodeAudioFile(entry.data!.slice(0));

      const { take: next } = analyzeClip(clip, {
        source: take.source,
        expected: take.expected,
        expectedSource: take.expectedSource,
        // Not re-detected: the tone did not change, and letting it wander would
        // make this a different measurement rather than the same one under a
        // different calibration.
        toneHz: take.toneHz,
        ...(take.target.explicit
          ? { targetWpm: take.target.charWpm, targetFarnsworth: take.target.farnsworthWpm }
          : {}),
        // Already trimmed when it was first analyzed; trimming again would move
        // every time in the take by whatever it found.
        trim: false,
        now: take.recordedAt,
        id: take.id,
        profile: applied,
      });

      /* And the same settings. Zoom, tolerance, speeds and intended text belong
         to the person looking, not to the analysis, and resetting them here
         would punish exactly the comparison this exists for. */
      const audio = entry.data
        ? new Blob([entry.data])
        : encodeWav(clip.samples, clip.rate);
      void rememberTake({ take: next, audio, settings: settingsRef.current });

      // Same recording, same identity — not a new entry in the history each
      // time somebody tries a different profile.
      return { take: next, clip: entry.clip, data: entry.data };
    },
    [],
  );

  const recalibrate = useCallback(
    async (profile: Profile | null) => {
      const before = runsRef.current;
      if (before.length === 0) return;
      const reread = await Promise.all(before.map((e) => rereadOne(e, profile)));

      /* Matched by id rather than swapped in wholesale. Reading a session again
         is the slowest thing on this screen, and a recording that finished
         while it ran would be dropped by an array captured before it existed. */
      const byId = new Map(reread.map((r) => [r.take.id, r] as const));
      setRuns((prev) => {
        const out = prev.map((r) => byId.get(r.take.id) ?? r);
        runsRef.current = out;
        return out;
      });
    },
    [rereadOne],
  );

  const adoptSession = useCallback(
    (entries: readonly StoredRun[], at: number) => {
      if (entries.length === 0) return;
      generation.current++;
      const lanes = entries.map((e) => stored(e.take, e.audio));
      const pick = Math.min(Math.max(at, 0), lanes.length - 1);
      setRuns(lanes);
      runsRef.current = lanes;
      setSelected(pick);
      loadedRef.current = lanes[pick]!;
      takeIdRef.current = lanes[pick]!.take.id;

      /* The session's own settings come from the attempt being read, and
         failing that the last recorded: the intended message, and the speed
         its attempts are graded at. The person's settings come from the
         preferences. A snapshot saved with a take can be older than they are,
         and lacks any setting added since. */
      const kept = entries[pick]?.settings ?? entries[entries.length - 1]?.settings;
      const next = {
        ...(kept ?? openingSettings(lanes[pick]!.take, settingsRef.current)),
        ...personal(settingsRef.current),
      };
      settingsRef.current = next;
      setSettingsRaw(next);
    },
    [],
  );

  const adoptSavedSpeed = useCallback(() => {
    const speed = loadSpeed();
    if (!speed) return;
    const take = loadedRef.current?.take;
    if (take && !isBlankTake(take)) return;
    setSettings(speed);
  }, [setSettings]);

  const reset = useCallback((overrides: Partial<ReviewSettings> = {}) => {
    /* Overrides, because this is reached from two places that know different
       things. From the review it keeps the session exactly as it is; from the
       landing screen there is no session yet and the message being practiced
       lives up in the app, not in settings that have never been used. */
    generation.current++;
    const s = { ...settingsRef.current, ...overrides };
    if (s.farnsworthWpm > s.charWpm) s.farnsworthWpm = s.charWpm;
    const take = blankTake({
      expected: s.expected || null,
      expectedSource: s.expected ? "what you said you'd send" : null,
      charWpm: s.charWpm,
      farnsworthWpm: s.farnsworthWpm,
      ...(loadedRef.current ? { toneHz: loadedRef.current.take.toneHz } : {}),
    });
    const entry: LoadedTake = {
      take,
      clip: { samples: new Float32Array(0), rate: take.rate, peak: 0 },
      data: null,
    };
    showOnly(entry);
    loadedRef.current = entry;
    takeIdRef.current = null;
    settingsRef.current = s;
    setSettingsRaw(s);
    /* No take to come back to, since there is nothing in it. But the screen
       is: a reload while practicing opens practice again, not the landing
       screen. */
    forgetCurrentTake();
    rememberPracticing(true);
  }, []);

  const clear = useCallback(() => {
    generation.current++;
    setRuns([]);
    setSelected(0);
    runsRef.current = [];
    takeIdRef.current = null;
    // The recording stays in storage — leaving the review is not throwing it
    // away — but a reload should now land on the landing screen, because that
    // is where this click put you.
    forgetCurrentTake();
    rememberPracticing(false);
  }, []);

  /* Every attempt, graded against the same target at the same settings.
   *
   * One review each rather than one review of several takes: a Review pairs
   * one decode against one target, and that is exactly what a run is. What
   * they share is the target, which comes out of the settings — so changing a
   * speed or fixing a typo in the message re-grades the whole session at once,
   * which is what keeps the rows comparable. */
  const reviews = useMemo(
    () => runs.map((r) => reviewTake(r.take, settings)),
    [runs, settings],
  );
  const review = reviews[selected] ?? reviews[reviews.length - 1] ?? null;

  const selectRun = useCallback((i: number) => {
    setSelected((prev) => (i >= 0 && i < runsRef.current.length ? i : prev));
  }, []);

  /* Dropping the only run leaves an empty session at the same settings, ready
     for the next attempt, rather than leaving the review. */
  const dropRun = useCallback((i: number) => {
    const rest = runsRef.current.filter((_, k) => k !== i);
    if (rest.length === 0) {
      reset();
      return;
    }
    runsRef.current = rest;
    setRuns(rest);
    // Land on the attempt that took its place, or the last one if it was.
    setSelected((prev) => Math.max(0, Math.min(prev > i ? prev - 1 : prev, rest.length - 1)));
  }, [reset]);

  return {
    loaded,
    adoptSession,
    runs,
    selected,
    reviews,
    selectRun,
    dropRun,
    settings,
    review,
    setSettings,
    load,
    adopt,
    recalibrate,
    adoptSavedSpeed,
    reset,
    clear,
    fetch,
    show,
    borrow,
    unsaved: runs.some((r) => lost.has(r.take.id)),
  };
}
