/* The review: header, controls, chart, downloads, report.
 *
 * This is where the imperative parts (audio, canvas) meet the declarative ones.
 * The rule that keeps it manageable: React owns the settings and the focus, the
 * player owns the transport, the chart owns the viewport, and none of them
 * reaches into another's state. The playhead is the one thing that crosses —
 * the player produces it and the chart consumes it — and it goes through a ref
 * rather than through state, because sixty re-renders a second to move one line
 * would make everything else stutter.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPlayer, type PlaySide, type Player } from "@/audio/player";
import { encodeWav } from "@/audio/wav";
import { usage } from "@/io/usage";
import { buildJsonReport } from "@/io/report";
import { contextWindow, type Focus } from "@/render/focus";
import { PACED_STOP_AFTER_SEC, PLAY_PAD } from "@/render/geometry";
import { rangeSide, rangeTimes, type CharRange } from "@/render/layout";
import { calibrationOf, profileForSource, type Profile } from "@/io/profiles";
import type { Review, ReviewSettings } from "@/types";
import type { AudioClip } from "@/types";
import { ChartView, type ChartHandle } from "./Chart";
import {
  Controls,
  MicrophoneSection,
  ModeOptions,
  Section,
  SendSettings,
  SendSound,
  SpeedSliders,
  ToleranceSlider,
  ViewControls,
  fitSpeed,
} from "./Controls";
import { DownloadItem, MenuHeading, OpenFileItem, QuickChip } from "./Toolbar";
import { ShareItem, showsSend } from "./Share";
import { useAdapterSpeed } from "./useAdapter";
import { modalOpen } from "./Modal";
import { oneKeysOn } from "./oneKeys";
import { ACCEPTED } from "@/capture/file";
import { OPEN_FILE_CLOSED, OPEN_FILE_HELP, OPEN_FILE_PLAYLIST } from "./copy";
import { fmtGain, fmtSpeed, fmtTolerance } from "./format";
import { MicChip } from "./SettingsDrawer";
import type { KeyGroup } from "./Help";
import { ZenMode } from "./ZenMode";
import { pacedEnd, pacedStart, recordLimit } from "./pacing";
import { RECORD_MODES, modeOf, modePatch } from "./mode";
import { FollowSending } from "./FollowSending";
import { ModeSwitch, RecordBar, asksForMic } from "./Record";
import { Report } from "./Report";
import { Scores } from "./Scores";
import { SpeedChip } from "./kit/chips";
import { PageFrame } from "./kit/PageFrame";
import type { Page } from "./PageSwitch";
import { ADAPTER_SOURCE, MIC_SOURCE, MORSERINO_SOURCE, blankTake, isBlankTake, isKeyedSource, isLiveSource } from "@/io/take";
import { reviewTake, speedsFor } from "@/timing";
import { useAdapter } from "./useAdapter";
import { recentCount, runOrder } from "./runOrder";
import { NewSession } from "./NewSession";
import type { UnsetNotes } from "./SlotMenu";
import { downloadStem } from "./format";
import { useRecorder } from "./useRecorder";
import type { LoadedTake } from "./useTake";
import type { PlaylistHandle } from "./usePlaylist";
import { hasRuns, nextAt } from "@/playlist/playlist";
import { AtGoalSetting, Count, PlaylistDialog, PlaylistMenu, Say, SendPlaylist, ZenPlaylist, type PlaylistAsk } from "./SendPlaylist";

export interface ReviewScreenProps {
  /** The session was brought back by a reload. Its zoom is the one it was
   *  left at, so the chart keeps it rather than fitting on opening. */
  restored?: boolean;
  loaded: LoadedTake;
  review: Review;
  /** Every attempt in this session, oldest first, all against one target. */
  stack: readonly Review[];
  selected: number;
  onSelectRun(i: number): void;
  /** Throw away one attempt and keep the rest. */
  onDropRun(i: number): void;
  settings: ReviewSettings;
  onChange(patch: Partial<ReviewSettings>): void;
  /* Recording again without leaving: having just seen where your spacing
     drifted, the next thing you want is another go at the same text, with the
     speeds and tolerance you have already dialed in still set. */
  onAudio(
    clip: AudioClip,
    source: string,
    fromMic: boolean,
    data: ArrayBuffer | null,
  ): void | Promise<void>;
  onError(message: string): void;
  deviceId: string | undefined;
  /** Saved calibrations, which one is in use, and how to change it.
   *
   * Changing it does two things and both are wanted: it becomes the
   * calibration the next recording is made under, and every recording already
   * in the session is read again through it. */
  profiles: readonly Profile[];
  profileId: string | undefined;
  onProfileChange(id: string | undefined): Promise<void> | void;
  onDeviceChange(id: string | undefined): void;
  /** Into the calibration wizard, and back here afterwards. */
  onCalibrate(): void;
  /** Into the configuration screen at the user's details. */
  onConfigureUser?(): void;
  /** A paste into the message left notes such as "(your call)" with no
   *  value, or null when it left none. */
  onUnsetNotes?(unset: UnsetNotes | null): void;
  /** Drop every run, clear the message and send it once. Stay here. */
  onClear(): void;
  /** Drop every run and keep the message — see useTake.reset. */
  onClearRuns(): void;
  /** Open a recording from disk — the same path a dropped file takes. */
  onFile(file: File): void;
  /** Start over at a new message and a new speed. */
  onNewSession(next: {
    expected: string;
    charWpm: number;
    farnsworthWpm: number;
    times: number;
  }): void;
  onBack(): void;
  /** Open the other page. Absent, the header has no page switch. */
  onPage?: ((page: Page) => void) | undefined;
  /** The playlist on the page, or the one left part way. */
  playlist: PlaylistHandle;
}

/** What the Send page is for and how its chart works, in Help. */
const SEND_GUIDE = (
  <>
    <p>Send a message and see how you sent it. Each run is drawn against the target: every dit, dah and gap.</p>
    <ul>
      <li>Set the message, then press Record and key it. Stop and review when you finish.</li>
      <li>Key into your microphone, or connect a Vail adapter in Settings, under Input.</li>
      <li>Click a character to hear it, or a gap to hear what it separates.</li>
      <li>Click a run&rsquo;s name to pick it up; its play button plays it.</li>
      <li>Click the ruler to seek. Drag it to pick a range to play.</li>
      <li>Scroll to zoom. Drag, or scroll with Shift, to pan. The view follows playback.</li>
      <li>Use these speeds sets the target speeds to the ones a run was sent at.</li>
      <li>Pick a playlist to send several drills in order. Send each drill until you reach its goal, then go on.</li>
    </ul>
  </>
);

/** Every key on the Send page, in Help. */
const SEND_KEYS: readonly KeyGroup[] = [
  {
    heading: "Recording",
    rows: [
      { keys: [["R"]], does: "Record, or start a recording over" },
      { keys: [["Enter"]], does: "Finish the recording and review it" },
      { keys: [["Esc"]], does: "Cancel the recording" },
    ],
  },
  {
    heading: "Playing",
    rows: [
      { keys: [["Space"]], does: "Play the run on show, or the range; again to stop" },
      { keys: [["T"]], does: "Play the target; again to stop" },
      { keys: [["N"], ["P"]], does: "Play the next or the previous run" },
      { keys: [["L"]], does: "Loop on or off" },
      { keys: [["Esc"]], does: "Stop playing, then clear the range" },
    ],
  },
  {
    heading: "The chart",
    rows: [{ keys: [["Home"], ["End"]], does: "Go to the start or the end of the chart" }],
  },
];

/** Controls that space activates. With one of these focused, space presses it
 *  and the transport leaves the key alone. */
const SPACE_OWNERS =
  'button, a[href], summary, [contenteditable=""], [contenteditable="true"], ' +
  '[role="button"], [role="checkbox"], [role="switch"], [role="radio"], ' +
  '[role="menuitem"], [role="tab"], [role="option"]';

function ownsSpace(el: HTMLElement | null): boolean {
  return el !== null && el instanceof Element && el.matches(SPACE_OWNERS);
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ReviewScreen({
  restored = false,
  loaded,
  review,
  stack,
  selected,
  onSelectRun,
  onDropRun,
  settings,
  onChange,
  onAudio,
  onError,
  onConfigureUser,
  onUnsetNotes,
  deviceId,
  profiles,
  profileId,
  onProfileChange,
  onDeviceChange,
  onCalibrate,
  onClear,
  onClearRuns,
  onFile,
  onNewSession,
  onBack,
  onPage,
  playlist,
}: ReviewScreenProps): React.ReactElement {
  /* Declared before the recorder because the recorder's R key is turned off
     while the dialog is up: a key that starts a recording behind an open
     dialog answers a question nobody asked. */
  const [starting, setStarting] = useState(false);
  /* A drill picked while the session has runs in it: the New session dialog
     opens with its text, so the runs are not cleared without asking. */
  const [startWith, setStartWith] = useState<string | null>(null);
  const [playing, setPlaying] = useState<PlaySide | null>(null);
  const [status, setStatus] = useState("");
  // The playhead moves every frame. Routing it through state would re-render
  // the whole screen sixty times a second; the chart takes it directly.
  const [playhead, setPlayhead] = useState<{ t: number; side: PlaySide } | null>(null);

  /* Loop repeats what a track's play control started: the range, or the
     whole track. The player is made once, so it reaches the latest of these
     through refs. */
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const looping = useRef<PlaySide | null>(null);
  const restart = useRef<(side: PlaySide) => void>(() => {});

  const playerRef = useRef<Player | null>(null);
  if (!playerRef.current) {
    playerRef.current = createPlayer({
      onProgress: (t, side) => {
        setPlayhead({ t, side });
      },
      onEnded: (reason) => {
        setPlaying(null);
        setPlayhead(null);
        const side = looping.current;
        if (reason === "done" && loopRef.current && side) restart.current(side);
      },
      onError: setStatus,
    });
  }
  const player = playerRef.current;

  useEffect(() => () => player.destroy(), [player]);
  const [ask, setAsk] = useState<PlaylistAsk | null>(null);
  /* A link to the page's settings leaves a playlist's drill out of it. */
  const listed = playlist.open;
  useEffect(
    () => showsSend(listed ? { ...settings, expected: undefined, times: undefined } : settings),
    [settings, listed],
  );
  useEffect(() => usage.zen(settings.zenMode), [settings.zenMode]);
  useEffect(() => () => showsSend(null), []);
  // A session opened keeps its own speed without saving it. The Vail adapter
  // keys at the speed the page shows.
  useAdapterSpeed(settings.charWpm);
  const stop = useCallback(() => player.stop(), [player]);

  const maxSeconds = useMemo(() => recordLimit(settings) ?? undefined, [settings]);
  const rec = useRecorder({
    deviceId,
    maxSeconds,
    adapter: true,
    onClip: useCallback(
      (clip: AudioClip, source: string) => onAudio(clip, source, true, null),
      [onAudio],
    ),
    onError,
    startKey: !starting && !playlist.done && !playlist.opening,
    /* Playback and recording cannot both have the room. Through a loopback
       device a playing target is recorded literally; through speakers it
       arrives a moment later and grades as your sending. The transport is
       already barred from starting during a take — this is the other half of
       the same rule. */
    onStart: useCallback(() => {
      stop();
      playlist.stopCount();
    }, [stop, playlist.stopCount]),
  });

  /* The next drill is on the page, and its recording starts by itself. In an
     effect, so the recorder is this render's, with this drill's length. */
  const { wantsRecord, recordStarting, recordStarted, stopCount } = playlist;
  useEffect(() => {
    if (!wantsRecord) return;
    recordStarting();
    void rec.start().finally(recordStarted);
    // `rec` is a fresh object every render; this one's is the one to start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsRecord]);

  /* Anything you do stops the count: a click, or a key. The strip's own
     buttons say what they do to it. */
  const counting = playlist.left !== null || playlist.againLeft !== null;
  useEffect(() => {
    if (!counting) return;
    const click = (ev: Event) => {
      if (!(ev.target as Element | null)?.closest?.("[data-keepcount]")) stopCount();
    };
    const key = (ev: KeyboardEvent) => {
      if (["Shift", "Control", "Alt", "Meta", "Tab", "Enter"].includes(ev.key)) return;
      if (ev.key === " " && (ev.target as Element | null)?.closest?.("[data-keepcount]")) return;
      stopCount();
    };
    document.addEventListener("pointerdown", click, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", click, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [counting, stopCount]);
  // Leaving the page stops it too.
  useEffect(() => stopCount, [stopCount]);
  const [focus, setFocus] = useState<Focus | null>(null);
  /* Nothing recorded into this session yet. The target half of the review
     works without one — that is the point of it — but everything that reads
     the recording has to say so rather than act on an empty one. */
  const blank = isBlankTake(loaded.take);

  /* What the chart shows while a recording is running: the target, the cursor,
     and one empty row for what is arriving.
     
     The rest of the session comes off. With a paddle in your hand the earlier
     attempts are not something you can act on — they are just rows between
     your eye and the cursor, and the cursor is the only thing on the chart
     that is about the next second. They come back the moment you stop, with
     the new attempt among them.
     
     A blank take rather than an empty list, so the row is there to be filled
     rather than appearing from nowhere when the take lands. */
  const recording = rec.recorder !== null;
  /* The calibration a take being recorded is read through: the one chosen,
     since a recording comes from the microphone. Live progress reads it the
     same way, so what it colors is what the review will grade. */
  const liveCalibration = useMemo(() => {
    const profile = profileForSource(profiles.find((p) => p.id === profileId) ?? null, !rec.keyed);
    return profile ? calibrationOf(profile) : null;
  }, [profiles, profileId, rec.keyed]);
  // And at the speeds the review grades a recording from there at.
  const { device } = useAdapter();
  const liveSpeeds = speedsFor(!rec.keyed ? MIC_SOURCE : device === "morserino" ? MORSERINO_SOURCE : ADAPTER_SOURCE, settings);
  const incoming = useMemo(
    () =>
      reviewTake(
        blankTake({
          expected: settings.expected || null,
          charWpm: settings.charWpm,
          farnsworthWpm: settings.farnsworthWpm,
          toneHz: loaded.take.toneHz,
        }),
        settings,
      ),
    [settings, loaded.take.toneHz],
  );
  /* A tail of the session rather than all of it, asked for rather than
     imposed: the last one while you are still going, the last few while you
     are checking whether a change is holding. */
  const want = recording ? null : recentCount(settings.showRuns);
  const from = want === null ? 0 : Math.max(stack.length - want, 0);
  const shown = recording ? [incoming] : stack.slice(from);
  /* Clamped into the window rather than left outside it. The effect below
     moves the selection in, and until it has run the chart would be asked to
     caption a row it is not drawing — onto the newest, which is both where
     that effect takes it and what the window is anchored on. */
  const inWindow = !recording && selected >= from;
  const shownAt = inWindow ? selected - from : shown.length - 1;
  /* Where each attempt's row goes, as positions within what is drawn. The
     sort applies to the window rather than choosing it: which attempts you
     are looking at and what order they sit in are two questions, and a Sort
     control that did nothing while a window was in force would be a control
     that lies. */
  const order = useMemo(
    () => runOrder(shown, settings.runSort),
    [shown, settings.runSort],
  );

  /* And the rest of the page reads an attempt the chart is drawing.
     Everything below the chart is about the selected run, so showing a window
     that does not contain it would be two answers to one question. Moving the
     selection rather than teaching each of them a second way to find its
     subject — to the newest, which is the one the window is anchored on. */
  useEffect(() => {
    if (recording || selected >= from || stack.length === 0) return;
    onSelectRun(stack.length - 1);
  }, [recording, from, selected, stack.length, onSelectRun]);
  const [rereading, setRereading] = useState(false);
  /* Seconds left of the lead-in, or null when no cursor is running. Whole
     numbers only: this is state, and updating it every frame would re-render
     the page sixty times a second to redraw the same digit. */
  const [leadLeft, setLeadLeft] = useState<number | null>(null);

  /* Re-reading is DSP over the samples, not a re-grade of the segments, so it
     costs what the pause after a recording costs rather than what a slider
     costs — once per attempt in the session. Said on screen while it
     happens. */
  const chooseProfile = useCallback(
    (id: string | undefined) => {
      setRereading(true);
      void Promise.resolve(onProfileChange(id))
        .catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)))
        .finally(() => setRereading(false));
    },
    [onError, onProfileChange],
  );
  const handle = useRef<ChartHandle>({ chart: null }).current;


  /* The pacing cursor.
   *
   * A metronome you can watch, running along the TARGET track — the row that
   * shows what the message should look like — while you send another attempt
   * at it. Spacing is the hardest part of sending to feel and the easiest to
   * see, and the chart is already right there showing where every gap ought
   * to fall.
   *
   * Driven straight into the chart rather than through React state. It moves
   * every frame, and routing that through a re-render would repaint the
   * controls, the report and both tables sixty times a second to move one
   * line. The chart owns its playhead for exactly this reason.
   *
   * The clock is the recorder's own — `elapsed()` counts captured samples, so
   * the cursor cannot drift from the recording it is pacing, which a wall
   * clock eventually would. */
  /* While a paced recording runs, the chart is a timeline to follow rather
     than a report to read.
     *
     * The per-character view packs the slots evenly so the columns line up,
     * which is the one thing you do not want under a cursor: the cursor moves
     * in real time and that axis does not, so the two disagree about how far
     * along you are. On the clock a second of silence is a second of chart,
     * and the cursor and the marks mean the same thing. Afterwards the
     * opposite is true — what you want then is the comparison, letter against
     * letter.
     *
     * Asked for rather than imposed. It moves the chart out from under you at
     * the moment you have a hand on the paddle, and whether that is worth a
     * cursor that agrees with itself is not a call this can make for somebody.
     *
     * And it puts back the view that was in force, not a view of its own
     * choosing: you may have been in overlay, and coming back to a third thing
     * is the swap happening twice.
     *
     * `onChange` is held in a ref because App rebuilds it on every render: as
     * a dependency it would tear this effect down and run its cleanup between
     * every pair of frames, which is the two views fighting rather than a view
     * being set. The view it restores is held the same way, and read at the
     * moment the recording starts — as a dependency it would make the effect
     * re-run on the change it just made. */
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const viewRef = useRef(settings.view);
  viewRef.current = settings.view;
  useEffect(() => {
    if (!rec.recorder || settings.zenMode) return;
    if (!settings.paceCursor || !settings.paceAbsolute) return;
    const was = viewRef.current;
    if (was === "absolute") return;
    onChangeRef.current({ view: "absolute" });
    return () => onChangeRef.current({ view: was });
  }, [rec.recorder, settings.paceCursor, settings.paceAbsolute, settings.zenMode]);

  /** Where the target's first character begins.
   *
   * The count-in is measured backwards from here, not from zero: what the
   * cursor has to arrive at on the beat is the first character, and on an
   * absolute axis that is not necessarily the origin. */
  const paceFrom = useMemo(() => pacedStart(review.ideal), [review.ideal]);

  useEffect(() => {
    const recorder = rec.recorder;
    const chart = handle.chart;
    const lead = settings.paceLeadSec;
    /* Zen mode bars the cursor, and says so here as well as in the panel: the
       checkbox is cleared when it is turned on, but a stored preference from
       before it existed would otherwise arm a count-in behind a sheet that has
       no beat on it. */
    const paced = !settings.zenMode && settings.paceCursor;
    if (!recorder || !paced || !chart) {
      setLeadLeft(null);
      handle.chart?.setFollow("clamped");
      handle.chart?.setLead(0);
      handle.chart?.setPlayhead(null);
      return;
    }
    /* Room for the count-in, in the chart's own time axis rather than as a
       flourish on top of it. The axis stops at the first character — anything
       earlier clamps to it — so without this the cursor would have nowhere to
       come in from and would simply appear on the beat, which is a count-in
       you cannot count along with. */
    chart.setLead(lead);
    /* Locked to the middle while pacing, so the mark you are about to make is
       in the same place every time — the content moves and the cursor does
       not, from before the first character to after the last. */
    chart.setFollow("centered");

    /* Where the schedule runs out: a moment after the target's last element,
       not after its last character's start. */
    const endsAt = pacedEnd(review.ideal, lead, PACED_STOP_AFTER_SEC);
    let stopped = false;

    let raf = 0;
    let shownLead = -1;
    const tick = () => {
      const into = recorder.elapsed();
      // Reaches the first character exactly as the lead-in runs out.
      chart.setPlayhead({ t: paceFrom - lead + into, side: "tgt" });
      const left = into >= lead ? 0 : Math.max(1, Math.ceil(lead - into));
      if (left !== shownLead) {
        shownLead = left;
        setLeadLeft(left);
      }
      /* Stop itself at the end of the message. The take's length was decided
         when the message and the speeds were, so making somebody reach for the
         mouse to say so costs a second of dead air and a hand off the paddle.
         Guarded, because this runs every frame and the recorder takes a moment
         to report that it has closed. */
      if (!stopped && endsAt !== null && into >= endsAt) {
        stopped = true;
        void rec.finish();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setLeadLeft(null);
      chart.setFollow("clamped");
      chart.setLead(0);
      chart.setPlayhead(null);
    };
    /* `rec` is left out on purpose, and it is the only thing left out.
       `useRecorder` returns a fresh object every render, so listing it would
       tear this loop down and rebuild it on every frame the level meter moves
       — losing the count-in's place and the guard that stops the recorder
       exactly once. What the loop actually needs from it is the recorder
       identity, which IS a dependency, and `finish` at the moment it fires,
       which is stable for a given recorder. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    handle,
    paceFrom,
    rec.recorder,
    review.ideal,
    settings.paceCursor,
    settings.paceLeadSec,
    settings.zenMode,
  ]);

  /* Handed as a getter rather than as a number: the Zen sheet reads the clock
     on its own frames and writes straight to the DOM, so nothing here
     re-renders ten times a second to move one digit. */
  const liveClock = useMemo(() => {
    const recorder = rec.recorder;
    return recorder ? () => recorder.elapsed() : null;
  }, [rec.recorder]);
  useEffect(() => player.setGainDb(settings.gainDb), [player, settings.gainDb]);

  /* The recording as bytes. A file keeps its own, so playback is the file
     rather than a re-encode of our decode of it; a microphone take has none, so
     one is made from the samples at the level they were captured. */
  const audioBytes = useMemo(() => {
    if (loaded.data) return loaded.data;
    const blob = encodeWav(loaded.clip.samples, loaded.clip.rate);
    return blob.arrayBuffer();
  }, [loaded]);

  /* The track the ruler seeks into: the one you were last listening to, or
     the one you picked up by its name in the gutter.
     One ruler runs over both of them, so "play from here" has no answer of
     its own — clicking along a target you are following would otherwise drop
     you back into your own recording every time. */
  const [heard, setHeard] = useState<PlaySide>("you");

  /* The target's characters picked out to play. Every run is an attempt at
     the same target, so only another target clears it. */
  const [range, setRange] = useState<CharRange | null>(null);
  useEffect(() => setRange(null), [review.ideal.text]);
  // Where the range falls on the run being read.
  const times = useMemo(() => (range ? rangeTimes(review.slots, range) : null), [range, review.slots]);
  // A run with none of the range's characters, or nothing recorded, has only
  // the target's to play.
  const rangeTrack: PlaySide = times ? rangeSide(heard, times) : heard;

  /* Nothing plays during a take. Through a loopback device it would be
     recorded; through speakers it would be graded as your sending. Every
     path to the speakers comes through these two, so the rule is kept here
     rather than at each button. */
  const playYou = useCallback(
    async (from?: number, to?: number) => {
      if (recording) return;
      setHeard("you");
      looping.current = null;
      if (playing === "you" && from === undefined) {
        player.stop();
        return;
      }
      const bytes = await audioBytes;
      setPlaying("you");
      await player.playBuffer(bytes, from, to);
    },
    [audioBytes, player, playing, recording],
  );

  const targetOptions = useMemo(
    () => ({
      peak: Math.min(loaded.take.peak || 0.5, 1),
      padSec: loaded.take.padSec,
      voice: { toneHz: loaded.take.toneHz || 600, filterQ: 3 },
    }),
    [loaded.take],
  );

  const playTarget = useCallback(
    (from?: number, to?: number) => {
      if (recording) return;
      setHeard("tgt");
      looping.current = null;
      if (playing === "tgt" && from === undefined) {
        player.stop();
        return;
      }
      setPlaying("tgt");
      player.playTarget(review.ideal, {
        ...targetOptions,
        ...(from !== undefined ? { from } : {}),
        ...(to !== undefined ? { to } : {}),
      });
    },
    [player, playing, recording, review.ideal, targetOptions],
  );


  /** Start a track: its range when there is one, else the whole track. */
  const startTrack = useCallback(
    (side: PlaySide) => {
      const span = times?.[side] ?? null;
      const from = span ? Math.max(span[0] - PLAY_PAD, 0) : undefined;
      const to = span ? span[1] + PLAY_PAD : undefined;
      // The whole target starts in its lead-in, before zero.
      if (side === "you") void playYou(from ?? 0, to);
      else playTarget(from ?? -targetOptions.padSec, to);
      looping.current = side;
    },
    [playTarget, playYou, times, targetOptions.padSec],
  );
  restart.current = startTrack;

  /** A track's play control: start it, or stop it when it is playing. */
  const playTrack = useCallback(
    (side: PlaySide) => {
      if (playing === side) player.stop();
      else startTrack(side);
    },
    [player, playing, startTrack],
  );

  /* Picking up another track ends whatever is playing.
     Everything on this screen that names a recording follows the selection,
     so audio out of the one you just left is the single thing still talking
     about the row you are no longer looking at. */
  const selectRun = useCallback(
    (at: number) => {
      if (at !== selected || heard !== "you") player.stop();
      setHeard("you");
      onSelectRun(at);
    },
    [heard, onSelectRun, player, selected],
  );

  /* The target's name picks up the target and nothing else. It is not an
     attempt — it has no score, no recording and no report — so the row being
     read stays the row being read, and what changes is which track the ruler
     and the transport are about. */
  const selectTarget = useCallback(() => {
    if (heard !== "tgt") player.stop();
    setHeard("tgt");
  }, [heard, player]);

  /* The track a step away in the order the rows are drawn, played once it is
     loaded. The target sits above the first run, and the step down from it is
     the selected run. The loaded run arrives with the next render, so the
     playback waits for it in an effect. */
  const [playQueued, setPlayQueued] = useState(false);
  const stepRun = useCallback(
    (step: 1 | -1) => {
      if (heard === "tgt") {
        if (step === 1) {
          selectRun(from + shownAt);
          setPlayQueued(true);
        }
        return;
      }
      const at = order.indexOf(shownAt) + step;
      if (at < 0) {
        selectTarget();
        startTrack("tgt");
        return;
      }
      const next = order[at];
      if (next === undefined) return;
      selectRun(from + next);
      setPlayQueued(true);
    },
    [from, heard, order, selectRun, selectTarget, shownAt, startTrack],
  );

  const playDeviation = useCallback(
    (side: "you" | "tgt", idx: number, kind: Focus["kind"]) => {
      const w = contextWindow(review.slots, side, idx, kind);
      if (!w) return;
      if (side === "you") void playYou(w[0], w[1]);
      else playTarget(w[0], w[1]);
    },
    [playTarget, playYou, review.slots],
  );

  // Keyboard transport. Skipped while a field has focus, and space is left to
  // a focused control, or space would play the selection instead of pressing
  // the button you just tabbed to.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (modalOpen()) return;
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (ev.code === "Space" && ownsSpace(target)) return;
      // Esc is the only key here that is not a one-key shortcut.
      if (ev.key !== "Escape" && !oneKeysOn()) return;
      // Space starts playback, and playback during a take would be recorded
      // straight back in through a loopback device. The recorder owns the
      // keyboard while it is running.
      if (rec.recorder) return;
      if (ev.code === "Space") {
        ev.preventDefault();
        if (playing) stop();
        else startTrack(range ? rangeTrack : "you");
      } else if (ev.key === "t") {
        if (playing === "tgt") stop();
        else startTrack("tgt");
      } else if (ev.key === "n" || ev.key === "p") {
        stepRun(ev.key === "n" ? 1 : -1);
      } else if (ev.key === "l") {
        setLoop((on) => !on);
      } else if (ev.key === "Escape") {
        // Playback first, so stopping a loop keeps the range it was playing.
        if (playing) stop();
        else setRange(null);
      } else if (ev.key === "Home") {
        ev.preventDefault();
        handle.chart?.scrollTo(0);
      } else if (ev.key === "End") {
        ev.preventDefault();
        handle.chart?.scrollTo(Number.MAX_SAFE_INTEGER);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [handle, playing, range, rangeTrack, rec.recorder, startTrack, stepRun, stop]);

  useEffect(() => {
    if (!playQueued) return;
    setPlayQueued(false);
    startTrack(range ? rangeTrack : "you");
  }, [playQueued, range, rangeTrack, startTrack]);

  /* Open filling the width. Done once the chart exists and after the first
     layout, because the fit is measured off the real content — a short session
     stranded in a third of the chart is the one thing a timing chart has no use
     for, and empty pixels tell you nothing. */
  /* What the fit is about: the attempts on the chart, not the one being read.
     Keyed on the selected take it re-fitted on every click of a run name —
     each attempt is a slightly different length, so each got a slightly
     different zoom, and picking a row to compare moved every mark on the chart
     including the ones in the rows you were comparing it against.
     The ids rather than the array: the reviews are rebuilt on every settings
     change, and re-fitting on a tolerance slider would undo the zoom you just
     set by hand. */
  /* The drill first: two drills with no runs yet have the same empty take. */
  const stackId = [playlist.drill, ...stack.map((r) => r.take.id)].filter(Boolean).join(" ");

  /* A run leaving the session ends playback, whichever run was playing. The
     rows close up under the playhead, so it would carry on over the run that
     moved into its place, out of audio that belongs to neither. Dropping,
     clearing and a new session all come through here. */
  const lastStack = useRef(stackId);
  // Before paint, so the cursor is never drawn over the run that moved up.
  useLayoutEffect(() => {
    const was = lastStack.current.split(" ");
    lastStack.current = stackId;
    const now = new Set(stackId.split(" "));
    if (!was.some((id) => id !== "" && !now.has(id))) return;
    player.stop();
    // Said here too, for a track that never got as far as sounding.
    setPlaying(null);
    setPlayhead(null);
  }, [player, stackId]);
  /* Already fitted, when a reload brought this session back: the zoom it was
     left at is the one to keep. Anything that changes the runs after that
     fits as usual. */
  const fitted = useRef<string | null>(restored ? stackId : null);
  useEffect(() => {
    // Recording into the session, or starting a new one, still gets the fit a
    // first attempt gets — that changes which takes are on the chart.
    if (fitted.current === stackId || !handle.chart) return;
    fitted.current = stackId;
    const ppu = handle.chart.fit();
    if (ppu !== settings.ppu) onChange({ ppu });
  }, [handle, stackId, onChange, settings.ppu, review]);

  const stem = downloadStem(loaded.take.source, selected + 1, settings);

  const downloadYou = useCallback(async () => {
    const bytes = await audioBytes;
    saveBlob(new Blob([bytes], { type: "audio/wav" }), `${stem}-yours.wav`);
  }, [audioBytes, stem]);

  const downloadTarget = useCallback(async () => {
    setStatus("rendering target…");
    try {
      const blob = await player.renderTarget(review.ideal, {
        ...targetOptions,
        rate: loaded.take.rate,
      });
      saveBlob(blob, `${stem}-target.wav`);
      setStatus("");
    } catch (e) {
      setStatus(`target render failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [loaded.take.rate, player, review.ideal, stem, targetOptions]);

  const downloadPng = useCallback(() => {
    if (!handle.chart) return;
    setStatus("rendering chart…");
    try {
      const out = handle.chart.exportImage();
      out.canvas.toBlob((blob) => {
        if (blob) saveBlob(blob, `${stem}-${settings.view}.png`);
        setStatus(out.note);
      }, "image/png");
    } catch (e) {
      setStatus(`chart render failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [handle, settings.view, stem]);

  const downloadJson = useCallback(() => {
    const text = `${JSON.stringify(buildJsonReport(review, settings), null, 2)}\n`;
    saveBlob(new Blob([text], { type: "application/json" }), `${stem}-report.json`);
    setStatus("");
  }, [review, settings, stem]);

  /* Between two drills that follow on by themselves, Zen mode stays up: while
     the run is read, through the count, and until the next recording starts. */
  const onward = playlist.onward || (rec.busy && playlist.open && playlist.atGoal === "record");
  const nextUp =
    playlist.left !== null && playlist.then ? { expected: playlist.then.message, times: playlist.then.times } : null;

  const modeName = RECORD_MODES.find((m) => m.value === modeOf(settings))!.label;

  return (
    <>
      {/* The name is the way home. Leaving mid-take would drop the
          recording on the floor. */}
      <PageFrame
        page="practice"
        onPage={onPage}
        onHome={onBack}
        busy={recording}
        mic={
          <MicChip
            ask={asksForMic(rec)}
            devices={rec.devices}
            deviceId={deviceId}
            profiles={profiles}
            profileId={profileId}
            keyed={rec.keyed}
          />
        }
        guide={SEND_GUIDE}
        keys={SEND_KEYS}
        actions={
          <>
            <RecordBar
              rec={rec}
              appliesToTake={isLiveSource(loaded.take.source)}
              leadLeft={leadLeft}
              onClear={
                playlist.open
                  ? () => (playlist.run && hasRuns(playlist.run) ? setAsk({ kind: "clear" }) : onClear())
                  : blank && !settings.expected && settings.times === 1
                    ? undefined
                    : onClear
              }
              clearTip={playlist.open ? "Delete the runs of every drill and close the playlist" : undefined}
              ended={playlist.done}
              playlists={<PlaylistMenu playlist={playlist} runs={playlist.open || blank ? 0 : stack.length} onAsk={setAsk} />}
              onNewSession={() => setStarting(true)}
              onDrill={(d) => {
                if (!blank || (playlist.open && playlist.run && hasRuns(playlist.run))) {
                  setStartWith(d.text);
                  setStarting(true);
                  return;
                }
                onNewSession({
                  expected: d.text,
                  charWpm: settings.charWpm,
                  farnsworthWpm: Math.min(settings.farnsworthWpm, settings.charWpm),
                  times: settings.times,
                });
              }}
              /* Drawn by the bar, on the row it shares with the note about
                 how the file is being read. */
              source={loaded.take.source}
            />
            {status && <span className="hint">{status}</span>}
          </>
        }
        chips={
          <>
            <SpeedChip value={fmtSpeed(settings)} running={recording}>
              <Section name="speed" title="Speed">
                <SpeedSliders charWpm={settings.charWpm} farnsworthWpm={settings.farnsworthWpm} onChange={onChange} />
              </Section>
            </SpeedChip>
            <QuickChip id="mode" label="Mode" value={modeName} width={460} tab="page" locked={recording}>
              <Section name="mode" title="Mode">
                <div className="group">
                  <span className="caption">Record in</span>
                  <ModeSwitch mode={modeOf(settings)} onMode={(m) => onChange(modePatch(m))} />
                </div>
                <ModeOptions mode={modeOf(settings)} settings={settings} onChange={onChange} />
              </Section>
            </QuickChip>
            <QuickChip id="tolerance" label="Tolerance" value={fmtTolerance(settings.tolerance).trim()} widest="60%" tab="page" locked={recording}>
              <Section name="tolerance" title="Grading">
                <ToleranceSlider tolerance={settings.tolerance} onChange={(tolerance) => onChange({ tolerance })} />
              </Section>
            </QuickChip>
            <QuickChip id="volume" label="Volume" value={fmtGain(settings.gainDb).trim()} widest="+42 dB" tab="sound">
              <SendSound gainDb={settings.gainDb} onGainDb={(gainDb) => onChange({ gainDb })} />
            </QuickChip>
          </>
        }
        more={
          <>
            {/* A recording carries its own speed, and only the attempt that
                starts a session gets to set one — so a file can begin a
                session but never join one. */}
            <OpenFileItem
              label="Open a recording…"
              accept={ACCEPTED}
              testId="open-file"
              disabled={!blank || recording || playlist.open}
              title={playlist.open ? OPEN_FILE_PLAYLIST : blank ? OPEN_FILE_HELP : OPEN_FILE_CLOSED}
              onFile={onFile}
            />
            <MenuHeading>Download</MenuHeading>
            <DownloadItem label="Your audio" disabled={blank} title="The recording, as made" onClick={() => void downloadYou()} />
            <DownloadItem
              label="Target audio"
              title="Perfect keying of the message, rendered at the current speed"
              onClick={() => void downloadTarget()}
            />
            <DownloadItem label="Chart PNG" title="The whole analysis, not just the visible part" onClick={downloadPng} />
            <DownloadItem
              label="JSON report"
              disabled={blank}
              title="Every number on this page as JSON, graded at the settings now set — so sessions stack up into a trend"
              onClick={downloadJson}
            />
            <ShareItem page="practice" />
          </>
        }
        settingsLocked={recording}
        settings={[
          { id: "page", label: "Send", scope: "Only on the Send page.", content: <><SendSettings settings={settings} onChange={onChange} /><AtGoalSetting playlist={playlist} /></> },
          {
            id: "sound",
            label: "Sound",
            scope: "Volume is the same on every page.",
            content: (
              <SendSound gainDb={settings.gainDb} onGainDb={(gainDb) => onChange({ gainDb })} />
            ),
          },
          {
            id: "speed",
            label: "Speed",
            scope: "The same on the Send and QSO pages.",
            content: (
              <Section name="speed" title="Speed">
                <SpeedSliders charWpm={settings.charWpm} farnsworthWpm={settings.farnsworthWpm} onChange={onChange} />
              </Section>
            ),
          },
          {
            id: "microphone",
            label: "Input",
            content: (
              <MicrophoneSection
                audio={{
                  devices: rec.devices,
                  deviceId,
                  onDeviceChange,
                  profiles,
                  profileId,
                  onProfileChange: chooseProfile,
                  appliesToTake: loaded.take.source === MIC_SOURCE,
                  keyedTake: !isKeyedSource(loaded.take.source)
                    ? null
                    : loaded.take.source === MORSERINO_SOURCE
                      ? "morserino"
                      : "vail",
                  rereading,
                  onCalibrate,
                  needAccess: rec.needAccess,
                  onAllow: () => void rec.grantAccess(),
                }}
              />
            ),
          },
        ]}
        main="bands"
      >

        {/* Locked while a take runs, with the scores, the report, the settings
            panel and the header's corner. What is sent, how fast and against
            what is fixed when the take starts, and a setting changed mid-take
            would grade it against something it was not sent to. Stop, Restart
            and Cancel stay, in the record bar. How the chart is drawn is left
            alone: it changes nothing about the take. */}
        {playlist.open ? (
          <SendPlaylist playlist={playlist} recording={recording} onAsk={setAsk} />
        ) : (
          <Controls
            settings={settings}
            onChange={onChange}
            fromFile={!isLiveSource(loaded.take.source)}
            locked={recording}
            onUnsetNotes={onUnsetNotes}
          />
        )}
        {ask && <PlaylistDialog playlist={playlist} ask={ask} onClose={() => setAsk(null)} onClear={onClear} />}

        {/* A band of its own rather than a line of the header. In the header the
            figures were vertically off-center — the row above them sets the
            padding and they got whatever was left — and they are the one thing
            on this screen read at a glance. */}
        <section className="scoresrow" inert={recording} data-locked={recording}>
          <Scores
            review={review}
            settings={settings}
            take={loaded.take}
            onDrop={() => onDropRun(selected)}
            onClearAll={onClearRuns}
            onFit={() => {
              const speed = fitSpeed(loaded.take.measured);
              if (speed) onChange(speed);
            }}
            runOf={{ at: selected, of: stack.length }}
          />
        </section>

        {/* A row of their own under the controls, rather than tucked beside the
            legend below the chart. What comes out of this screen is a file, and
            a way out of the app does not belong in the small print of how to
            read the chart. Asked for, though: it is an occasional act, and four
            buttons across the page is a standing invitation to something you do
            rarely. */}

        {starting && (
          <NewSession
            expected={startWith ?? (playlist.open ? "" : settings.expected)}
            warning={playlist.open ? "You leave the playlist. Your runs in it are kept, and the Playlist menu takes you back." : undefined}
            charWpm={settings.charWpm}
            farnsworthWpm={settings.farnsworthWpm}
            onCancel={() => {
              setStarting(false);
              setStartWith(null);
            }}
            onConfigureUser={
              onConfigureUser &&
              (() => {
                setStarting(false);
                setStartWith(null);
                onConfigureUser();
              })
            }
            onStart={(next, record) => {
              setStarting(false);
              setStartWith(null);
              onNewSession(next);
              /* The session is declared and the microphone opens on the same
                 click. Safe in this order because the state change above lands
                 before the device does: `start` awaits getUserMedia, so the
                 blank take and the new target are already on screen by the time
                 anything is being captured — the pacing cursor included, which
                 would otherwise count in against the message this replaced. */
              if (record) void rec.start();
            }}
          />
        )}

        {/* Over everything, while the take runs. The record bar it covers is
            reproduced inside it, keys and all. */}
        {/* Plain mode: the chart follows what is being sent, and marks it with
            Live grading on. Zen mode covers the chart, and Paced mode moves it
            on the clock. */}
        {rec.recorder &&
          modeOf(settings) === "plain" &&
          (settings.plainFollow || settings.plainGrading) && (
          <FollowSending
            recorder={rec.recorder}
            {...liveSpeeds}
            calibration={liveCalibration}
            ideal={incoming.ideal}
            handle={handle}
            follow={settings.plainFollow}
            grade={settings.plainGrading}
            onFinish={() => void rec.finish()}
          />
        )}

        {settings.zenMode && ((recording && liveClock) || onward) && (
          <ZenMode
            message={(nextUp ?? settings).expected}
            times={(nextUp ?? settings).times}
            elapsed={liveClock ?? (() => rec.elapsed)}
            level={rec.level}
            busy={rec.busy || !recording}
            top={playlist.open && playlist.run && <ZenPlaylist playlist={playlist} at={nextUp ? nextAt(playlist.run) : playlist.run.at} />}
            between={
              nextUp || playlist.againLeft !== null
                ? {
                    score: playlist.run && <Say run={playlist.run} />,
                    buttons: (
                      <>
                        <button type="button" data-testid="zen-review" onClick={playlist.stopCount}>
                          Review the run
                        </button>
                        {nextUp ? (
                          <button type="button" className="primary" data-testid="zen-next" onClick={playlist.next}>
                            Next drill
                            <Count left={playlist.left} />
                          </button>
                        ) : (
                          <button type="button" className="primary" data-testid="zen-again" onClick={playlist.again}>
                            Try again
                            <Count left={playlist.againLeft} />
                          </button>
                        )}
                      </>
                    ),
                  }
                : !recording && !rec.busy
                  ? "starting"
                  : null
            }
            live={
              settings.zenProgress && rec.recorder
                ? {
                    recorder: rec.recorder,
                    ...liveSpeeds,
                    calibration: liveCalibration,
                  }
                : null
            }
            grade={settings.zenProgress && settings.zenGrading}
            onFinish={() => void rec.finish()}
            onRestart={rec.restart}
            onDiscard={() => void rec.discard()}
          />
        )}

        {/* Which track is playing, for whatever reads the page rather than the
            canvas: the chart draws its stop button, and a drawing says nothing
            to a test or a screen reader. */}
        <section className="canvas-wrap" data-playing={playing ?? ""}>
          {/* Right above the thing they affect. None of these changes a number
              on the page — they change what is on screen. */}
          <ViewControls
            settings={settings}
            runs={stack.length}
            onChange={onChange}
            loop={loop}
            onLoop={() => setLoop((on) => !on)}
            onFit={() => {
              const ppu = handle.chart?.fit();
              if (ppu !== undefined) onChange({ ppu });
            }}
          />
          <ChartView
            review={recording ? incoming : review}
            stack={shown}
            order={order}
            selected={shownAt}
            firstRun={recording ? 0 : from}
            onSelectRun={selectRun}
            onSelectTarget={selectTarget}
            onPlayTrack={playTrack}
            onPlayRun={(at) => {
              selectRun(at);
              setPlayQueued(true);
            }}
            locked={recording}
            heard={heard}
            playing={playing}
            settings={settings}
            focus={focus}
            playhead={playhead}
            // Hidden while recording, and kept for when the take is discarded.
            range={recording ? null : range}
            onRange={(next) => {
              if (!recording) setRange(next);
            }}
            onPlayRange={() => playTrack(rangeTrack)}
            handle={handle}
            onPlayChar={(side, from, to) => {
              if (side === "you") void playYou(from, to);
              else playTarget(from, to);
            }}
            onSeek={(at) => {
              const from = Math.max(at[heard] - PLAY_PAD, 0);
              if (heard === "you") void playYou(from);
              else playTarget(from);
            }}
            onZoom={(ppu) => onChange({ ppu })}
          />

          <div className="belowplot">
            {/* The key and the instructions on separate lines. Run together they
                were one paragraph that wrapped wherever the window happened to
                put it, and the last swatch dropped to the next line on its own —
                a key reads as a set, and a set with one member below the others
                reads as two things. */}
            <p className="legend">
              <span className="sw ok" /> within tolerance
              <span className="sw warn" /> up to 2&times; off
              <span className="sw bad" /> worse
              <span className="sw ghost" /> missing
              <span className="sw rest" /> rest (not graded)
            </p>
            {settings.showHints && (
              <>
                <p className="legend howto">
                  click a character to hear it, a gap to hear it between what it
                  separates &nbsp;·&nbsp; click a track&rsquo;s name to pick it up,
                  its play button to play it &nbsp;·&nbsp; click the ruler to seek, drag it to
                  pick a range to play &nbsp;·&nbsp; Esc stops playback, then clears the
                  range &nbsp;·&nbsp; L loops &nbsp;·&nbsp; N and P play the next and previous track &nbsp;·&nbsp; scroll to zoom &nbsp;·&nbsp; drag or shift-scroll
                  to pan (the view follows playback)
                </p>
              </>
            )}
          </div>
        </section>

        {/* The tables, when they are asked for. With nothing recorded the card
            is not grading at all — it is what to do next — so it stays either
            way; there is nothing yet for a switch about depth to be about. */}
        {(blank || settings.advancedGrading) && (
          <Report
            review={review}
            locked={recording}
            tolerance={settings.tolerance}
            showHints={settings.showHints}
            onPlayDeviation={playDeviation}
            onFocus={setFocus}
          />
        )}
      </PageFrame>
    </>
  );
}
