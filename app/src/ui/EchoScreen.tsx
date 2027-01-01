/* The Echo page: head copy, one word at a time.
 *
 * The page sends a call sign or a word. You copy it in your head and send it
 * back. The page answers R R when you got it right and X when you did not.
 * The word stays hidden until its turn is over. With tries left, an X sends
 * the same word again.
 *
 * One recording runs for the whole run, as on the QSO page. While the page
 * sends, and while it plays R R or X, the microphone is not copied, so the
 * page's own sound is not read as your sending.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createPlayer, type Band } from "@/audio/player";
import { agcGainDb, applyGainDb, loudnessDb, type AgcMode, type BandAgc } from "@/audio/agc";
import { fadeOf, NOISE_OFF_DB, type Fade } from "@/audio/qsb";
import { bandOn as anyBand, mixBand, noisePart, type PartOptions, QRM_OFF_DB, qrmOn, qrmPart, qrnPart } from "@/copy/band";
import { qrmLines } from "@/copy/generate";
import {
  afterRight,
  afterWrong,
  check,
  savedRunOf,
  CALL_CHARS,
  DEFAULT_SETTINGS,
  WORD_LETTERS,
  lettersOf,
  listsOf,
  MINUTES,
  pointsFor,
  PRACTICE_KEYS,
  settingsOf,
  totalsOf,
  WORD_COUNTS,
  type Bests,
  type EchoList,
  type EchoSettings,
  type OpenRun,
  type Practice,
  type Round,
  type Totals,
} from "@/echo/echo";
import { drawFrom, listWords, progressionFrom, randomEchoCall, STEPS, wordsIn, type Draw } from "@/echo/words";
import { appWpm, sendAdapterSpeed } from "@/capture/adapter";
import { useAdapter } from "./useAdapter";
import { calibrationOf, profileForSource, type Profile } from "@/io/profiles";
import { loadPrefs, loadSpeed, recallEcho, recallEchoRun, rememberEcho, rememberEchoRun, savePrefs, saveSpeed } from "@/io/storage";
import { usage } from "@/io/usage";
import { DEFAULT_SPEED } from "@/qso/cq";
import type { Speed } from "@/qso/speed";
import { randomPitch } from "@/qso/station";
import { anyAdded, asPlayed } from "@/qso/tape";
import { fistFor, type KeyKind } from "@/timing/fist";
import { targetTiming } from "@/timing/model";
import { idealTimeline } from "@/timing/timeline";
import {
  AgcChoice,
  BandOnCheck,
  Check,
  ChoiceGroup,
  KeyStyleGroup,
  MicrophoneSection,
  NoiseSlider,
  paddleLabel,
  PitchSlider,
  QrmSlider,
  QrnSlider,
  QsbSlider,
  RangeSlider,
  Section,
  SelectGroup,
  SoundSection,
  SpeedSliders,
  STRAIGHT_SPEED_HELP,
  TipButton,
  useKeyStyle,
  usePitchRange,
} from "./Controls";
import { NEEDS_BAND, NEEDS_BAND_ON, NEEDS_PAUSE } from "./copy";
import { fmtSpeed } from "./format";
import { RightOnly } from "./Graded";
import { PageHelp, type KeyGroup } from "./Help";
import { IconUpload } from "./Icons";
import { Modal } from "./Modal";
import { PageSwitch, type Page } from "./PageSwitch";
import { LevelMeter, RecordButton, asksForMic } from "./Record";
import { MicChip, PageSettings, SettingsButton, useSettings } from "./SettingsDrawer";
import { useHeld, useSoundPanelOpen } from "./soundPanel";
import { QuickChip, Toolbar, WIDEST_SPEED } from "./Toolbar";
import { ShareItem } from "./Share";
import { useLiveCopy } from "./useLiveCopy";
import { usePreview } from "./usePreview";
import { useRecorder } from "./useRecorder";
import { HomeButton } from "./Wordmark";

/** R R and X go out at this speed, whatever the word's. */
const SIGNAL_WPM = 25;
/** How far R R and X are from the word's pitch, Hz, so they do not sound
 *  like part of the word. */
const SIGNAL_APART_HZ = 200;
/** Above this pitch, R R and X go lower than the word. Below it, higher. */
const SIGNAL_SPLIT_HZ = 700;
/** How long after the page's sound ends before the microphone is copied
 *  again, ms. The last of it can still be in the room. */
const AFTER_SOUND_MS = 250;
/** How long a word shows after R R before the next one, ms. */
const SHOW_RIGHT_MS = 1200;
/** How long a missed or skipped word shows before the next one, ms. */
const SHOW_MISSED_MS = 1500;
/** The longest one run may record, s. */
const MAX_RUN_SEC = 3 * 60 * 60;
/** How loud the page sends, as the QSO page's station. */
const PEAK = 0.5;
/** The band's loop, s, and its rate. */
const BAND_SEC = 120;
const BAND_RATE = 12000;

type Phase = "idle" | "sending" | "listening" | "answer" | "shown";

const PRACTICES = [
  { value: "calls", label: "Call signs", note: "Each word is a call sign." },
  { value: "words", label: "Words", note: "Each word is a word from a list." },
  {
    value: "progression",
    label: "Progression",
    note: "Each word changes one letter from the word before it. New letters come in step by step.",
  },
  { value: "list", label: "My list", note: "Each word comes from a list of your own." },
];
const CALL_KINDS = [
  { value: "any", label: "Any", note: "US and Canadian calls, with a DX call now and then." },
  { value: "us", label: "US", note: "US calls only." },
  { value: "dx", label: "DX", note: "Calls from outside the US and Canada only." },
];
const WORD_LISTS = [
  { value: "ham", label: "Ham words", note: "Words heard on the air, such as RIG, ANT and WX." },
  { value: "common", label: "Common words", note: "Everyday English, such as HOUSE and GREEN." },
  { value: "both", label: "Both", note: "Ham words and common words, mixed." },
];
const LENGTHS = [
  { value: "words", label: "Words", note: "The run ends after a set number of words." },
  { value: "time", label: "Time", note: "The run ends after a set time. The word under way finishes first." },
  { value: "endless", label: "Endless", note: "The run goes on until you press Stop." },
];
const TRIES = [
  { value: "1", label: "1", note: "One try for each word." },
  { value: "2", label: "2", note: "Two tries for each word. After the first X, the page sends the word again." },
  { value: "3", label: "3", note: "Three tries for each word. After each X, the page sends the word again." },
  { value: "0", label: "∞", spoken: "No limit", note: "The page sends the word again until you get it right. Press Skip to move on." },
];
const SPEED_UPS = [
  { value: "0", label: "Off", note: "The speed stays where you set it." },
  { value: "3", label: "Every 3", note: "After 3 words right in a row, the page sends one step faster. After an X, one step slower." },
  { value: "5", label: "Every 5", note: "After 5 words right in a row, the page sends one step faster. After an X, one step slower." },
  { value: "10", label: "Every 10", note: "After 10 words right in a row, the page sends one step faster. After an X, one step slower." },
];
const CHECKS = [
  { value: "lenient", label: "Lenient", note: "A gap between letters that reads as a word gap still counts as right." },
  { value: "strict", label: "Strict", note: "Only the word, sent as one word, counts as right." },
];
const SENDINGS = [
  { value: "shown", label: "Shown", note: "The letters you send show as you send them." },
  { value: "hidden", label: "Hidden", note: "Only a line that says the page hears you shows while you send." },
];
const VIEWS = [
  { value: "stage", label: "Stage", note: "A ring shows whose turn it is. The words so far are beside it." },
  { value: "log", label: "Log", note: "Each word is a row, with every try you sent." },
];

const TRIES_HELP = "How many times you can send a word back before the page shows it and moves on.";
const SPEED_UP_HELP =
  "The page closes the gaps between letters first. Then it raises the letter speed too. " +
  "It never goes slower than the speed you set. Each new run starts at the speed you set.";
const CHECK_HELP = "How close your sending must be to the word to count as right.";
const SENDING_HELP = "Hide your sending to copy and send by ear alone.";
const REPLAY_HELP = "Once a word's turn is over, the page can send it once more while it shows, so you hear it and see it together.";
const REPLAYS = [
  { value: "always", label: "Always", note: "Every word plays again as it shows." },
  { value: "wrong", label: "When Wrong", note: "A word you missed or skipped plays again as it shows." },
  { value: "right", label: "When Right", note: "A word you got right plays again after R R." },
  { value: "never", label: "Never", note: "No word plays again." },
];
const MARKS_HELP =
  "For a finished word, a blue dot means a right letter and a red dot means a wrong one. " +
  "A red dot under a blank means a letter you left out. The word under way gets no dots.";
const PORTABLE_HELP = "About one call in 5 ends in /P or /M.";
const CALL_LENGTH_HELP =
  "How many characters each call sign has, not counting /P or /M. W1AW has 4. KD7ABC has 6. Only DX calls have 3, such as G3X.";
const ADAPTER_FOLLOWS_HELP =
  "When Speed up moves the speed, your Vail adapter's keyer moves with it. When the run ends, the adapter goes back to your speed. " +
  "The keyer takes the character speed only.";
const MORSERINO_SPEED = "The Morserino's speed is set on the Morserino, so the page can't change it.";
const NO_ADAPTER = "Connect a Vail adapter in Settings, under Input.";
const LETTERS_HELP = "How many letters each word has.";
const STEP_HELP =
  "Step 1 uses only E, T, A and N. Each step after it adds new letters, and its words get longer. " +
  "A run starts at this step and goes on into the next steps.";
const STEP_ONLY_HELP = "The run sends only this step's words, again from the top when they run out. It never moves on to the next step.";
/** Progression's steps, as the Step menu shows them. */
const STEP_OPTIONS = STEPS.map((s, i) => {
  const letters = [...s.adds];
  const named = letters.length === 1 ? letters[0]! : `${letters.slice(0, -1).join(", ")} and ${letters[letters.length - 1]!}`;
  return { value: String(i + 1), label: i === 0 ? `1 · ${named}` : `${i + 1} · adds ${named}` };
});
const LIST_HELP = "The list My list sends. Add a list or change one in Settings, under My lists.";
const RUN_HELP = "When the run ends.";
const VIEW_HELP = "How the page shows a run.";

const ECHO_KEYS: readonly KeyGroup[] = [
  {
    heading: "On the page",
    rows: [
      { keys: [["R"]], does: "Start" },
      { keys: [["Enter"], ["Esc"]], does: "Stop" },
    ],
  },
];

function EchoGuide(): React.ReactElement {
  return (
    <div className="qsoguidecols">
      <div className="qsointro">
        <p>
          The page sends one word or call sign. Copy it in your head, then send it back. You never see the word until
          your turn is over.
        </p>
        <h3>Useful to know</h3>
        <ul className="qsosend">
          <li>Start sending when the ring says Your turn. The page checks what you sent after a pause. The pause is shorter once you have sent the whole word.</li>
          <li>
            The page answers <code>R R</code> when you send the word right, and <code>X</code> when you do not. Both
            come at a different pitch from the word.
          </li>
          <li>
            Send <code>?</code> to hear the word again. A <code>?</code> uses up one try, the same as a wrong word.
          </li>
          <li>Made a mistake? Send a row of dits, then send the word again.</li>
          <li>
            Set <b>Tries</b> under <b>Practice</b>. With <b>Tries</b> at 1, every word gets one try. With <b>Tries</b> at
            ∞, the page repeats the word until you get it right. Press <b>Skip</b> to move on.
          </li>
          <li>Key into your microphone, or connect a Vail adapter in Settings, under Input.</li>
        </ul>
      </div>
      <div className="qsointro">
        <h3>Points</h3>
        <ul className="qsosend">
          <li>Each letter of the word is worth 10 points.</li>
          <li>Faster speeds score more. At 30 wpm, a word is worth 1.5 times what it is worth at 20 wpm.</li>
          <li>A streak adds a bonus. After 10 words right in a row, each word scores double.</li>
          <li>A word right on the second try scores half. Each try after that halves it again.</li>
          <li>An X ends the streak, even when the word comes right on a later try.</li>
        </ul>
      </div>
    </div>
  );
}

/** What the page keeps between visits: the best scores and your lists. */
interface Kept {
  bests: Bests;
  lists: EchoList[];
}

function recalled(): Kept {
  const raw = recallEcho() as Partial<Kept> | null;
  const bests: Bests = {};
  const b = raw?.bests;
  if (b && typeof b === "object") {
    for (const key of PRACTICE_KEYS) {
      const v = (b as Record<string, unknown>)[key] as { streak?: unknown; score?: unknown } | undefined;
      if (v && typeof v.streak === "number" && typeof v.score === "number") bests[key] = { streak: v.streak, score: v.score };
    }
  }
  // Before each list had its own order, one Order choice served every list.
  const oldOrder = (loadPrefs().echo as { shuffled?: unknown } | undefined)?.shuffled;
  const lists = listsOf(raw?.lists, oldOrder !== false);
  return { bests, lists };
}

/** A run under way: where its words come from, when it ends, its speed and
 *  its streak. */
interface Run {
  key: Practice;
  draw: Draw;
  /** The words it holds, for a run of the missed words. */
  only: number | null;
  words: string[] | null;
  /** The step a Progression run started at. */
  step: number;
  stepOnly: boolean;
  started: number;
  start: Speed;
  speed: Speed;
  streak: number;
  toneHz: number;
  /** The key the page sends on, for the whole run. */
  fistSeed: number;
  sendKey: KeyKind;
}

/** A run's end, for the results on the page. */
interface Summary {
  totals: Totals;
  key: Practice;
  missed: string[];
  newBest: boolean;
  start: Speed;
}

/** The pitch of R R and X for a word sent at `toneHz`. */
function signalHz(toneHz: number): number {
  return toneHz >= SIGNAL_SPLIT_HZ ? toneHz - SIGNAL_APART_HZ : toneHz + SIGNAL_APART_HZ;
}

/** With Tries at ∞, the tries the color is spread over: by 6, it is as near
 *  red as it goes. */
const REDDEST_TRY = 5;

/** The color of a finished word's tries: green for right on the first,
 *  red for missed or skipped, and between them the later it came right. */
function triesColor(round: Round, limit: number): string {
  if (round.outcome !== "right") return "var(--bad)";
  // Right on the last try allowed is short of a miss's red: 2 of 3 is
  // yellow, 3 of 3 orange.
  const steps = limit === 0 ? REDDEST_TRY : limit;
  const share = Math.min(1, (round.tries.length - 1) / steps);
  return `color-mix(in oklch, var(--bad) ${Math.round(share * 100)}%, var(--ok))`;
}

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function listName(name: string): string {
  return name.replace(/\.txt$/i, "");
}

export interface EchoScreenProps {
  deviceId: string | undefined;
  onDeviceChange(id: string | undefined): void;
  profiles: readonly Profile[];
  profileId: string | undefined;
  onProfileChange(id: string | undefined): void;
  onCalibrate(): void;
  onError(message: string): void;
  onPage(page: Page): void;
  onHome(): void;
}

export function EchoScreen({
  deviceId,
  onDeviceChange,
  profiles,
  profileId,
  onProfileChange,
  onCalibrate,
  onError,
  onPage,
  onHome,
}: EchoScreenProps): React.ReactElement {
  const [settings, setSettingsRaw] = useState<EchoSettings>(() => settingsOf(loadPrefs().echo));
  const set = (patch: Partial<EchoSettings>) =>
    setSettingsRaw((s) => {
      const next = { ...s, ...patch };
      savePrefs({ ...loadPrefs(), echo: { ...next } });
      return next;
    });
  const [kept, setKept] = useState<Kept>(recalled);
  useEffect(() => rememberEcho(kept), [kept]);

  /* Your speed: the one the Send and QSO pages use. */
  const [speed, setSpeedRaw] = useState<Speed>(() => loadSpeed() ?? DEFAULT_SPEED);
  const setSpeed = (next: Speed) => {
    const fixed = { ...next, farnsworthWpm: Math.min(next.farnsworthWpm, next.charWpm) };
    setSpeedRaw(fixed);
    saveSpeed(fixed.charWpm, fixed.farnsworthWpm);
  };
  const keyStyle = useKeyStyle();
  const settingsHost = useSettings();

  /* ---- sound: the same settings as the Copy and QSO pages ---------------- */
  const [gainDb, setGainDbRaw] = useState(() => loadPrefs().gainDb ?? 0);
  const setGainDb = (next: number) => {
    setGainDbRaw(next);
    savePrefs({ ...loadPrefs(), gainDb: next });
  };
  const [qsbShown, setQsbDbRaw] = useState(() => loadPrefs().qsbDb ?? 0);
  const setQsbDb = (next: number) => {
    setQsbDbRaw(next);
    savePrefs({ ...loadPrefs(), qsbDb: next });
  };
  const [noiseShown, setNoiseDbRaw] = useState(() => loadPrefs().noiseDb ?? NOISE_OFF_DB);
  const setNoiseDb = (next: number) => {
    setNoiseDbRaw(next);
    savePrefs({ ...loadPrefs(), noiseDb: next });
  };
  const [qrnShown, setQrnRaw] = useState(() => loadPrefs().qrn ?? 0);
  const setQrn = (next: number) => {
    setQrnRaw(next);
    savePrefs({ ...loadPrefs(), qrn: next });
  };
  const [qrmShown, setQrmDbRaw] = useState(() => loadPrefs().qrmDb ?? QRM_OFF_DB);
  const setQrmDb = (next: number) => {
    setQrmDbRaw(next);
    savePrefs({ ...loadPrefs(), qrmDb: next });
  };
  const [bandShown, setBandShownRaw] = useState(() => loadPrefs().bandOn ?? true);
  const setBandShown = (next: boolean) => {
    setBandShownRaw(next);
    savePrefs({ ...loadPrefs(), bandOn: next });
  };
  const [agcShown, setAgcRaw] = useState<AgcMode>(() => loadPrefs().agc ?? "fast");
  const setAgc = (next: AgcMode) => {
    setAgcRaw(next);
    savePrefs({ ...loadPrefs(), agc: next });
  };
  const { pitch: pitchShown, setPitch } = usePitchRange();

  const afterPlay = useRef<(() => void) | null>(null);
  const player = useMemo(
    () =>
      createPlayer({
        onEnded: (reason) => {
          const then = afterPlay.current;
          afterPlay.current = null;
          if (reason === "done") then?.();
        },
      }),
    [],
  );
  useEffect(() => () => player.destroy(), [player]);
  useEffect(() => player.setGainDb(gainDb), [player, gainDb]);

  const [phase, setPhaseRaw] = useState<Phase>("idle");
  const phaseRef = useRef(phase);
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseRaw(p);
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => clearTimer(), []);
  /** Stop all the page plays and waits for. */
  const quiet = () => {
    clearTimer();
    afterPlay.current = null;
    player.stop();
  };

  const soundOpen = useSoundPanelOpen();
  const running = phase !== "idle";
  const { qsbSet, noiseSet, qrnSet, qrmSet, bandPlays, agc, pitch } = useHeld(
    { qsbSet: qsbShown, noiseSet: noiseShown, qrnSet: qrnShown, qrmSet: qrmShown, bandPlays: bandShown, agc: agcShown, pitch: pitchShown },
    soundOpen || running,
  );
  const { qsbDb, noiseDb, qrn, qrmDb } = asPlayed({ qsbDb: qsbSet, noiseDb: noiseSet, qrn: qrnSet, qrmDb: qrmSet }, bandPlays);
  const soundShown = asPlayed({ qsbDb: qsbShown, noiseDb: noiseShown, qrn: qrnShown, qrmDb: qrmShown }, bandShown);
  const preview = usePreview({
    sound: { ...soundShown, agc: agcShown, pitch: pitchShown },
    speed,
    gainDb,
    open: soundOpen,
    onStart: () => player.stop(),
  });
  const hasBand = anyBand({ noiseDb, qrn, qrmDb });
  const hasBandShown = anyBand(soundShown);
  const [bandSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const bandHz = (pitch.lowHz + pitch.highHz) / 2;
  const partOptions = (): PartOptions => ({
    n: BAND_SEC * BAND_RATE,
    rate: BAND_RATE,
    toneHz: bandHz,
    peak: PEAK,
    qrn: qrnSet,
    qsbDb: qsbSet,
    seed: bandSeed,
    qrmLines,
  });
  const noiseIsOn = noiseSet > NOISE_OFF_DB;
  const qrmIsOn = qrmOn(qrmSet);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const noise = useMemo(() => (noiseIsOn ? noisePart(partOptions()) : null), [noiseIsOn, bandHz]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const crashes = useMemo(() => qrnPart(partOptions()), [qrnSet, bandHz]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const qrm = useMemo(() => (qrmIsOn ? qrmPart(partOptions()) : null), [qrmIsOn, qsbSet, bandHz]);
  const bandMix = useMemo<{ band: Band; agc: BandAgc } | null>(() => {
    if (!hasBand) return null;
    const samples = mixBand(BAND_SEC * BAND_RATE, { noise, qrn: crashes, qrm }, { noiseDb, qrmDb });
    const loudDb = loudnessDb(samples, BAND_RATE, PEAK);
    const g = agcGainDb(loudDb, agc);
    if (agc !== "off") applyGainDb(samples, BAND_RATE, g);
    return { band: { samples, rate: BAND_RATE }, agc: { loudDb, gainDb: g } };
  }, [hasBand, noise, crashes, qrm, noiseDb, qrmDb, agc]);
  const fade = useRef<{ key: string; fade: Fade } | null>(null);

  /** Send `text` at `at`, then call `then`. */
  const play = (text: string, at: Speed, run: Run, plain: boolean, then: () => void) => {
    const fist = plain ? undefined : fistFor(run.sendKey, run.fistSeed);
    const timeline = idealTimeline(text, targetTiming(at.charWpm, at.farnsworthWpm), {}, fist);
    const key = `${run.fistSeed}|${qsbDb}`;
    if (qsbDb > 0 && fade.current?.key !== key) fade.current = { key, fade: fadeOf(qsbDb, run.fistSeed) };
    afterPlay.current = then;
    player.playTarget(timeline, {
      peak: PEAK,
      padSec: 0.1,
      voice: { toneHz: plain ? signalHz(run.toneHz) : run.toneHz, filterQ: 3 },
      air: {
        ...(qsbDb > 0 && fade.current ? { fade: { fade: fade.current.fade, atSec: performance.now() / 1000 } } : {}),
        ...(bandMix ? { band: bandMix.band } : {}),
        ...(bandMix && agc !== "off" ? { agc: { mode: agc, band: bandMix.agc } } : {}),
      },
    });
  };

  /* ---- the run --------------------------------------------------------------- */
  const run = useRef<Run | null>(null);
  /** The run a pause or reload left: its words so far, and the run, to go on with. */
  const [saved] = useState(() => savedRunOf(recallEchoRun()));
  const [paused, setPaused] = useState<OpenRun | null>(saved?.open ?? null);
  const [rounds, setRoundsRaw] = useState<Round[]>(() => saved?.rounds ?? []);
  const roundsRef = useRef(rounds);
  const setRounds = (next: Round[]) => {
    roundsRef.current = next;
    setRoundsRaw(next);
  };
  /** The speed the run sends at now, for the decoder and the readout. */
  const [runSpeed, setRunSpeed] = useState<Speed>(() => saved?.open?.speed ?? speed);
  const [streak, setStreak] = useState(() => saved?.open?.streak ?? 0);
  /** How the last turn went, for the stage. */
  const [last, setLast] = useState<"right" | "wrong" | "missed" | "skipped" | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  /** The run to begin once the microphone opens. */
  const pendingRun = useRef<{ key: Practice; words: string[] | null; resume?: OpenRun } | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const stopRef = useRef<() => void>(() => {});
  const rec = useRecorder({
    deviceId,
    adapter: true,
    follow: true,
    onClip: () => {},
    onError,
    onStart: quiet,
    onEnterKey: () => stopRef.current(),
    startKey: true,
    onStartKey: () => startRef.current(),
    maxSeconds: MAX_RUN_SEC,
  });
  const { recorder } = rec;
  const calibration = useMemo(() => {
    const profile = profileForSource(profiles.find((p) => p.id === profileId) ?? null, !rec.keyed);
    return profile ? calibrationOf(profile) : null;
  }, [profiles, profileId, rec.keyed]);
  const source = useMemo(() => (recorder ? { recorder, ...runSpeed } : null), [recorder, runSpeed]);
  const echoTarget = useMemo(() => {
    const word = rounds[rounds.length - 1]?.word;
    return word ? { word, joined: settings.check === "lenient" } : null;
  }, [rounds, settings.check]);
  const copy = useLiveCopy(source, phase === "listening", settings.check === "lenient", calibration, [], [], echoTarget);
  /** The last turn answered. A turn at or before it is not read again. */
  const answered = useRef(-1);
  const copyTurn = useRef(copy.turn);
  copyTurn.current = copy.turn;

  const current = rounds[rounds.length - 1] ?? null;
  const patchCurrent = (patch: Partial<Round>) => {
    const all = roundsRef.current;
    if (!all.length) return;
    setRounds([...all.slice(0, -1), { ...all[all.length - 1]!, ...patch }]);
  };

  const listen = () => {
    timer.current = setTimeout(() => {
      timer.current = null;
      // The turn before this one may still show as over until the decoder
      // starts the next. It is not read again.
      answered.current = copyTurn.current;
      recorder?.restart();
      setPhase("listening");
    }, AFTER_SOUND_MS);
  };
  const sendWord = (word: string) => {
    const r = run.current;
    if (!r) return;
    setLast(null);
    setPhase("sending");
    play(word, r.speed, r, false, listen);
  };

  /** Whether the run is over: its words done, or its time up. */
  const runOver = (): boolean => {
    const r = run.current;
    if (!r) return true;
    const done = roundsRef.current.filter((x) => x.outcome).length;
    if (r.only !== null) return done >= r.only;
    if (settings.length === "words") return done >= settings.words;
    if (settings.length === "time") return Date.now() - r.started >= settings.minutes * 60_000;
    return false;
  };

  const nextWord = () => {
    const r = run.current;
    if (!r) return;
    if (runOver()) {
      finish();
      return;
    }
    const word = r.draw.next();
    setRounds([...roundsRef.current, { word, tries: [], outcome: null, points: 0, speed: r.speed }]);
    sendWord(word);
  };
  /** A finished word shows. With Replay word set for it, the page sends it
   *  once more, so you see it and hear it together. The microphone stays
   *  off. */
  const reveal = (word: string, right: boolean, heardAt: Speed) => {
    const r = run.current;
    if (!r) return;
    const ms = right ? SHOW_RIGHT_MS : SHOW_MISSED_MS;
    const again = settings.replay === "always" || settings.replay === (right ? "right" : "wrong");
    if (!again) {
      showFor(ms);
      return;
    }
    setPhase("shown");
    timer.current = setTimeout(() => {
      timer.current = null;
      play(word, heardAt, r, false, () => showFor(ms));
    }, AFTER_SOUND_MS);
  };
  const showFor = (ms: number) => {
    setPhase("shown");
    timer.current = setTimeout(() => {
      timer.current = null;
      nextWord();
    }, ms);
  };

  /** What you sent back is in: R R, or X and the word again, or X and the
   *  next word. */
  const answer = (heard: string) => {
    const r = run.current;
    const round = roundsRef.current[roundsRef.current.length - 1];
    if (!r || !round || round.outcome) return;
    const got = check(round.word, heard, settings.check);
    if (got.verdict === "nothing") {
      answered.current = copyTurn.current;
      recorder?.restart();
      return;
    }
    const tries = [...round.tries, got.returned];
    const signal = { charWpm: SIGNAL_WPM, farnsworthWpm: SIGNAL_WPM };
    // The word plays again at the speed you heard it at, not the speed Speed
    // up moves to next.
    const heardAt = r.speed;
    setPhase("answer");
    if (got.verdict === "right") {
      const points = pointsFor(round.word, r.speed, r.streak, tries.length);
      r.streak++;
      r.speed = afterRight(r.speed, r.streak, settings.speedUp);
      setStreak(r.streak);
      setRunSpeed(r.speed);
      patchCurrent({ tries, outcome: "right", points });
      setLast("right");
      play("R R", signal, r, true, () => reveal(round.word, true, heardAt));
      return;
    }
    r.streak = 0;
    r.speed = afterWrong(r.speed, r.start, settings.speedUp);
    setStreak(0);
    setRunSpeed(r.speed);
    const out = settings.tries > 0 && tries.length >= settings.tries;
    patchCurrent({ tries, ...(out ? { outcome: "missed" as const } : {}) });
    setLast(out ? "missed" : "wrong");
    play("X", signal, r, true, () => (out ? reveal(round.word, false, heardAt) : sendWord(round.word)));
  };
  useEffect(() => {
    if (phase !== "listening" || !copy.over || copy.turn === answered.current) return;
    answered.current = copy.turn;
    answer(copy.text);
    // On the end of your turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy.over, copy.turn, phase]);

  const skip = () => {
    const r = run.current;
    const round = roundsRef.current[roundsRef.current.length - 1];
    if (!r || !round || round.outcome || phase === "shown") return;
    quiet();
    r.streak = 0;
    setStreak(0);
    patchCurrent({ outcome: "skipped" });
    setLast("skipped");
    reveal(round.word, false, r.speed);
  };

  const begin = (spec: { key: Practice; words: string[] | null; resume?: OpenRun }) => {
    const rand = Math.random;
    const list = kept.lists.find((l) => l.id === settings.listId);
    const resume = spec.resume;
    /** Words already drawn, when the run goes on after a pause or reload. */
    const from = resume ? roundsRef.current.length : 0;
    const step = resume?.step ?? settings.step;
    const stepOnly = resume ? (resume.stepOnly ?? false) : settings.stepOnly;
    const draw: Draw = spec.words
      ? drawFrom(spec.words, false, rand, from)
      : spec.key === "calls"
        ? {
            next: () =>
              randomEchoCall(rand, settings.calls, settings.portable, lettersOf(settings.callLength)),
          }
        : spec.key === "words"
          ? drawFrom(wordsIn(settings.wordList, lettersOf(settings.letters)), true, rand)
          : spec.key === "progression"
            ? drawFrom(progressionFrom(step, stepOnly), false, rand, from)
            : drawFrom(list?.words ?? [], list?.shuffled ?? true, rand, from);
    const keys = keyStyle.keys;
    const sendKey: KeyKind = keys
      ? keys[Math.floor(rand() * keys.length)]!
      : rand() < 0.15
        ? "bug"
        : rand() < 0.07
          ? "straight"
          : "keyer";
    run.current = resume
      ? {
          key: resume.key,
          draw,
          only: resume.words ? resume.words.length : null,
          words: resume.words,
          step,
          stepOnly,
          started: Date.now() - resume.elapsedMs,
          start: resume.start,
          speed: resume.speed,
          streak: resume.streak,
          toneHz: resume.toneHz,
          fistSeed: resume.fistSeed,
          sendKey: resume.sendKey,
        }
      : {
          key: spec.key,
          draw,
          only: spec.words ? spec.words.length : null,
          words: spec.words,
          step,
          stepOnly,
          started: Date.now(),
          start: speed,
          speed,
          streak: 0,
          toneHz: randomPitch(rand, pitch),
          fistSeed: Math.floor(rand() * 2 ** 31),
          sendKey,
        };
    const r = run.current;
    if (!resume) setRounds([]);
    setPaused(null);
    setStreak(r.streak);
    setRunSpeed(r.speed);
    setSummary(null);
    setLast(null);
    // A paused word goes on: the page sends it again.
    const open = resume ? roundsRef.current[roundsRef.current.length - 1] : undefined;
    if (open && !open.outcome) sendWord(open.word);
    else nextWord();
  };

  /** The run ends, under way or paused, and its results show. */
  const finish = () => {
    const r = run.current ?? paused;
    quiet();
    run.current = null;
    setPaused(null);
    setPhase("idle");
    if (r) {
      const done = roundsRef.current.filter((x) => x.outcome);
      if (done.length) usage.echoRunDone();
      setRounds(done);
      const totals = totalsOf(done);
      const best = kept.bests[r.key];
      const newBest = !!done.length && (!best || totals.points > best.score);
      if (done.length) {
        setKept((k) => {
          const b = k.bests[r.key] ?? { streak: 0, score: 0 };
          return {
            ...k,
            bests: { ...k.bests, [r.key]: { streak: Math.max(b.streak, totals.bestStreak), score: Math.max(b.score, totals.points) } },
          };
        });
        setSummary({
          totals,
          key: r.key,
          missed: done.filter((x) => x.outcome !== "right").map((x) => x.word),
          newBest,
          start: r.start,
        });
      }
    }
    if (rec.recorder) void rec.discard();
  };

  /** The run so far, to go on with. */
  const openOf = (r: Run): OpenRun => ({
    key: r.key,
    words: r.words,
    step: r.step,
    stepOnly: r.stepOnly,
    elapsedMs: Date.now() - r.started,
    start: r.start,
    speed: r.speed,
    streak: r.streak,
    toneHz: r.toneHz,
    fistSeed: r.fistSeed,
    sendKey: r.sendKey,
  });

  /* Pause keeps the run to go on with. The word under way stays, with its
     tries, and Continue sends it again. */
  const pause = () => {
    const r = run.current;
    if (!r) return;
    quiet();
    run.current = null;
    setPaused(openOf(r));
    setPhase("idle");
    if (rec.recorder) void rec.discard();
  };

  /* The microphone is open: the run begins. Closed, the run ends. */
  useEffect(() => {
    if (recorder && pendingRun.current) {
      const spec = pendingRun.current;
      pendingRun.current = null;
      begin(spec);
      return;
    }
    if (!recorder && run.current) finish();
    // On the recorder opening and closing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder]);

  /* The run is kept as it goes, so a reload comes back to it: the words done,
     and the run itself while it can go on. A word under way is not kept. */
  const saveRun = useRef(() => {});
  saveRun.current = () => {
    const r = run.current;
    // A paused run keeps its word under way. A word under way as the page goes
    // is not kept.
    const done = r ? roundsRef.current.filter((x) => x.outcome) : roundsRef.current;
    const open: OpenRun | null = r ? openOf(r) : paused;
    rememberEchoRun(done.length || open ? { rounds: done, open } : null);
  };
  useEffect(() => saveRun.current(), [rounds, paused, phase]);
  useEffect(() => {
    const save = () => saveRun.current();
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, []);

  const device = useAdapter().device;

  /* With Speed up, the Vail adapter's keyer keeps up with the run. When the
     run ends, or the box is cleared, it goes back to your speed. */
  const followWpm = running && settings.adapterFollows ? runSpeed.charWpm : null;
  useEffect(() => {
    sendAdapterSpeed(followWpm ?? appWpm());
  }, [followWpm]);

  /* A clock for a timed run. */
  useEffect(() => {
    if (!running || settings.length !== "time") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running, settings.length]);

  const list = kept.lists.find((l) => l.id === settings.listId) ?? null;
  const noList = settings.practice === "list" && (!list || list.words.length === 0);

  /* My list with no words is undone once the Practice popover and Settings
     both close: the practice goes back to what it was. */
  const practiceBefore = useRef<Practice>(settings.practice === "list" ? DEFAULT_SETTINGS.practice : settings.practice);
  if (settings.practice !== "list") practiceBefore.current = settings.practice;
  const [practiceOpen, setPracticeOpen] = useState(false);
  const editing = practiceOpen || settingsHost.open;
  const wasEditing = useRef(editing);
  useEffect(() => {
    const ended = wasEditing.current && !editing;
    wasEditing.current = editing;
    if (!ended) return;
    if (noList) set({ practice: practiceBefore.current, listId: kept.lists.find((l) => l.words.length > 0)?.id ?? null });
    // On the popover and Settings closing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const start = (words: string[] | null = null, resume?: OpenRun) => {
    if (noList && !words && !resume) return;
    player.wake();
    setSummary(null);
    if (!resume) setPaused(null);
    pendingRun.current = resume ? { key: resume.key, words: resume.words, resume } : { key: settings.practice, words };
    setStarting(true);
    void rec.start().finally(() => setStarting(false));
  };
  const startRef = useRef<() => void>(() => {});
  startRef.current = () => {
    if (!recorder && !starting) {
      if (paused) start(null, paused);
      else start();
    }
  };
  stopRef.current = () => {
    if (run.current || paused) finish();
    else if (rec.recorder) void rec.discard();
  };

  /* ---- your lists ---------------------------------------------------------- */
  /** The list in the dialog, or null for a new one. */
  const [viewing, setViewing] = useState<{ list: EchoList | null; editing: boolean } | null>(null);
  const saveList = (id: string, name: string, words: string[], shuffled: boolean) => {
    setKept((k) => ({ ...k, lists: k.lists.map((l) => (l.id === id ? { ...l, name, words, shuffled } : l)) }));
  };
  const addList = (name: string, words: string[], file: boolean, shuffled = true) => {
    const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const l: EchoList = { id, name, words, at: Date.now(), file, shuffled };
    setKept((k) => ({ ...k, lists: [...k.lists, l] }));
    // The first list, or one in place of a list gone, is the one My list sends.
    if (!list) set({ listId: l.id });
  };
  const openFile = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,text/plain";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        const words = listWords(text);
        if (words.length === 0) {
          onError(`${file.name} has no words in it.`);
          return;
        }
        addList(file.name, words, true);
      });
    });
    input.click();
  };
  const removeList = (id: string) => {
    setKept((k) => ({ ...k, lists: k.lists.filter((l) => l.id !== id) }));
    if (settings.listId === id) set({ listId: null });
    if (viewing?.list?.id === id) setViewing(null);
  };

  /* ---- what shows ---------------------------------------------------------- */
  const totals = useMemo(() => totalsOf(rounds), [rounds]);
  const best = kept.bests[settings.practice];
  const lengthLabel =
    settings.length === "words" ? `×${settings.words}` : settings.length === "time" ? `${settings.minutes} min` : "∞";
  const practiceLabel =
    settings.practice === "calls"
      ? "Calls"
      : settings.practice === "words"
        ? "Words"
        : settings.practice === "progression"
          ? `Step ${settings.step}`
          : list
            ? listName(list.name)
            : "My list";
  /* Your sending on this turn. Until the decoder starts the turn, it still
     holds the last one, which must not show. */
  const fresh = phase === "listening" && copy.turn > answered.current;
  const liveText = fresh ? copy.text : "";
  // A lone dit with nothing before it can be a click as the turn starts, so
  // it does not show until more follows, as the decoder reads it.
  const keying = fresh ? (copy.keying ?? "") : "";
  const liveKeying = liveText || keying.length > 1 || keying.includes("-") ? keying : "";
  const heardText = liveText + liveKeying;
  const r = run.current;
  const tryNo = current && !current.outcome ? current.tries.length + 1 : current?.tries.length ?? 0;
  const triesShown = settings.tries === 0 ? null : settings.tries;
  /** The word under way, counted from 1: the one showing, once it is done. */
  const wordNo = totals.done + (current && !current.outcome ? 1 : 0);

  const STATE: Record<Phase, string> = {
    idle: summary ? "Done" : paused ? "Paused" : "Ready",
    sending: "Listen",
    listening: "Your turn",
    answer: last === "right" ? "Right" : "Wrong",
    shown: last === "right" ? "Right" : last === "skipped" ? "Skipped" : last === "missed" ? "Missed" : "Wrong",
  };
  const status =
    phase === "idle"
      ? paused
        ? "Press Continue to go on with this run, or New Run to start over."
        : noList
        ? "Add a list in Settings, under My lists."
        : summary
          ? "Press Start for a new run."
          : `Press Start to hear the first ${settings.practice === "calls" ? "call sign" : "word"}.`
      : phase === "sending"
        ? "Copy it in your head."
        : phase === "listening"
          ? triesShown
            ? `Send it back. Try ${tryNo} of ${triesShown}.`
            : `Send it back. Try ${tryNo}.`
          : phase === "answer"
            ? last === "right"
              ? "You sent it right."
              : last === "missed"
                ? "No tries left. The word shows next."
                : "Not right. The page sends the word again."
            : current && current.outcome !== "right"
              ? // The word is on the screen now. Said here too, for a screen reader.
                `The word was ${current.word}. The next word comes in a moment.`
              : "The next word comes in a moment.";

  /* ---- settings ------------------------------------------------------------ */
  const triesChoice = (
    <ChoiceGroup
      id="echo-tries"
      label="Tries"
      help={TRIES_HELP}
      value={String(settings.tries)}
      options={TRIES}
      onChange={(v) => set({ tries: Number(v) as EchoSettings["tries"] })}
    />
  );
  const listChoice = (
    <SelectGroup
      id="echo-list"
      label="List"
      help={LIST_HELP}
      value={settings.listId ?? ""}
      options={[
        ...(list ? [] : [{ value: "", label: "No list yet" }]),
        ...kept.lists.map((l) => ({ value: l.id, label: `${listName(l.name)} · ${l.words.length}` })),
      ]}
      onChange={(v) => set({ listId: v || null })}
    />
  );
  /** What you practice. In the Practice popover, a link to your lists in
   *  Settings too. */
  const practiceSection = (inPopover: boolean) => (
    <Section name="practice" title="What you practice">
      <div className="panelgroups">
        <ChoiceGroup
          id="echo-practice"
          label="Practice"
          value={settings.practice}
          options={PRACTICES}
          onChange={(v) => set({ practice: v as Practice })}
        />
        {settings.practice === "calls" && (
          <>
            <ChoiceGroup
              id="echo-calls"
              label="Call signs"
              value={settings.calls}
              options={CALL_KINDS}
              onChange={(v) => set({ calls: v as EchoSettings["calls"] })}
            />
            <RangeSlider
              id="echo-call-length"
              label="Characters"
              lowLabel="Fewest characters in a call sign"
              highLabel="Most characters in a call sign"
              help={CALL_LENGTH_HELP}
              min={CALL_CHARS.min}
              max={CALL_CHARS.max}
              low={lettersOf(settings.callLength).min}
              high={lettersOf(settings.callLength).max}
              show={(a, b) => (a === b ? `${a}` : `${a}–${b}`)}
              spoken={(n) => `${n} ${n === 1 ? "character" : "characters"}`}
              onChange={(a, b) => set({ callLength: `${a}-${b}` })}
            />
            <Check
              id="echo-portable"
              label="Sometimes add /P or /M"
              help={PORTABLE_HELP}
              checked={settings.portable}
              onChange={(portable) => set({ portable })}
            />
          </>
        )}
        {settings.practice === "words" && (
          <>
            <ChoiceGroup
              id="echo-word-list"
              label="Word list"
              value={settings.wordList}
              options={WORD_LISTS}
              onChange={(v) => set({ wordList: v as EchoSettings["wordList"] })}
            />
            <RangeSlider
              id="echo-letters"
              label="Letters"
              lowLabel="Fewest letters in a word"
              highLabel="Most letters in a word"
              help={LETTERS_HELP}
              min={WORD_LETTERS.min}
              max={WORD_LETTERS.max}
              low={lettersOf(settings.letters).min}
              high={lettersOf(settings.letters).max}
              show={(a, b) => (a === b ? `${a}` : `${a}–${b}`)}
              spoken={(n) => `${n} ${n === 1 ? "letter" : "letters"}`}
              onChange={(a, b) => set({ letters: `${a}-${b}` })}
            />
          </>
        )}
        {settings.practice === "progression" && (
          <>
            <SelectGroup
              id="echo-step"
              label="Step"
              help={STEP_HELP}
              value={String(settings.step)}
              options={STEP_OPTIONS}
              onChange={(v) => set({ step: Number(v) })}
            />
            <Check
              id="echo-step-only"
              label="Stay on this step"
              help={STEP_ONLY_HELP}
              checked={settings.stepOnly}
              onChange={(stepOnly) => set({ stepOnly })}
            />
          </>
        )}
        {settings.practice === "list" && (
          <>
            {listChoice}
            {/* Set right, as the popover's More in Settings. */}
            {inPopover && (
              <button type="button" className="link quickmore" data-testid="echo-manage-lists" onClick={() => settingsHost.show("page", "echo-lists")}>
                Manage my lists ›
              </button>
            )}
          </>
        )}
        <ChoiceGroup
          id="echo-length"
          label="Run length"
          help={RUN_HELP}
          value={settings.length}
          options={LENGTHS}
          onChange={(v) => set({ length: v as EchoSettings["length"] })}
        />
        {settings.length === "words" && (
          <ChoiceGroup
            id="echo-words"
            label="Words"
            value={String(settings.words)}
            options={WORD_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(v) => set({ words: Number(v) })}
          />
        )}
        {settings.length === "time" && (
          <ChoiceGroup
            id="echo-minutes"
            label="Minutes"
            value={String(settings.minutes)}
            options={MINUTES.map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(v) => set({ minutes: Number(v) })}
          />
        )}
        {triesChoice}
      </div>
    </Section>
  );
  const viewChoice = (
    <ChoiceGroup
      id="echo-view"
      label="View"
      help={VIEW_HELP}
      value={settings.view}
      options={VIEWS}
      onChange={(v) => set({ view: v as EchoSettings["view"] })}
    />
  );
  const speedUpChoice = (
    <ChoiceGroup
      id="echo-speed-up"
      label="Speed up"
      help={SPEED_UP_HELP}
      value={String(settings.speedUp)}
      options={SPEED_UPS}
      onChange={(v) => set({ speedUp: Number(v) as EchoSettings["speedUp"] })}
    />
  );
  const speedSection = (
    <Section name="speed" title="Speed">
      <div className="panelgroups">
        <SpeedSliders
          charWpm={speed.charWpm}
          farnsworthWpm={speed.farnsworthWpm}
          onChange={(patch) => setSpeed({ ...speed, ...patch })}
          locked={running}
          charHelp={STRAIGHT_SPEED_HELP}
        />
        {speedUpChoice}
        <Check
          id="echo-adapter-follows"
          label="Sync Vail speed"
          help={ADAPTER_FOLLOWS_HELP}
          barred={!rec.keyed ? NO_ADAPTER : device === "morserino" ? MORSERINO_SPEED : null}
          checked={settings.adapterFollows}
          onChange={(adapterFollows) => set({ adapterFollows })}
        />
      </div>
    </Section>
  );
  const whileRunning = running ? NEEDS_PAUSE : null;
  const soundSection = (
    <SoundSection gainDb={gainDb} onGainDb={setGainDb} preview={{ ...preview, barred: whileRunning }}>
      <PitchSlider pitch={pitchShown} barred={whileRunning} onChange={setPitch} />
      <NoiseSlider noiseDb={noiseShown} barred={whileRunning ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setNoiseDb} />
      <QrnSlider qrn={qrnShown} barred={whileRunning ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQrn} />
      <QrmSlider qrmDb={qrmShown} barred={whileRunning ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQrmDb} />
      <QsbSlider qsbDb={qsbShown} barred={whileRunning ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQsbDb} />
      <AgcChoice
        agc={agcShown}
        barred={whileRunning ?? (!bandShown ? NEEDS_BAND_ON : hasBandShown ? null : NEEDS_BAND)}
        onChange={setAgc}
      />
      <BandOnCheck on={bandShown} barred={whileRunning} onChange={setBandShown} />
    </SoundSection>
  );
  const pageSection = (
    <>
      <Section name="view" title="The page">
        <div className="panelgroups">
          {viewChoice}
          <ChoiceGroup
            id="echo-replay"
            label="Replay word"
            help={REPLAY_HELP}
            value={settings.replay}
            options={REPLAYS}
            onChange={(v) => set({ replay: v as EchoSettings["replay"] })}
          />
        </div>
      </Section>
      <Section name="you" title="Your turn">
        <div className="panelgroups">
          <ChoiceGroup
            id="echo-check"
            label="Check"
            help={CHECK_HELP}
            value={settings.check}
            options={CHECKS}
            onChange={(v) => set({ check: v as EchoSettings["check"] })}
          />
          <ChoiceGroup
            id="echo-sending"
            label="My sending"
            help={SENDING_HELP}
            value={settings.showSending ? "shown" : "hidden"}
            options={SENDINGS}
            onChange={(v) => set({ showSending: v === "shown" })}
          />
          <Check
            id="echo-marks"
            label="Grade each letter in the Log view"
            help={MARKS_HELP}
            checked={settings.marks}
            onChange={(marks) => set({ marks })}
          />
        </div>
      </Section>
      <Section name="station" title="The page's sending">
        <div className="panelgroups">
          <KeyStyleGroup ks={keyStyle} />
        </div>
      </Section>
      <section className="panelsec echolists" data-settings-at="echo-lists">
        <h3>My lists</h3>
        <p className="lede">Create custom word lists to practice against. Separate each word with a space.</p>
        <div className="drillrowactions">
          <button type="button" data-testid="echo-new-list" onClick={() => setViewing({ list: null, editing: true })}>
            New list
          </button>
          <TipButton tip="Open a .txt file of words or call signs" label="Open a file" className="iconbtn" testId="echo-open-settings" onClick={openFile}>
            <IconUpload />
          </TipButton>
        </div>
        {kept.lists.length === 0 ? (
          <p className="lede">No lists yet.</p>
        ) : (
          <ul className="callist" data-testid="echo-lists">
            {kept.lists.map((l) => (
              <li key={l.id} data-testid="echo-list-row">
                <div className="calmeta">
                  <code className="drillrowtext">{l.name}</code>
                  <span className="hint">
                    {l.words.length} {l.words.length === 1 ? "word" : "words"} · {l.file ? "opened" : "typed in"}{" "}
                    {new Date(l.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {l.shuffled ? "shuffled" : "in order"}
                  </span>
                </div>
                <div className="drillrowactions">
                  <button
                    data-testid="echo-list-use"
                    disabled={settings.practice === "list" && settings.listId === l.id}
                    onClick={() => set({ practice: "list", listId: l.id })}
                  >
                    Use
                  </button>
                  <button data-testid="echo-list-view" onClick={() => setViewing({ list: l, editing: false })}>
                    View
                  </button>
                  <button data-testid="echo-list-edit-row" onClick={() => setViewing({ list: l, editing: true })}>
                    Edit
                  </button>
                  <button data-testid="echo-list-remove" onClick={() => removeList(l.id)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );

  /* ---- the log ------------------------------------------------------------- */
  const logRows = (compact: boolean) => {
    const shown = [...rounds].reverse();
    return (
      // A table to a screen reader, so each cell is read with its heading.
      <ol className={compact ? "qsolog echolog compact" : "qsolog echolog"} data-testid="echo-log" role="table" aria-label="Log">
        <li className="bookhead" role="none">
          <span className="bookline" role="row">
            <span className="bookn" role="columnheader">
              #
            </span>
            <span className="bookcell" role="columnheader">
              Word
            </span>
            {!compact && (
              <span className="bookcell" role="columnheader">
                Your tries
              </span>
            )}
            <span className="echocount" role="columnheader">
              Tries
            </span>
            <span className="echopts" role="columnheader">
              Points
            </span>
          </span>
        </li>
        {shown.map((round, i) => {
          const n = rounds.length - i;
          const open = !round.outcome;
          const tries = open && phase === "listening" ? [...round.tries, settings.showSending ? heardText : "…"] : round.tries;
          return (
            <li key={n} className="bookrow" data-testid="echo-row" data-outcome={round.outcome ?? "open"} role="none">
              <span className="bookline" role="row">
                <span className="bookn" role="cell">
                  {n}
                </span>
                <span className={round.outcome === "right" || open ? "bookcell" : "bookcell bad"} role="cell">
                  {open ? (
                    <span className="echohidden" role="img" aria-label="Hidden">
                      •••
                    </span>
                  ) : (
                    round.word
                  )}
                </span>
                {!compact && (
                  <span className="bookcell echotries" role="cell">
                    {tries.map((t, k) =>
                      !open && settings.marks ? (
                        <span key={k} className="echotry">
                          <RightOnly sent={round.word} typed={t} testId="echo-marks" />
                        </span>
                      ) : (
                        <span key={k} className={open && k === tries.length - 1 ? "echotry you" : "echotry"}>
                          {t || " "}
                        </span>
                      ),
                    )}
                  </span>
                )}
                <span
                  className={open ? "echocount open" : "echocount"}
                  role="cell"
                  data-testid="echo-tries"
                  style={open ? undefined : { color: triesColor(round, settings.tries) }}
                >
                  {open ? tryNo : round.tries.length || "–"}
                </span>
                <span className={round.outcome === "right" ? "echopts ok" : "echopts"} role="cell">
                  {open ? "" : round.outcome === "right" ? `+${round.points}` : "0"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    );
  };

  /* ---- the stage ------------------------------------------------------------ */
  const ring =
    phase === "sending"
      ? "them"
      : phase === "listening"
        ? "you"
        : phase === "answer" || phase === "shown"
          ? last === "right"
            ? "ok"
            : "bad"
          : "idle";
  const shownRound = phase === "shown" ? current : null;
  const stage = (
    <div className="echostage" data-testid="echo-stage" data-ring={ring}>
      <div className={`echoring ${ring}`}>
        <span className="echosay">
          {phase === "sending"
            ? "Listen"
            : phase === "listening"
              ? "Your turn"
              : phase === "answer" || phase === "shown"
                ? last === "right"
                  ? "R R"
                  : last === "skipped"
                    ? "Skip"
                    : "X"
                : "Ready"}
        </span>
      </div>
      <div className="echobelow">
      {!shownRound && (
        <div className="echodotslot">
          {(phase === "sending" || phase === "listening" || phase === "answer") && current && !current.outcome && triesShown && (
            <div className="echotriesdots" role="img" aria-label={`Try ${tryNo} of ${triesShown}`}>
              {Array.from({ length: triesShown }, (_, k) => (
                <i key={k} className={k < current.tries.length ? "used" : k === current.tries.length ? "now" : undefined} />
              ))}
            </div>
          )}
        </div>
      )}
      {phase === "listening" &&
        (settings.showSending ? (
          <div className="echolive" data-testid="echo-live">
            {liveText}
            {liveKeying && <span className="keying">{liveKeying}</span>}
            <span className="echocaret" aria-hidden="true" />
          </div>
        ) : (
          <div className="echolive off">{liveText.trim() ? "Hearing you." : "Send the word back."}</div>
        ))}
      {/* Only for the microphone: the Vail adapter hears nothing but the key. */}
      {phase === "sending" && !rec.keyed && <div className="echolive off">The microphone is off while the page sends.</div>}
      {shownRound && (
        <div className="echoreveal" data-testid="echo-reveal">
          <span className="echok">Sent</span>
          <span>{shownRound.word}</span>
          {shownRound.outcome !== "right" && shownRound.tries.length > 0 && (
            <>
              <span className="echok">Returned</span>
              <span className="qsolog echomarks">
                <RightOnly sent={shownRound.word} typed={shownRound.tries[shownRound.tries.length - 1]!} testId="echo-returned" />
              </span>
            </>
          )}
        </div>
      )}
      {shownRound && (
        <div className={shownRound.outcome === "right" ? "echopoints" : "echopoints zero"}>
          {shownRound.outcome === "right" ? `+${shownRound.points} · streak ${streak}` : `0 points · streak 0`}
        </div>
      )}
      </div>
    </div>
  );

  /** Once a run ends, its results show on the page until the next run starts. */
  const results = !running && summary ? <RunResults summary={summary} onMissed={() => start(summary.missed)} /> : null;

  const stat = (label: string, value: React.ReactNode, testId: string, cls?: string) => (
    <div className={cls ? `score ${cls}` : "score"} data-testid={testId}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
  const stats = running || paused ? (
    <div className="echostats">
      {r && r.only !== null
        ? stat("Word", `${Math.max(1, Math.min(wordNo, r.only))} of ${r.only}`, "echo-count")
        : settings.length === "words"
          ? stat("Word", `${Math.max(1, Math.min(wordNo, settings.words))} of ${settings.words}`, "echo-count")
          : settings.length === "time" && (r || paused)
            ? stat("Time left", fmtClock(settings.minutes * 60_000 - (r ? now - r.started : paused!.elapsedMs)), "echo-time")
            : stat("Words", String(totals.done), "echo-count")}
      {stat("Streak", String(streak), "echo-streak", streak > 0 ? "ok" : undefined)}
      {stat("Points", totals.points.toLocaleString(), "echo-points")}
      {stat("Speed", fmtSpeed(runSpeed), "echo-speed")}
    </div>
  ) : (
    <div className="echostats">
      {stat("Best streak", String(best?.streak ?? 0), "echo-best-streak", "best")}
      {stat("Best score", (best?.score ?? 0).toLocaleString(), "echo-best-score", "best")}
    </div>
  );

  return (
    <>
      <header>
        <HomeButton onHome={onHome} disabled={recorder !== null} />
        <PageSwitch page="echo" onPage={onPage} disabled={recorder !== null} />
        <div className="cornergroup">
          <MicChip ask={asksForMic(rec)} devices={rec.devices} deviceId={deviceId} profiles={profiles} profileId={profileId} keyed={rec.keyed} />
          <PageHelp title="Echo" guide={<div className="qsoguide prose">{<EchoGuide />}</div>} keys={ECHO_KEYS} />
          <SettingsButton />
        </div>

        <Toolbar
          actions={
            <>
              {!recorder ? (
                <>
                  {/* The sound bar stays while paused, so Continue takes Pause's place. */}
                  {paused && !rec.needAccess && <LevelMeter level={0} />}
                  <RecordButton
                    rec={rec}
                    testId={paused ? "echo-continue" : "echo-start"}
                    disabled={starting || (noList && !paused)}
                    onGo={() => (paused ? start(null, paused) : start())}
                  >
                    {starting ? "Starting…" : paused ? "Continue" : "Start"}
                  </RecordButton>
                  {/* New Run drops the run a pause or reload left, and starts one afresh. */}
                  {paused && !starting && !rec.needAccess && (
                    <button data-testid="echo-new-run-toolbar" disabled={rec.probing || rec.blocked || rec.busy || noList} onClick={() => start()}>
                      New Run
                    </button>
                  )}
                </>
              ) : (
                <>
                  <LevelMeter level={rec.level} />
                  <button data-testid="echo-pause" disabled={!running} onClick={pause}>
                    Pause
                  </button>
                </>
              )}
              <button data-testid="echo-skip" disabled={!running || phase === "shown" || !current || !!current.outcome} onClick={skip}>
                Skip
              </button>
              <button data-testid="echo-stop" disabled={!recorder && !paused} onClick={() => stopRef.current()}>
                Stop
              </button>
            </>
          }
          chips={
            <>
              <QuickChip
                id="practice"
                label="Practice"
                value={`${practiceLabel} ${lengthLabel}`}
                tab="page"
                locked={running}
                onOpen={setPracticeOpen}
              >
                {practiceSection(true)}
              </QuickChip>
              <QuickChip id="view" label="View" value={settings.view === "stage" ? "Stage" : "Log"} tab="page">
                <Section name="view" title="The page">
                  <div className="panelgroups">{viewChoice}</div>
                </Section>
              </QuickChip>
              <QuickChip id="speed" label="Speed" value={fmtSpeed(speed)} widest={WIDEST_SPEED} tab="speed" locked={running}>
                {speedSection}
              </QuickChip>
              <QuickChip id="paddle" label="Paddle" value={paddleLabel(keyStyle)} tab="page" locked={running}>
                <Section name="station" title="The page's sending">
                  <div className="panelgroups">
                    <KeyStyleGroup ks={keyStyle} />
                  </div>
                </Section>
              </QuickChip>
              <QuickChip id="band" label="Band" value={anyAdded(soundShown) ? "On" : "Clean"} widest="Clean" tab="sound">
                {soundSection}
              </QuickChip>
            </>
          }
          more={<ShareItem page="echo" />}
        />
      </header>

      <PageSettings
        tabs={[
          { id: "page", label: "Echo", scope: "Only on the Echo page.", content: <>{practiceSection(false)}{pageSection}</> },
          {
            id: "sound",
            label: "Sound",
            scope: "Volume is the same on every page. Station pitch, Noise, QRN, QRM and QSB are the same on the Copy, QSO and Echo pages.",
            content: soundSection,
          },
          { id: "speed", label: "Speed", scope: "The same on the Send, QSO and Echo pages. Speed up is only on the Echo page.", content: speedSection },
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
                  onProfileChange,
                  appliesToTake: true,
                  rereading: false,
                  onCalibrate,
                  locked: recorder !== null,
                  needAccess: rec.needAccess,
                  onAllow: () => void rec.grantAccess(),
                }}
              />
            ),
          },
        ]}
      />

      <main className={`panel qso echo ${settings.view}`} data-testid="echo" data-phase={phase}>
        {/* The page's heading, for a screen reader: the page switch shows the name. */}
        <h2 className="visually-hidden">Echo</h2>
        <div className="qsotop">
          <div className="copyhead" role="status" aria-live="polite">
            <span className="uplabel" data-testid="echo-state" data-state={phase}>
              {STATE[phase]}
            </span>
            <span className="copysay qsostatus">{status}</span>
          </div>
          {stats}
        </div>

        {!running && rounds.length === 0 ? (
          <div className="qsoguide prose" data-testid="echo-guide">
            <EchoGuide />
            <p>
              Open the{" "}
              <button type="button" className="link" onClick={() => settingsHost.show("page")}>
                settings
              </button>{" "}
              to change what you practice, how your sending is checked, and your lists.
            </p>
          </div>
        ) : settings.view === "stage" ? (
          <div className="echobody">
            {results ?? stage}
            <div className="echoside">{logRows(true)}</div>
          </div>
        ) : (
          <div className="qsomain">
            {results}
            {logRows(false)}
          </div>
        )}
      </main>

      {viewing && (
        <ListDialog
          key={viewing.list?.id ?? "new"}
          list={viewing.list}
          editing={viewing.editing}
          onClose={() => setViewing(null)}
          onRemove={() => viewing.list && removeList(viewing.list.id)}
          onSave={(name, words, shuffled) => {
            if (viewing.list) saveList(viewing.list.id, name, words, shuffled);
            else addList(name, words, false, shuffled);
            setViewing(null);
          }}
        />
      )}
    </>
  );
}

/** The end of a run, on the page: its points, its streak, how many tries the
 *  words took, and the words you missed. It stays until the next run starts. */
function RunResults({ summary, onMissed }: { summary: Summary; onMissed(): void }): React.ReactElement {
  const t = summary.totals;
  const rows: ReadonlyArray<[string, number, string]> = [
    ["First try", t.byTry[1], "b1"],
    ["Second try", t.byTry[2], "b2"],
    ["Third try", t.byTry[3], "b2"],
    ...(t.byTry.more ? [["Later tries", t.byTry.more, "b2"] as [string, number, string]] : []),
    ["Missed", t.byTry.missed, "b3"],
    ...(t.byTry.skipped ? [["Skipped", t.byTry.skipped, "b3"] as [string, number, string]] : []),
  ];
  const most = Math.max(1, ...rows.map((r) => r[1]));
  const kind = PRACTICES.find((p) => p.value === summary.key)?.label ?? "My list";
  // Focus here as the run ends: Stop or Skip, which had it, goes disabled,
  // and a screen reader reads the results from here on.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <section className="echostage echodone" data-testid="echo-done" aria-labelledby="echo-done-title">
      <h2 id="echo-done-title" tabIndex={-1} ref={title}>
        Run done
      </h2>
      <p className="hint">
        {kind} · {t.done} {t.done === 1 ? "word" : "words"} · started at {fmtSpeed(summary.start)}
        {t.topSpeed && fmtSpeed(t.topSpeed) !== fmtSpeed(summary.start) ? `, up to ${fmtSpeed(t.topSpeed)}` : ""}
      </p>
      <div className="echostats wide">
        <div className="score" data-testid="echo-done-points">
          <span>Points</span>
          <b>{t.points.toLocaleString()}</b>
          {summary.newBest && <span className="echonewbest">New best</span>}
        </div>
        <div className="score">
          <span>Right</span>
          <b>
            {t.right} of {t.done}
          </b>
        </div>
        <div className="score">
          <span>Best streak</span>
          <b>{t.bestStreak}</b>
        </div>
      </div>
      <h3 className="echosub">Tries for each word</h3>
      <div className="echobars">
        {rows.map(([label, n, cls]) => (
          <div key={label} className="echobar">
            <span>{label}</span>
            <span className="echobartrack">
              <span className={`echobarfill ${cls}`} style={{ width: `${(n / most) * 100}%` }} />
            </span>
            <span>{n}</span>
          </div>
        ))}
      </div>
      {summary.missed.length > 0 && (
        <>
          <h3 className="echosub">Words you missed or skipped</h3>
          <p className="echomissed" data-testid="echo-missed">
            {summary.missed.join(" · ")}
          </p>
          <div className="echodoneacts">
            <button type="button" data-testid="echo-run-missed" onClick={onMissed}>
              Run the Missed Words
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The words of one of your lists. Over Settings, where View opens it. */
/** The name a new list takes when you give it none. */
const NEW_LIST_NAME = "New list";

/** One of your lists: its words, to read, or to change with Edit. */
function ListDialog({
  list,
  editing: startEditing,
  onClose,
  onRemove,
  onSave,
}: {
  /** Null for a new list. */
  list: EchoList | null;
  /** Open with the list ready to change. */
  editing: boolean;
  onClose(): void;
  onRemove(): void;
  onSave(name: string, words: string[], shuffled: boolean): void;
}): React.ReactElement {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => box.current?.focus(), []);
  const [editing, setEditing] = useState(startEditing || !list);
  const [name, setName] = useState(list ? listName(list.name) : "");
  const [text, setText] = useState(list ? list.words.join(" ") : "");
  const [shuffled, setShuffled] = useState(list ? list.shuffled : true);
  const words = listWords(text);
  const edit = () => {
    if (!list) return;
    setName(listName(list.name));
    setText(list.words.join(" "));
    setShuffled(list.shuffled);
    setEditing(true);
  };
  const save = () => {
    onSave(name.trim() || (list ? listName(list.name) : NEW_LIST_NAME), words, shuffled);
  };
  return (
    <Modal onClose={onClose} labelledBy="echo-list-title">
      <div
        className="sheet overdrawer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="dialog"
          data-testid="echo-list-dialog"
          tabIndex={-1}
          ref={box}
        >
          <h2 id="echo-list-title">{!list ? "New list" : editing ? `Edit ${listName(list.name)}` : list.name}</h2>
          {editing ? (
            <>
              <label className="panelfield">
                <span className="fieldname">Name</span>
                <input
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={name}
                  placeholder={list ? undefined : NEW_LIST_NAME}
                  onChange={(e) => setName(e.target.value)}
                  data-testid="echo-list-name"
                />
              </label>
              <textarea
                className="drilltext echolisttext"
                data-testid="echo-list-edit"
                rows={6}
                aria-label="The words in this list"
                placeholder="Type or paste words or call signs, with a space or a new line between them."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <p className="hint">
                {words.length} {words.length === 1 ? "word" : "words"}
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  id="echo-list-shuffled"
                  data-testid="echo-list-shuffled"
                  checked={shuffled}
                  onChange={(e) => setShuffled(e.target.checked)}
                />
                <span>Shuffle the word order</span>
              </label>
            </>
          ) : (
            list && (
              <>
                <p className="hint">
                  {list.words.length} {list.words.length === 1 ? "word" : "words"} · {list.file ? "opened" : "typed in"}{" "}
                  {new Date(list.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {list.shuffled ? "shuffled" : "in order"}
                </p>
                <p className="echolistwords" data-testid="echo-list-words">
                  {list.words.length ? list.words.join(" ") : "This list has no words yet."}
                </p>
              </>
            )
          )}
          <div className="confirm">
            {editing ? (
              <>
                <button type="button" onClick={() => (startEditing || !list ? onClose() : setEditing(false))}>
                  Cancel
                </button>
                <button type="button" className="primary" data-testid="echo-list-save" disabled={words.length === 0} onClick={save}>
                  Save
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={onRemove}>
                  Remove
                </button>
                <button type="button" data-testid="echo-list-edit-button" onClick={edit}>
                  Edit
                </button>
                <button type="button" className="primary" onClick={onClose}>
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

