/* The QSO page: call CQ, and work the station that answers.
 *
 * One recording runs for the whole session. Each over you send is copied
 * live, and when you hand the turn over, the script in qso/ answers it and
 * the answer plays. While it plays, the microphone is not copied, so the
 * reply coming back through the speakers is not read as your sending. When
 * it ends, the recording starts over, and the next over is yours.
 *
 * What shows of each over is a choice, one for the station and one for you.
 * The station's can come whole, a character at a time as it is sent, blurred,
 * as a box to type your copy in, or not at all. At the end of a QSO,
 * everything hidden shows, and your copy is graded.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPlayer } from "@/audio/player";
import { agcGainDb, applyGainDb, loudnessDb, type AgcMode, type BandAgc } from "@/audio/agc";
import { fadeOf, NOISE_OFF_DB, noiseOn, seedOf, type Fade } from "@/audio/qsb";
import type { Band } from "@/audio/player";
import { bandOn as anyBand, mixBand, noisePart, type PartOptions, QRM_OFF_DB, qrmOn, qrmPart, qrnPart } from "@/copy/band";
import { qrmLines } from "@/copy/generate";
import { encodeWav, encodeWavBuffer } from "@/audio/wav";
import {
  loadPrefs,
  loadSpeed,
  loadFriends,
  loadUser,
  forgetQsoOvers,
  keepQsoOver,
  recallQso,
  recallQsoOvers,
  rememberQso,
  savePrefs,
  saveSpeed,
} from "@/io/storage";
import { chatsOn, DEFAULT_SPEED, newQso, Over as CqOver, STRICT, type Qso } from "@/qso/cq";
import { onSuggestedReplies, suggestedRepliesOn } from "@/devtools";
import { FORMATS } from "@/qso/formats";
import { fmtSpeed } from "./format";
import { callIn, following, isRun, respond, type AnyQso } from "@/qso/run";
import { DEFAULT_WAIT, whenNext, type NextCall, type NextCaller, type NextWait } from "@/qso/caller";
import { fromTop, isScript, newScript, openScript, scriptReport, stationFirst, type ScriptQso } from "@/qso/script";
import { hint, meOf, seededVoice, THEIR_CALL, THEIR_NAME } from "@/qso/hint";
import { exchangeReport, itemLabels } from "@/qso/report";
import { vocabulary } from "@/qso/vocabulary";
import type { GuideId } from "@/qso/examples";
import type { Speed } from "@/qso/speed";
import { pitchIn, regionOf, withKeys, type Station } from "@/qso/station";
import { detailsOf, notWords, rejected, replyPrompt, systemPrompt, toCw, toEnglish, unlabeled, yourTurn, type ChatTurn } from "@/qso/ragchew";
import { chat, llmLog, modelState, suggest, wake } from "@/llm/engine";
import { agreed } from "@/terms";
import { RagChewGroup } from "./RagChew";
import { CHAT_WORDS } from "@/qso/chatwords";
import type { Length } from "@/qso/wording";
import { anyAdded, asPlayed, LINE_PAD_SEC, lineAudio, tape, trimmed, type Added, type Clip, type TapeLine } from "@/qso/tape";
import { patternOf } from "@/morse";
import { gradeCopy, revealed, type LockedShows, type TheirText, type YourText } from "@/qso/show";
import { charsOf, copyText, overOfText, plain, slotRight, type CopyInput, type LineCopy } from "@/copy/lines";
import type { Over } from "@/copy/decode";
import { idealTimeline } from "@/timing/timeline";
import { sentSpeed, type Fist } from "@/timing/fist";
import { targetTiming } from "@/timing/model";
import { IconChevron, IconEdit, IconPlay, IconStop } from "./Icons";
import { MicChip, PageSettings, SettingsButton, useSettings } from "./SettingsDrawer";
import { modalOpen } from "./Modal";
import { DownloadItem, MenuHeading, MoreMenu, PlayItem, QuickChip, Toolbar, WIDEST_SPEED } from "./Toolbar";
import { ShareItem } from "./Share";
import { ALT, altOf, MOD } from "./modKey";
import { DebugDownload } from "./DebugDownload";
import { DebugTools } from "./DebugPanel";
import { MicReadout } from "./MicDebug";
import { CopyText } from "./CopyText";
import { NEEDS_BAND, NEEDS_BAND_BETWEEN, NEEDS_BAND_ON, NEEDS_PAUSE, NEEDS_SLOTS, NEEDS_THEIR_LINES_COPY, NOT_WITH_EXCHANGE } from "./copy";
import { Graded, RightOnly, type SentAttrs } from "./Graded";
import { Slots, SlotsLocked } from "./Slots";
import { keepDebugAudio, micLog } from "@/micdebug";
import { ExampleLines, QsoGuide } from "./QsoHelp";
import { PageHelp, type KeyGroup } from "./Help";
import { PageSwitch, type Page } from "./PageSwitch";
import { useHeld, useSoundPanelOpen } from "./soundPanel";
import { StationPitchDialog } from "./StationPitch";
import { usePreview } from "./usePreview";
import { LevelMeter, RecordButton, asksForMic } from "./Record";
import {
  Check,
  ChoiceGroup,
  MicrophoneSection,
  Section,
  SoundSection,
  BreakInSlider,
  NextWaitSlider,
  PitchSlider,
  usePitchRange,
  DEFAULT_BREAK_IN_MS,
  NoiseSlider,
  QrmSlider,
  QrnSlider,
  QsbSlider,
  BandOnCheck,
  AgcChoice,
  KeyStyleGroup,
  KeyMark,
  ModelMark,
  WRITING,
  keyName,
  paddleLabel,
  STRAIGHT_SPEED_HELP,
  useKeyStyle,
  SpeedSliders,
} from "./Controls";
import { calibrationOf, profileForSource, type Profile } from "@/io/profiles";
import { usage } from "@/io/usage";
import type { SentWpm } from "@/timing/live";
import { useLiveCopy } from "./useLiveCopy";
import { useRecorder } from "./useRecorder";
import { HomeButton } from "./Wordmark";


/** The kind of QSO under way, once the station has answered your CQ: a
 *  format, or CQ for a standard QSO. Null before that, and in a script. */
function kindOf(q: AnyQso): GuideId | null {
  if (isScript(q)) return null;
  if (isRun(q)) return q.stage === "waiting" ? null : q.format;
  return q.stage === "cq" ? null : "cq";
}

function same(a: Speed, b: Speed): boolean {
  return a.charWpm === b.charWpm && a.farnsworthWpm === b.farnsworthWpm;
}

/** How long the other station takes to start its reply, in seconds. */
const REPLY_DELAY_SEC = [0.6, 1.4] as const;

/** In a contest or POTA QSO, how long the station takes to send its 73
 *  after your TU, in seconds: right behind it. */
const SIGN_OFF_DELAY_SEC = [0.2, 0.5] as const;

/** The words a TU that closes a contest or POTA QSO ends on, besides your
 *  call. */
const RUN_END_WORDS = ["TU", "73", "72", "EE", "E", "GL", "SK", "<SK>", "TNX", "CU"];

/** How long after a reply ends before the microphone is copied again. The
 *  last of the reply can still be in the room. */
const AFTER_REPLY_MS = 250;

/** How long after the last key in a copy box the line that shows your
 *  sending stays hidden. */
const TYPING_QUIET_MS = 1200;

/** The tone a station line plays at when the log kept none. */
const DEFAULT_TONE_HZ = 600;


/** The band's track: this long, then it loops, at this rate. Long enough
 *  that QRM does not repeat a QSO soon. */
const BAND_SEC = 120;
const BAND_RATE = 12000;

/** How loud the station plays, at its peak. */
const THEIR_PEAK = 0.5;

/** A play of part of a line starts this much before it and ends this much
 *  after, so its first and last characters are heard whole. As on the Copy
 *  page. */
const PART_PAD_SEC = 0.15;

const BAND_NOISE_HELP =
  "Noise, QRN and QRM play all through the QSO, as on a radio, not only while the station sends. " +
  "They cut while you key.";
/** Said only with the microphone as the input. The Vail adapter hears no
 *  speakers. */
const BAND_NOISE_MIC_HELP =
  " Through speakers, the microphone hears them, and can read QRM as your " +
  "sending; headphones or a line in keep them out.";

/** The rate a tape is made at when it holds none of your recording. */
const TAPE_RATE = 24000;

/** An over that is one plain character, other than K, R or ?: noise, not
 *  sending. A prosign alone, as <SK>, is meant. */
const NOISE_RE = /^[^KR?<]$/;

/** Whether what the decoder has read so far is you sending, which locks or
 *  grades your copy. The decoder reads a character only from a narrow tone
 *  above the level floor, so noise does not make one. A bumped paddle does:
 *  one dit or one dah. So one character counts unless it is E or T. */
function isSending(text: string): boolean {
  const chars = text.replace(/\s+/g, "");
  return chars.length >= 2 || (chars.length === 1 && chars !== "E" && chars !== "T");
}

/** How near the end of the log counts as at the end, in pixels: it keeps
 *  following new lines from there. */
const END_SLACK_PX = 48;


/** The lines of the log in their QSOs, in order: each QSO's number and
 *  where its lines are. */
function qsoGroups(lines: readonly { qso: number }[]): { qso: number; at: number[] }[] {
  const out: { qso: number; at: number[] }[] = [];
  lines.forEach((line, i) => {
    const last = out[out.length - 1];
    if (last && last.qso === line.qso) last.at.push(i);
    else out.push({ qso: line.qso, at: [i] });
  });
  return out;
}

/** The longest one over may run. The recording starts over at each over. */
const MAX_OVER_SEC = 600;

/** Your turn, the wait before the station answers, its answer playing, or
 *  a line you chose playing again. The microphone is read on your turn
 *  alone. */
type Phase = "listening" | "waiting" | "playing" | "replaying";

/** Where the page is, as its heading says in a word. */
type QsoState = "ready" | "sending" | "waiting" | "receiving" | "paused" | "over";
const STATE_WORDS: Record<QsoState, string> = {
  ready: "Ready",
  sending: "Sending",
  waiting: "Waiting",
  receiving: "Receiving",
  paused: "Paused",
  over: "Done",
};

type CopyMode = "strict" | "lenient";

interface Option<T> {
  readonly value: T;
  readonly label: string;
  /** What it does, in a sentence, shown under the choice while it is the one
   *  chosen. */
  readonly note?: string;
}

/** A length to choose: one of the script's, or a mix of them. */
type LengthChoice = Length | "mixed";

const LENGTHS: ReadonlyArray<Option<LengthChoice>> = [
  { value: "full", label: "Full", note: "The station's report, name and QTH in one line, each sent twice." },
  { value: "short", label: "Short", note: "The station's report, name and QTH in one line, each sent once." },
  { value: "pieces", label: "Piece by piece", note: "The station's report, name and QTH one at a time, a line each." },
  { value: "mixed", label: "Mixed", note: "Any of these, changing from one station to the next." },
];
const LENGTH_HELP =
  "How much the station says in each line. *Full* sends each item twice, *Short* once, and " +
  "*Piece by piece* sends its report, name and QTH one per line. *Mixed* changes from one " +
  "station to the next, and from one line to the next.";

/** With Mixed, how often a station goes piece by piece. The rest mix Full
 *  and Short, over by over. */
const MIXED_PIECES = 1 / 3;

const COPY_MODES: ReadonlyArray<Option<CopyMode>> = [
  { value: "lenient", label: "Lenient", note: "Accepts your spacing and a call one letter off." },
  { value: "strict", label: "Strict", note: "Wants your set speed and the exact call." },
];
const COPY_HELP =
  "How the station reads your sending. *Lenient* reads it at your own spacing and takes a " +
  "call with one character wrong. *Strict* reads it at your speed and takes only calls sent exactly.";

const THEIR_TEXTS: ReadonlyArray<Option<TheirText>> = [
  { value: "before", label: "Whole", note: "Each line shows whole as soon as it starts." },
  { value: "sent", label: "As sent", note: "Each letter shows as it is sent." },
  { value: "hidden", label: "Blurred", note: "Each line shows blurred until the QSO ends." },
  { value: "copy", label: "Copy", note: "Type what you hear, graded when the QSO ends." },
  {
    value: "exchange",
    label: "Exchange",
    note: "No lines show. Type each item of the station's exchange in its box, graded when the QSO ends.",
  },
  { value: "none", label: "Off", note: "Nothing shows until the QSO ends." },
];
const THEIR_TEXT_HELP =
  "What shows of the station's lines: whole as soon as one starts, each character as it is " +
  "sent, the same blurred, a box to type your copy in, a box for each item of its exchange " +
  "with no lines shown, or nothing. A change applies to the " +
  "lines already shown, and what you typed stays. All of it shows when the QSO ends.";
const COPY_INPUTS: ReadonlyArray<Option<CopyInput>> = [
  { value: "text", label: "Box", note: "Type each line in a box, as you hear it." },
  { value: "slots", label: "Slots", note: "A slot for each character." },
];
const COPY_INPUT_HELP =
  "How you copy the station's lines while they show as *Copy*: in one box, or in a slot for " +
  "each character. Slots show how many characters each word has, so they are the easier " +
  "way to copy.";

const REPLAY_HELP =
  "When you press *Continue*, the station sends its last line again before your turn.";

const BLUR_CALL_HELP =
  "While the station's text is blurred, a copy box or off, its call is blurred in the log " +
  "too, until you copy it or the QSO ends.";

/** When the play buttons show. */
type Playback = "never" | "always" | "end";
const PLAYBACKS: ReadonlyArray<Option<Playback>> = [
  { value: "never", label: "Never", note: "No buttons to play lines again." },
  { value: "always", label: "Always", note: "On every line. During a QSO, they play on your turn." },
  { value: "end", label: "At end", note: "On every line, and under the QSO, once the QSO is over." },
];
/** The microphone's part only with the microphone as the input. */
const playbackHelp = (mic: boolean) =>
  "When the play buttons show: on each line, and under a QSO that is over. " +
  "*Always* shows them on every line. During a QSO they play on your turn, before you start " +
  (mic ? "sending, and the microphone is not copied while they play. " : "sending. ") +
  "*At end* shows them once the QSO is over. Where they show, a click on a word of the station's line " +
  "plays that word.";

const SCRIPT_REPORT_HELP =
  "Beside a script QSO that is over: how often the station asked you to repeat, how many of your " +
  "lines it took with nothing wrong in them, your error signs, and what you asked the station for.";

const DOWNLOAD_HEARD_HELP =
  "Save the QSO with the noise, QRN, QRM and QSB set now. They are made again, so they are not " +
  "the same as you heard live.";
const DOWNLOAD_LINE_HEARD_HELP =
  "Save the line with the noise, QRN, QRM and QSB set now. They are made again, so they are not " +
  "the same as you heard live.";

const YOUR_TEXTS: ReadonlyArray<Option<YourText>> = [
  { value: "sent", label: "As sent", note: "Each letter shows as you send it." },
  { value: "hidden", label: "Blurred", note: "Your lines show blurred until the QSO ends." },
  { value: "none", label: "Off", note: "Nothing shows of your lines until the QSO ends." },
];
const YOUR_TEXT_HELP =
  "What shows of your own lines as you send them: each character, the same blurred, or nothing.";

const ALLOW_EDITS_HELP =
  "An *Edit* button beside a locked copy opens it again, so you can fix a mistake. " +
  `It locks again when you next start sending, or on ${MOD}+Enter. Not once the QSO is over.`;
const GRADE_TYPING_HELP =
  "A dot under each slot you fill says if it is right: blue if right, red if not.";

/** When a suggested reply shows. */
type Hints = "off" | "always" | "copied";
const HINTS: ReadonlyArray<Option<Hints>> = [
  { value: "off", label: "Off", note: "No suggested reply." },
  { value: "always", label: "Always", note: "A suggested reply shows on each of your turns." },
  {
    value: "copied",
    label: "Once copied",
    note: "A suggested reply shows once you copy the station's line right.",
  },
];
const KINDS: ReadonlyArray<Option<GuideId>> = [
  { value: "cq", label: "CQ", note: "A plain CQ: a casual QSO with one station." },
  { value: "pota", label: "POTA", note: "You at a park: a report and your state." },
  { value: "sst", label: "SST", note: "A slow contest: your name and state." },
  { value: "mst", label: "MST", note: "A medium-speed contest: your name and a serial number." },
  { value: "cwt", label: "CWT", note: "A fast contest: your name and CWops number, or your state." },
];
const NEXT_CALLERS: ReadonlyArray<Option<NextCaller>> = [
  { value: "consistent", label: "Consistent", note: "The same wait after your TU, every time." },
  { value: "varied", label: "Varied", note: "A different wait each time, picked at random between the shortest and longest you set." },
  { value: "uncertain", label: "Uncertain", note: "As Varied, and now and then nobody calls until you call CQ again." },
];
const NEXT_CALLER_HELP =
  "In a contest or POTA QSO, how soon the next station calls after your TU. *Consistent* waits the " +
  "same time every time. *Varied* picks a different wait each time, between the shortest and longest " +
  "you set. *Uncertain* does the same, and now and then nobody calls until you call CQ again.";
const KIND_HELP =
  "The kind of QSO the suggested reply calls CQ for, and the one the guide's *Examples* show. " +
  "A CQ that starts another kind changes it.";
const HINTS_HELP =
  "A suggested reply under the log: one way to answer the station, with your details from *User*. " +
  "*Once copied* waits until your copy of the station's line is all right. " +
  "When its lines are not for copying, it shows once the line has played. " +
  "The station's call and name show as (THEIR CALL) and (THEIR NAME) until you copy them, unless the station's lines show.";

interface Line {
  readonly who: string;
  readonly text: string;
  /** Sent by you, as copied. */
  readonly you: boolean;
  /** Which QSO of the session it belongs to. */
  readonly qso: number;
  /** Your copy of it, for the station's overs. */
  readonly typed: string;
  /** Your copy of it in slots, one per character, for the station's overs.
   *  Absent in a log kept before slots were. */
  readonly slots?: readonly string[];
  /** Copy mode: whether you copy it in a box or in slots. Absent is a box. */
  readonly input?: CopyInput;
  /** The station text it arrived under, for the station's overs. */
  readonly mode: TheirText;
  /** Copy mode: your copy can no longer change. */
  readonly locked: boolean;
  /** The speed it was sent at: measured from your sending, when it could be,
   *  or the station's own. */
  readonly sentWpm: SentWpm | null;
  /** The tone the station sent it at, for the station's overs. Absent in a
   *  log kept before it was. */
  readonly toneHz?: number;
  /** The station's fist on a key worked by hand, for the station's lines.
   *  Absent: a keyer, and in a log kept before there were bugs. */
  readonly fist?: Fist;
  /** Written by the rag chew model. */
  readonly model?: true;
  /** Your lines: the suggested reply when you began it, shown or not, for
   *  the debug save. Absent when there was none. */
  readonly hint?: string;
}

/** What a reload brings back of the session: the log and the QSO under
 *  way. Not the audio. */
interface Kept {
  readonly v: 1;
  readonly lines: Line[];
  readonly closed: number[];
  readonly finished: number | null;
  readonly qso: AnyQso;
  readonly qsoNo: number;
  readonly theirSpeed: Speed;
  readonly piecesStation: boolean;
  readonly note: string;
  /** Stopped, not paused: Start begins afresh rather than going on. */
  readonly stopped: boolean;
  /** A reply due but not yet in the log when the page went. */
  readonly pending: Pending | null;
  /** Each QSO that is over, as it ended, for its report. Absent in a log
   *  kept before there were reports. */
  readonly ends?: Readonly<Record<number, AnyQso>>;
  /** Your copy of each QSO's items, typed with the station's lines as
   *  Exchange, by QSO and label. Absent in a log kept before there was. */
  readonly items?: Readonly<Record<number, Readonly<Record<string, string>>>>;
  /** The rag chew of the QSO under way, as the model had it. */
  readonly chat?: readonly ChatTurn[];
}

/** A reply the station is about to send, before it goes in the log. */
interface Pending {
  readonly reply: string;
  readonly them: Station;
  readonly at: Speed;
  readonly n: number;
  /** Written by the rag chew model. */
  readonly model?: boolean;
}

/** The session as last remembered, or null if there is none or it does not
 *  read as one. A QSO that was ending when the page went ends now. */
function recallKept(): Kept | null {
  const k = recallQso() as Partial<Kept> | null;
  if (
    !k ||
    k.v !== 1 ||
    !Array.isArray(k.lines) ||
    k.lines.length === 0 ||
    !Array.isArray(k.closed) ||
    typeof k.qsoNo !== "number" ||
    typeof k.qso?.stage !== "string" ||
    typeof k.theirSpeed?.charWpm !== "number"
  ) {
    return null;
  }
  const qsoNo = k.qsoNo;
  const finished = k.finished ?? null;
  const ended = k.lines.map((l) => l.qso).filter((n) => n < qsoNo && n !== finished);
  const closed = [...new Set([...k.closed, ...ended])];
  return {
    ...(k as Kept),
    // A QSO kept before `told` was added.
    qso: isRun(k.qso as AnyQso) || isScript(k.qso as AnyQso)
      ? (k.qso as AnyQso)
      : { ...(k.qso as Qso), told: Array.isArray((k.qso as Qso).told) ? (k.qso as Qso).told : [] },
    finished,
    closed,
    stopped:
      typeof k.stopped === "boolean"
        ? k.stopped
        : finished === null && !k.lines.some((l) => l.qso === qsoNo && !closed.includes(l.qso)),
    piecesStation: k.piecesStation === true,
    pending: typeof k.pending?.reply === "string" ? k.pending : null,
    ends: typeof k.ends === "object" && k.ends !== null ? k.ends : {},
    items: typeof k.items === "object" && k.items !== null ? k.items : {},
    note: typeof k.note === "string" ? k.note : "",
  };
}

/** A measured speed as the log writes it: 23 wpm, or 23/17 wpm. */
function wpmOf(s: SentWpm): string {
  return fmtSpeed({ charWpm: Math.round(s.charWpm), farnsworthWpm: Math.round(s.farnsworthWpm) });
}

const LOCK_HELP =
  "Your copy of the station's line can no longer change once you start sending. " +
  `${MOD}+Enter in the box locks it too, as does Enter once every character is copied.`;
const LOCKED_SHOWS: ReadonlyArray<Option<LockedShows>> = [
  { value: "nothing", label: "My copy", note: "Your copy as you typed it." },
  { value: "right", label: "What I got right", note: "Your copy, each letter marked right or missed." },
  { value: "grade", label: "Graded result", note: "Your copy graded against what the station sent." },
];
const LOCKED_SHOWS_HELP =
  "What a locked copy shows before the QSO ends: your copy as typed, your copy with each " +
  "character marked right or wrong, or your copy graded against what the station sent. " +
  "The graded result shows when the QSO ends.";
const SHOW_SPEED_HELP = "Each of your lines shows the speed you sent it at.";
const SHOW_THEIR_SPEED_HELP = "Each of the station's lines shows the speed it sent it at.";

/** Escape in a copy box is not the recorder's: it listens on the document,
 *  and would stop the session. Cmd+Enter, or Ctrl+Enter, locks the copy, and
 *  so does Enter once every character is copied, as on the Copy page. Other
 *  Enter is the page's: it pauses, or goes on when paused. */
function keepKeys(ev: React.KeyboardEvent, lock: () => void, full: boolean): void {
  const locks = ev.key === "Enter" && (ev.metaKey || ev.ctrlKey || full);
  if (ev.key === "Escape" || locks) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  if (locks) lock();
}

/** Whether `typed` holds as many characters as `sent`, spaces aside. */
function copiedAll(typed: string, sent: string): boolean {
  const count = (t: string) => plain(t).replace(/\s+/g, "").length;
  return count(typed) >= count(sent);
}

/** An on or off setting kept as a preference, with its default. */
function useOnOff(
  key:
    | "qsoLockCopy"
    | "qsoShowSpeed"
    | "qsoShowTheirSpeed"
    | "qsoBlurCall"
    | "qsoRagChew"
    | "qsoRagChewHints"
    | "qsoReplay"
    | "qsoShowDownload"
    | "qsoScriptReport"
    | "qsoSideGuide"
    | "qsoGradeTyping"
    | "qsoAllowEdits"
    | "qsoBandNoise"
    | "bandOn",
  or: boolean,
): readonly [boolean, (next: boolean) => void] {
  const [value, setRaw] = useState<boolean>(() => loadPrefs()[key] ?? or);
  const set = (next: boolean) => {
    setRaw(next);
    savePrefs({ ...loadPrefs(), [key]: next });
  };
  return [value, set];
}

/** Every key on the QSO page, in Help. */
const QSO_KEYS: readonly KeyGroup[] = [
  {
    heading: "The session",
    rows: [
      { keys: [["R"]], does: "Start, or Continue after a pause" },
      { keys: [["Enter"]], does: "Pause, or Continue after a pause" },
      { keys: [["Esc"]], does: "Stop" },
    ],
  },
  {
    heading: "On the air",
    rows: [
      { keys: [["R"]], does: "Start your turn over; in a script, before you key, start the script over" },
      { keys: [[ALT, "Shift", "R"]], does: "The same as R, from a copy box, a slot or a log box too" },
      { keys: [[ALT, "L"]], does: "Play the station's last line again, with Play buttons on Always" },
      { keys: [[ALT, "W"]], does: "Play from the word you are copying" },
    ],
  },
  {
    heading: "In a copy box or a slot",
    rows: [
      { keys: [[MOD, "Enter"]], does: "Lock your copy" },
      { keys: [["Enter"]], does: "Lock it once every character is copied" },
      { keys: [["Esc"]], does: "Leave the box" },
    ],
  },
  {
    heading: "Slots",
    rows: [
      { keys: [["←"], ["→"]], does: "Move a slot" },
      { keys: [["Space"]], does: "Go to the next word" },
      { keys: [["Backspace"]], does: "Back one, on an empty slot" },
      { keys: [[ALT, "C"]], does: "Play the selected letter" },
    ],
  },
];

export interface QsoScreenProps {
  deviceId: string | undefined;
  onDeviceChange(id: string | undefined): void;
  /** The saved calibrations, and the one in use. */
  profiles: readonly Profile[];
  profileId: string | undefined;
  onProfileChange(id: string | undefined): void;
  /** Open the calibration wizard. */
  onCalibrate(): void;
  onError(message: string): void;
  onPage(page: Page): void;
  /** Back to the start screen. */
  onHome(): void;
}

export function QsoScreen({
  deviceId,
  onDeviceChange,
  profiles,
  profileId,
  onProfileChange,
  onCalibrate,
  onError,
  onPage,
  onHome,
}: QsoScreenProps): React.ReactElement {
  /* Your speed: the one the practice page uses, read and written through the
     same pair. Set before a session, since the copy is read at it. */
  const [speed, setSpeedRaw] = useState<Speed>(() => loadSpeed() ?? DEFAULT_SPEED);
  const setSpeed = (next: Speed) => {
    const fixed = { ...next, farnsworthWpm: Math.min(next.farnsworthWpm, next.charWpm) };
    setSpeedRaw(fixed);
    setTheirSpeed(fixed);
    saveSpeed(fixed.charWpm, fixed.farnsworthWpm);
  };

  /** The session a reload left, read once. */
  const [kept] = useState(recallKept);
  const [phase, setPhase] = useState<Phase>("listening");
  const [lines, setLines] = useState<Line[]>(() => kept?.lines ?? []);
  /** How many lines the log holds, for a timer that outlives the render. */
  const lineCount = useRef(0);
  lineCount.current = lines.length;
  const [note, setNote] = useState(() => kept?.note ?? "");
  const [copyMode, setCopyModeRaw] = useState<CopyMode>(() => loadPrefs().qsoCopy ?? "lenient");
  const setCopyMode = (mode: CopyMode) => {
    setCopyModeRaw(mode);
    savePrefs({ ...loadPrefs(), qsoCopy: mode });
  };
  const lenient = copyMode === "lenient";
  const [length, setLengthRaw] = useState<LengthChoice>(() => loadPrefs().qsoLength ?? "full");
  /** With Mixed: this station goes piece by piece. Picked for each QSO. */
  const piecesStation = useRef(kept?.piecesStation ?? Math.random() < MIXED_PIECES);
  const setLength = (next: LengthChoice) => {
    setLengthRaw(next);
    savePrefs({ ...loadPrefs(), qsoLength: next });
  };
  const [theirText, setTheirTextRaw] = useState<TheirText>(() => loadPrefs().qsoTheirText ?? "before");
  /** For the timer that adds the station's over to the log. */
  const theirMode = useRef(theirText);
  theirMode.current = theirText;
  const setTheirText = (next: TheirText) => {
    setTheirTextRaw(next);
    savePrefs({ ...loadPrefs(), qsoTheirText: next });
  };
  const [copyInput, setCopyInputRaw] = useState<CopyInput>(() => loadPrefs().qsoCopyInput ?? "text");
  /** For the timer that adds the station's over to the log. */
  const copyInputRef = useRef(copyInput);
  copyInputRef.current = copyInput;
  /** A change applies to the lines you are still copying. A locked copy
   *  keeps the way it was made. */
  const setCopyInput = (next: CopyInput) => {
    setCopyInputRaw(next);
    savePrefs({ ...loadPrefs(), qsoCopyInput: next });
    setLines((l) =>
      l.map((line) => (!line.you && line.mode === "copy" && !line.locked ? { ...line, input: next } : line)),
    );
  };
  /** The preferred mode: the kind of QSO a suggested CQ is for, and the one
   *  the guide's examples show. The QSO page's switch and the Examples set
   *  it, and so does a CQ that starts another kind. */
  const [guideKind, setGuideKindRaw] = useState<GuideId>(() => loadPrefs().qsoGuide ?? "cq");
  const setGuideKind = (next: GuideId) => {
    setGuideKindRaw(next);
    savePrefs({ ...loadPrefs(), qsoGuide: next });
  };
  const [hints, setHintsRaw] = useState<Hints>(() => loadPrefs().qsoHints ?? "off");
  const hintsRef = useRef(hints);
  hintsRef.current = hints;
  const setHints = (next: Hints) => {
    setHintsRaw(next);
    savePrefs({ ...loadPrefs(), qsoHints: next });
  };
  const [nextCaller, setNextCallerRaw] = useState<NextCaller>(() => loadPrefs().qsoNextCall ?? "consistent");
  const setNextCaller = (next: NextCaller) => {
    setNextCallerRaw(next);
    savePrefs({ ...loadPrefs(), qsoNextCall: next });
  };
  const [nextWaitSet, setNextWaitRaw] = useState<NextWait>(() => {
    const p = loadPrefs();
    return {
      sec: p.qsoNextCallSec ?? DEFAULT_WAIT.sec,
      lowSec: p.qsoNextCallRange?.lowSec ?? DEFAULT_WAIT.lowSec,
      highSec: p.qsoNextCallRange?.highSec ?? DEFAULT_WAIT.highSec,
    };
  });
  const setNextWait = (next: NextWait) => {
    setNextWaitRaw(next);
    savePrefs({ ...loadPrefs(), qsoNextCallSec: next.sec, qsoNextCallRange: { lowSec: next.lowSec, highSec: next.highSec } });
  };
  const [yourText, setYourTextRaw] = useState<YourText>(() => loadPrefs().qsoYourText ?? "sent");
  const setYourText = (next: YourText) => {
    setYourTextRaw(next);
    savePrefs({ ...loadPrefs(), qsoYourText: next });
  };
  const settings = useSettings();
  const settingsOpen = settings.open;
  const showSettings = () => settings.show("page");
  const [blurCall, setBlurCall] = useOnOff("qsoBlurCall", false);
  const [ragChew, setRagChew] = useOnOff("qsoRagChew", false);
  /** In a rag chew, the model writes your suggested reply. */
  const [modelHints, setModelHints] = useOnOff("qsoRagChewHints", false);
  const modelHintsRef = useRef(modelHints);
  modelHintsRef.current = modelHints;
  // On: the model loads with the page, not only once Settings is open.
  // Only once you accept the terms (see terms.ts).
  useEffect(() => {
    if (ragChew && agreed()) void wake();
  }, [ragChew]);
  /** Each QSO's rag chew so far, in English, as the model had it. */
  const chats = useRef(
    new Map<number, ChatTurn[]>(kept && Array.isArray(kept.chat) ? [[kept.qsoNo, [...kept.chat]]] : []),
  );
  /** Your suggested reply in a rag chew, from the model: `after` is the
   *  station's line it answers. Null when the model gave none it could use. */
  const [chatHint, setChatHint] = useState<{ n: number; after: string; reply: string | null } | null>(null);
  /** The station's rag chew line the model is writing, in QSO `n`: a row in
   *  the log shows it. `id` is the call that set it, so a call dropped by a
   *  stop never clears the next one's. */
  const [writing, setWriting] = useState<{ id: number; n: number } | null>(null);
  /** Your suggested reply the model is writing, to the station's line
   *  `after` in QSO `n`. */
  const [suggesting, setSuggesting] = useState<{ id: number; n: number; after: string } | null>(null);
  /** Counts the model's calls, for `writing` and `suggesting`. */
  const modelCalls = useRef(0);
  /** Counts each stop and pause, so a reply the model was still writing
   *  is dropped. */
  const hush = useRef(0);
  const [replayOnContinue, setReplayOnContinue] = useOnOff("qsoReplay", true);
  const [scriptReportOn, setScriptReportOn] = useOnOff("qsoScriptReport", false);
  const [playback, setPlaybackRaw] = useState<Playback>(() => loadPrefs().qsoPlayback ?? "always");
  const setPlayback = (next: Playback) => {
    setPlaybackRaw(next);
    savePrefs({ ...loadPrefs(), qsoPlayback: next });
  };
  const [lockCopy, setLockCopy] = useOnOff("qsoLockCopy", true);
  const [gradeTyping, setGradeTyping] = useOnOff("qsoGradeTyping", false);
  // Set from the console: __cwt.suggestedReplies().
  const pastHints = useSyncExternalStore(onSuggestedReplies, suggestedRepliesOn);
  const [allowEdits, setAllowEdits] = useOnOff("qsoAllowEdits", false);
  const [lockedShows, setLockedShowsRaw] = useState<LockedShows>(
    () => loadPrefs().qsoLockedShows ?? "nothing",
  );
  const setLockedShows = (next: LockedShows) => {
    setLockedShowsRaw(next);
    savePrefs({ ...loadPrefs(), qsoLockedShows: next });
  };
  const [showSpeed, setShowSpeed] = useOnOff("qsoShowSpeed", false);
  const [showTheirSpeed, setShowTheirSpeed] = useOnOff("qsoShowTheirSpeed", false);
  /** The log's scroll box. It keeps the newest line in view, unless you
   *  have scrolled up to read. */
  const logBox = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const qso = useRef<AnyQso>(kept?.qso ?? newQso(Math.random, "", speed, loadFriends()));
  /** Which QSO of the session is running, counted from 0. */
  const qsoNo = useRef(kept?.qsoNo ?? 0);
  /** The suggested reply on your turn, shown or not, as of the last render. */
  const replyRef = useRef<string | null>(null);
  /** The QSOs that are over. Their overs all show. */
  const [closed, setClosed] = useState<readonly number[]>(() => kept?.closed ?? []);
  /** Each QSO that is over, as it ended, for its report. */
  const [ends, setEnds] = useState<Readonly<Record<number, AnyQso>>>(() => kept?.ends ?? {});
  /** The logbook's rows opened to their lines, by QSO. */
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set());
  /** Your copy of each QSO's items, with the station's lines as Exchange. */
  const [items, setItems] = useState<Readonly<Record<number, Readonly<Record<string, string>>>>>(
    () => kept?.items ?? {},
  );
  /** A QSO that ends once the reply now playing ends. */
  const closing = useRef<number | null>(null);
  /** A QSO that has ended with your copy not yet graded. It closes when you
   *  start your next over, press Stop or ask for the grade. */
  const [finished, setFinished] = useState<number | null>(() => kept?.finished ?? null);
  /** The session was stopped, not paused: Start begins afresh. */
  const [stopped, setStopped] = useState(() => kept?.stopped ?? true);
  /** Pause, not Stop, is ending the session now. */
  const pausing = useRef(false);
  /** The end of a QSO, not Stop, is ending the session now. */
  const ending = useRef(false);
  /** Continue was pressed with Replay on Continue on: once the microphone
   *  is open, the station's last over plays again. */
  const replayOnStart = useRef(false);
  const replay = useRef<() => void>(() => {});
  /** The reply now waiting to go in the log, so a pause or a reload in the
   *  wait does not lose it. */
  const pending = useRef<Pending | null>(kept?.pending ?? null);
  const finishedRef = useRef<number | null>(null);
  finishedRef.current = finished;
  const closedRef = useRef(closed);
  closedRef.current = closed;
  /** Whether you copy QSO `n` as items in boxes: the station's lines show
   *  as Exchange, or did as it sent them. A script has no items. */
  const itemsIn = (n: number): boolean => {
    if (isScript(ends[n] ?? qso.current)) return false;
    return (
      items[n] !== undefined ||
      lines.some((l) => l.qso === n && !l.you && l.mode === "exchange") ||
      (theirText === "exchange" && !closed.includes(n))
    );
  };
  /** Whether the lines of QSO `n` are hidden for its items: Exchange, and
   *  not over. */
  const headless = (n: number): boolean => theirText === "exchange" && !closed.includes(n) && itemsIn(n);
  /** Whether QSO `n` shows its boxes: its lines are hidden, and the station
   *  has answered. Before that, nothing you send is a QSO yet. */
  const boxesFor = (n: number): boolean => headless(n) && lines.some((l) => l.qso === n && !l.you);

  /** End QSO `n`: everything in it shows, and your copy is graded. */
  const close = useCallback((n: number) => {
    setClosed((c) => (c.includes(n) ? c : [...c, n]));
    setFinished((f) => (f === n ? null : f));
  }, []);
  /** The station's over now playing, as a line, and how many of its
   *  characters have been sent. */
  const [playing, setPlaying] = useState<{ line: number; shown: number } | null>(null);
  /** When each character of the over now playing ends, in seconds. */
  const charEnds = useRef<number[]>([]);
  /** How fast the station sends, after QRS or QRQ. */
  const [theirSpeed, setTheirSpeed] = useState<Speed>(() => kept?.theirSpeed ?? speed);
  /** The key the station sent its last line on, for the line under the log. */
  const theirFist = [...lines].reverse().find((l) => !l.you)?.fist;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const afterReply = useRef<() => void>(() => {});
  /** The last over answered. */
  const answered = useRef(-1);

  const player = useMemo(
    () =>
      createPlayer({
        onProgress: (t) => {
          const shown = charEnds.current.filter((end) => end <= t).length;
          setPlaying((p) => (p && p.shown !== shown ? { ...p, shown } : p));
        },
        onEnded: (reason) => {
          setPlaying(null);
          if (reason === "done") afterReply.current();
        },
      }),
    [],
  );
  useEffect(() => () => player.destroy(), [player]);

  /* Playing a line or a whole QSO again, once the microphone is off. A player
     of its own: the one above moves the QSO on when a line ends. */
  const [replaying, setReplaying] = useState<string | null>(null);
  /** The station's pitch dialog is open: ⋯ on its line, in the QSO under way. */
  const [pitchDialog, setPitchDialog] = useState(false);
  /** The slot selected last: its line and its place in the line. Kept
   *  without a render: the page's next one shows it. */
  const selected = useRef<{ line: number; slot: number } | null>(null);
  /** What happens when a line played again ends. */
  const replayEnded = useRef<() => void>(() => {});
  const listen = useMemo(
    () =>
      createPlayer({
        onEnded: () => {
          setReplaying(null);
          replayEnded.current();
        },
      }),
    [],
  );
  useEffect(() => () => listen.destroy(), [listen]);
  /** Your overs as recorded, by line, with the wait before each cut. Kept
   *  in the browser too, so a reload can still play them. */
  const yourAudio = useRef(new Map<number, Clip>());
  /** Bumped when the overs kept come back after a reload, to show them. */
  const [, setOversBack] = useState(0);
  useEffect(() => {
    // No log came back, so any overs kept belong to nothing.
    if (!kept) {
      void forgetQsoOvers();
      return;
    }
    let live = true;
    void recallQsoOvers().then((overs) => {
      if (!live || overs.size === 0) return;
      for (const [line, clip] of overs) if (!yourAudio.current.has(line)) yourAudio.current.set(line, clip);
      setOversBack((n) => n + 1);
    });
    return () => {
      live = false;
    };
    // Once, for the log the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* How loud the station plays: the practice page's listening level, kept in
     the same preference. */
  const [gainDb, setGainDbRaw] = useState(() => loadPrefs().gainDb ?? 0);
  const setGainDb = (next: number) => {
    setGainDbRaw(next);
    savePrefs({ ...loadPrefs(), gainDb: next });
  };
  useEffect(() => player.setGainDb(gainDb), [player, gainDb]);
  useEffect(() => listen.setGainDb(gainDb), [listen, gainDb]);

  /* QSB on the station, and the band noise under it. The same preferences
     as the Copy page's. The sliders' settings, and what plays: nothing
     added while the band is switched off. */
  const [qsbShown, setQsbDbRaw] = useState(() => loadPrefs().qsbDb ?? 0);
  const setQsbDb = (next: number) => {
    setQsbDbRaw(next);
    savePrefs({ ...loadPrefs(), qsbDb: next });
  };
  /** Each station's fading, by call and depth, so its next over fades on
   *  from where the last one was. */
  const fades = useRef(new Map<string, Fade>());
  const fadeFor = (call: string): Fade => {
    const key = `${call}|${qsbDb}`;
    let fade = fades.current.get(key);
    if (!fade) fades.current.set(key, (fade = fadeOf(qsbDb, seedOf(call))));
    return fade;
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
  const [bandShown, setBandPlays] = useOnOff("bandOn", true);
  const [agcShown, setAgcRaw] = useState<AgcMode>(() => loadPrefs().agc ?? "fast");
  const setAgc = (next: AgcMode) => {
    setAgcRaw(next);
    savePrefs({ ...loadPrefs(), agc: next });
  };
  const { pitch: pitchShown, setPitch } = usePitchRange();
  /* What plays: the sound settings as they were when the sound settings
     last closed. Making the band again takes a few hundred ms, so it waits
     for them to close, and Preview plays the changes in the meantime. */
  const soundOpen = useSoundPanelOpen();
  /* While recording, the band settings are barred, and a change made before
     waits too: it plays once you pause, not in the middle of your sending.
     Set once the recorder is, below. */
  const [recording, setRecording] = useState(false);
  const { qsbSet, noiseSet, qrnSet, qrmSet, bandPlays, agc, pitch } = useHeld(
    { qsbSet: qsbShown, noiseSet: noiseShown, qrnSet: qrnShown, qrmSet: qrmShown, bandPlays: bandShown, agc: agcShown, pitch: pitchShown },
    soundOpen || recording,
  );
  const { qsbDb, noiseDb, qrn, qrmDb } = asPlayed(
    { qsbDb: qsbSet, noiseDb: noiseSet, qrn: qrnSet, qrmDb: qrmSet },
    bandPlays,
  );
  /** What the sound settings show, as `asPlayed` plays them. */
  const soundShown = asPlayed({ qsbDb: qsbShown, noiseDb: noiseShown, qrn: qrnShown, qrmDb: qrmShown }, bandShown);
  const preview = usePreview({
    sound: { ...soundShown, agc: agcShown, pitch: pitchShown },
    speed,
    gainDb,
    open: soundOpen,
    onStart: () => {
      player.stop();
      listen.stop();
    },
  });
  // A line played, or played again, stops Preview.
  useEffect(() => {
    if (playing !== null || replaying !== null) preview.setMode(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, replaying]);
  const [bandNoise, setBandNoise] = useOnOff("qsoBandNoise", true);
  const keyStyle = useKeyStyle();
  const [breakInMs, setBreakInMsRaw] = useState(() => loadPrefs().qsoBreakInMs ?? DEFAULT_BREAK_IN_MS);
  const setBreakInMs = (next: number) => {
    setBreakInMsRaw(next);
    savePrefs({ ...loadPrefs(), qsoBreakInMs: next });
  };
  const hasBand = anyBand({ noiseDb, qrn, qrmDb });
  const hasBandShown = anyBand(soundShown);
  /* The band's parts, each made again only when what it is made from
     changes. A level slider only mixes them again, which is quick, so it
     plays as it moves. They are made from the sliders' settings, and kept
     while the band is switched off, so switching it on is quick too. */
  const [bandSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  // The band noise's pitch: the middle of the stations' pitches.
  const bandHz = (pitch.lowHz + pitch.highHz) / 2;
  const partOptions = (): PartOptions => ({
    n: BAND_SEC * BAND_RATE,
    rate: BAND_RATE,
    toneHz: bandHz,
    peak: THEIR_PEAK,
    qrn: qrnSet,
    qsbDb: qsbSet,
    seed: bandSeed,
    qrmLines,
  });
  const noiseIsOn = noiseOn(noiseSet);
  const qrmIsOn = qrmOn(qrmSet);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const noise = useMemo(() => (noiseIsOn ? noisePart(partOptions()) : null), [noiseIsOn, bandHz]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const crashes = useMemo(() => qrnPart(partOptions()), [qrnSet, bandHz]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const qrm = useMemo(() => (qrmIsOn ? qrmPart(partOptions()) : null), [qrmIsOn, qsbSet, bandHz]);
  /** The band as one track: its parts, mixed at the sliders' levels, and
   *  through the AGC on its own. How the AGC hears it goes with it: a
   *  station's line works out the AGC on the station and the band from it. */
  const bandMix = useMemo<{ band: Band; agc: BandAgc } | null>(() => {
    if (!hasBand) return null;
    const samples = mixBand(BAND_SEC * BAND_RATE, { noise, qrn: crashes, qrm }, { noiseDb, qrmDb });
    const loudDb = loudnessDb(samples, BAND_RATE, THEIR_PEAK);
    const gainDb = agcGainDb(loudDb, agc);
    if (agc !== "off") applyGainDb(samples, BAND_RATE, gainDb);
    return { band: { samples, rate: BAND_RATE }, agc: { loudDb, gainDb } };
  }, [hasBand, noise, crashes, qrm, noiseDb, qrmDb, agc]);
  const band = bandMix?.band ?? null;

  /** The next station in a run, about to call. */
  const nextCall = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The wait between QSOs in a run is on. No suggested reply shows until
   *  it ends: a station calls, or the page says nobody did. */
  const [callerDue, setCallerDue] = useState(false);
  /** No station is about to call. */
  const clearNext = () => {
    if (nextCall.current !== null) clearTimeout(nextCall.current);
    nextCall.current = null;
    setCallerDue(false);
  };
  /** How long the wait between QSOs in a run is, and whether a station
   *  calls at its end. Drawn once for each wait. */
  const nextWait = useRef<NextCall | null>(null);
  const quiet = useCallback(() => {
    hush.current++;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    clearNext();
    player.stop();
    setPhase("listening");
    // What the model is still writing is dropped: its robot goes.
    setWriting(null);
    setSuggesting(null);
  }, [player]);

  /** Pause, for the Enter key: bound below, once the recorder is. */
  const pauseRef = useRef<() => void>(() => {});
  const pauseKey = useCallback(() => pauseRef.current(), []);
  /** R, and Enter while paused: what the button beside them does, Start or
   *  Continue. */
  const goRef = useRef<() => void>(() => {});
  const goKey = useCallback(() => goRef.current(), []);
  /** R in a session: your turn again, or a script from the top. Bound
   *  below, once the recorder is. */
  const restartRef = useRef<() => void>(() => {});
  const restartKey = useCallback(() => restartRef.current(), []);

  const rec = useRecorder({
    deviceId,
    adapter: true,
    follow: true,
    onClip: () => {},
    onError,
    onStart: quiet,
    onEnterKey: pauseKey,
    onStartKey: goKey,
    onRestartKey: restartKey,
    // Only read with nothing recording, so this is paused.
    enterStarts: !stopped && lines.length > 0,
    startKey: true,
    maxSeconds: MAX_OVER_SEC,
  });
  const { recorder } = rec;
  useEffect(() => setRecording(recorder !== null), [recorder]);

  /* The band noise on its own, all through a session, when asked for. */
  /* Played by the recorder, which cuts it the moment you key: see BandGate. */
  const gate = recorder?.band ?? null;
  const bandOn = bandNoise && band !== null && gate !== null;
  useEffect(() => gate?.set(bandOn ? band : null), [gate, bandOn, band]);
  useEffect(() => gate?.level(Math.pow(10, gainDb / 20)), [gate, gainDb]);
  useEffect(() => gate?.arm(phase === "listening"), [gate, phase]);
  useEffect(() => gate?.delay(breakInMs / 1000), [gate, breakInMs]);

  // Stopping the session stops the reply too, and ends the QSO. Not on
  // the first render: a QSO a reload brought back stays open to go on with.
  const hadRecorder = useRef(false);
  useEffect(() => {
    if (recorder) {
      hadRecorder.current = true;
      micLog("qso: session", {
        rate: recorder.rate,
        speed,
        copy: copyMode,
        length,
        deviceId: deviceId ? `${deviceId.slice(0, 8)}…` : "(default input)",
        calibration: profiles.find((p) => p.id === profileId)?.nickname ?? "(none)",
        applied: calibration,
      });
      if (replayOnStart.current) {
        replayOnStart.current = false;
        replay.current();
      }
      return;
    }
    if (!hadRecorder.current) return;
    hadRecorder.current = false;
    quiet();
    // A line played again stops with the session too.
    listen.stop();
    // Paused: the QSO stays open, to go on with.
    if (pausing.current) {
      pausing.current = false;
      return;
    }
    setStopped(true);
    // Stopped because the QSO ended: it is closed already, or waits for your
    // copy.
    if (ending.current) {
      ending.current = false;
      return;
    }
    const now = qso.current;
    const n = qsoNo.current;
    if (finishedRef.current !== null) close(finishedRef.current);
    // Stopped as a station called, before you sent or copied a thing: it
    // goes, so it does not show as a QSO you missed.
    const its = lines.filter((l) => l.qso === n);
    if (its.length > 0 && its.every((l) => !l.you && !l.typed.trim() && !l.slots?.some((c) => c.trim()))) {
      setLines((l) => l.filter((line) => line.qso !== n));
      return;
    }
    // Stopped mid-QSO: its report is of the QSO as far as it went.
    setEnds((e) => (e[n] ? e : { ...e, [n]: now }));
    close(n);
    // Read as it is when the session stops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder, quiet, close]);

  const source = useMemo(
    () => (recorder ? { recorder, ...speed } : null),
    [recorder, speed],
  );
  /* The calibration in use, as the decoder takes it: the microphone's, and
     none for the Vail adapter. */
  const keyed = rec.keyed;
  const calibration = useMemo(() => {
    const profile = profileForSource(profiles.find((p) => p.id === profileId) ?? null, !keyed);
    return profile ? calibrationOf(profile) : null;
  }, [profiles, profileId, keyed]);
  /* The words your next over may hold, to read your spacing by: yours from
     User, and the station's call and name. */
  const user = loadUser();
  const them = qso.current.them;
  // With rag chew on, the words of a chat too, and every word the station
  // has sent in this QSO: an answer to its question uses its words.
  const theirWords = ragChew
    ? lines
        .filter((l) => !l.you && l.qso === qsoNo.current)
        .map((l) => l.text.replace(/[?.,]/g, " "))
        .join(" ")
    : "";
  const words = useMemo(
    () =>
      vocabulary([
        user.callsign, user.name, user.qthCity, user.qthRegionShort, user.cwopsNumber, them.call, them.name,
        ...(ragChew ? CHAT_WORDS : []), theirWords,
      ]),
    [user.callsign, user.name, user.qthCity, user.qthRegionShort, user.cwopsNumber, them.call, them.name, ragChew, theirWords],
  );
  // Once the station in a contest or POTA QSO has sent its exchange, your TU
  // ends the QSO: a line that ends on a sign-off or your call ends at once,
  // so the station's 73 and the next caller come right behind it.
  const closingRun = isRun(qso.current) && qso.current.stage === "exchanged";
  const endWords = useMemo(
    () => (closingRun ? [...RUN_END_WORDS, ...(user.callsign ? [user.callsign.trim().toUpperCase()] : [])] : []),
    [closingRun, user.callsign],
  );
  const copy = useLiveCopy(source, phase === "listening", lenient, calibration, words, endWords);
  /* You are typing in a copy box. Nothing is dropped and nothing starts over:
     what the decoder reads still counts, in case you are sending as well.
     Only the line that shows your sending hides, so noise on the input does
     not appear under the box as you type. */
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = () => {
    setTyping(true);
    if (typingTimer.current !== null) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      typingTimer.current = null;
      setTyping(false);
    }, TYPING_QUIET_MS);
  };
  useEffect(
    () => () => {
      if (typingTimer.current !== null) clearTimeout(typingTimer.current);
    },
    [],
  );

  afterReply.current = () => {
    timer.current = setTimeout(() => {
      timer.current = null;
      // A new station has not sent yet, so no speed of its own shows. Its
      // first over sets it.
      // In a run, the last station's speed stays until the next one sends,
      // so its line keeps its place through the short wait between them.
      if (!qso.current.last && !isRun(qso.current)) setTheirSpeed(speed);
      // The last over of a QSO in a run has played: the QSO is over, and the
      // run goes on.
      if (closing.current !== null && isRun(qso.current)) {
        const n = closing.current;
        closing.current = null;
        // The wait for the next station counts from the end of this line.
        endInRun(n, AFTER_REPLY_MS);
        return;
      }
      // The last over has played: now the QSO is over, and the session stops,
      // so it can be played back. With copy to grade, it waits for you to
      // finish typing.
      if (closing.current !== null) {
        const n = closing.current;
        closing.current = null;
        endQso(n);
        return;
      }
      recorder?.restart();
      setPhase("listening");
    }, AFTER_REPLY_MS);
  };

  /** QSO `n` is over, and the session stops, so it can be played back.
   *  With copy to grade, it waits for you to finish typing. */
  /** The QSOs reported done. A QSO ends once, but more than one path can end it. */
  const reported = useRef(new Set<number>());
  const countDone = (n: number) => {
    if (reported.current.has(n)) return;
    reported.current.add(n);
    usage.qsoDone(ragChew);
  };
  const endQso = (n: number) => {
    countDone(n);
    if (copyIn(n)) {
      setFinished(n);
      setNote("Finish your copy.");
    } else {
      close(n);
      setNote("");
    }
    ending.current = true;
    void rec.discard();
  };

  /** Whether QSO `n` has copy of yours to grade: a line to copy, or items
   *  to fill in. */
  const copyIn = (n: number) => lines.some((l) => l.qso === n && !l.you && l.mode === "copy") || itemsIn(n);
  /** Whether the station's last line in QSO `n` is a line to copy that you
   *  have not locked, or its items are still open to fill in. */
  const copyDue = (n: number) => {
    if (itemsIn(n)) return !closedRef.current.includes(n);
    const last = [...lines].reverse().find((l) => l.qso === n && !l.you);
    return !!last && last.mode === "copy" && !last.locked;
  };

  /** QSO `n` of a run is over. Its copy is graded now, or when you start
   *  your next over if there is copy to finish. You go on sending, and the
   *  next station calls after its wait unless you send first: once your
   *  copy is locked, with copy to finish. `sinceMs` is how long ago the
   *  last line ended. */
  const endInRun = (n: number, sinceMs = 0) => {
    countDone(n);
    if (copyIn(n)) setFinished(n);
    else close(n);
    setNote(copyDue(n) ? "Finish your copy." : "");
    recorder?.restart();
    setPhase("listening");
    nextWait.current = whenNext(nextCaller, nextWaitSet, Math.random);
    waitForNext(sinceMs);
  };

  /** In a run between QSOs, the next station calls after its wait unless
   *  you send first, or nobody does. `sinceMs` of the wait has gone by. */
  const waitForNext = (sinceMs = 0) => {
    const wait = (nextWait.current ??= whenNext(nextCaller, nextWaitSet, Math.random));
    clearNext();
    // Not until your copy of the station's last line is locked. Locking it
    // calls this.
    if (finishedRef.current !== null && copyDue(finishedRef.current)) return;
    setCallerDue(true);
    nextCall.current = setTimeout(
      () => {
        nextCall.current = null;
        setCallerDue(false);
        callNext.current();
      },
      Math.max(0, wait.sec * 1000 - sinceMs),
    );
  };

  /** The next station in a run calls, if you have not begun to send. */
  const callNext = useRef<() => void>(() => {});
  callNext.current = () => {
    const now = qso.current;
    if (!recorder || phase !== "listening" || !isRun(now) || now.stage !== "waiting") return;
    if (isSending(copy.text)) return;
    // Nobody calls until a station has heard your call.
    if (!now.you) return;
    // Nobody calls this time: you call CQ again.
    if (nextWait.current?.calls === false) {
      setNote("No answer. Call CQ again.");
      return;
    }
    nextWait.current = null;
    const turn = callIn(now);
    qso.current = turn.qso;
    // The QSO before is done with: its copy is graded, and its report shows.
    if (finishedRef.current !== null) close(finishedRef.current);
    setNote("");
    // The wait set in Settings is the whole pause: no reply delay on top.
    sendReply(turn.reply!, turn.qso.them, turn.qso.speed, qsoNo.current, null, false, 0);
  };

  /* Your copy of the station's last line is locked or graded, between QSOs
     in a run: the next station calls after its wait. Opened again to edit,
     it waits again. */
  const due = finished !== null && copyDue(finished);
  useEffect(() => {
    const now = qso.current;
    if (!recorder || phase !== "listening" || !isRun(now) || now.stage !== "waiting") return;
    if (due) {
      clearNext();
    } else if (nextCall.current === null) {
      setNote("");
      waitForNext();
    }
    // On a lock or an unlock, not on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due]);

  /** A script that opens with the station's line: it sends now. */
  const openScriptNow = () => {
    const now = qso.current;
    if (!isScript(now) || !stationFirst(now) || now.at !== 0) return;
    const turn = openScript(now);
    qso.current = turn.qso;
    if (turn.ended) closing.current = qsoNo.current;
    sendReply(turn.reply!, turn.qso.them, turn.qso.speed, qsoNo.current, null);
  };
  /* It sends as the session starts, as the next station in a run calls. */
  useEffect(() => {
    if (recorder && phase === "listening") openScriptNow();
  }, [recorder, phase]);

  /* R in a session restarts your turn. In a script, before you key, it
     starts the script over: the station stops, the attempt stays in the log
     as a QSO of its own, and the script goes again from its first line. */
  restartRef.current = () => {
    const now = qso.current;
    if (!recorder) return;
    if (!isScript(now) || (phase === "listening" && isSending(copy.text))) {
      rec.restart();
      return;
    }
    quiet();
    pending.current = null;
    closing.current = null;
    setPlaying(null);
    const n = qsoNo.current;
    if (lines.some((l) => l.qso === n)) {
      setEnds((e) => ({ ...e, [n]: now }));
      close(n);
      qsoNo.current++;
    }
    qso.current = fromTop(now);
    setNote("");
    rec.restart();
    openScriptNow();
  };

  /** The station's over: after a short wait, it goes in the log and plays.
   *  `again` is a line already in the log to play once more, rather than a
   *  new one. `delaySec` sets the wait, in place of a reply's own. */
  const sendReply = (
    reply: string,
    station: Station,
    at: Speed,
    n: number,
    again: number | null,
    model = false,
    delaySec?: number,
  ) => {
    // Paddle sets the station's key, when it sets the keys.
    const them = withKeys(station, keyStyle.keys);
    // Station pitch sets where in the band the station sends, unless its
    // pitch was set by hand.
    const toneHz = them.pitchHz ?? pitchIn(them.toneHz, pitch);
    setPhase("waiting");
    if (again === null) pending.current = { reply, them, at, n, ...(model ? { model } : {}) };
    const [lo, hi] = REPLY_DELAY_SEC;
    timer.current = setTimeout(
      () => {
        timer.current = null;
        focusBefore.current = document.activeElement;
        setPhase("playing");
        const timeline = idealTimeline(reply, targetTiming(at.charWpm, at.farnsworthWpm), {}, them.fist);
        charEnds.current = timeline.chars.map((c) => c.t1);
        if (again !== null) {
          setPlaying({ line: again, shown: 0 });
        } else {
          pending.current = null;
          // The model's line takes the place of its robot in the log.
          if (model) setWriting(null);
          // Your over went in the log at least one render ago.
          setPlaying({ line: lineCount.current, shown: 0 });
          setLines((l) => [
            ...l,
            {
              who: them.call,
              text: reply,
              you: false,
              qso: n,
              typed: "",
              slots: [],
              input: copyInputRef.current,
              mode: theirMode.current,
              locked: false,
              sentWpm: sentSpeed(at, them.fist),
              toneHz,
              ...(them.fist ? { fist: them.fist } : {}),
              ...(model ? { model: true as const } : {}),
            },
          ]);
        }
        setTheirSpeed(at);
        player.playTarget(timeline, {
          peak: THEIR_PEAK,
          padSec: 0.1,
          voice: { toneHz, filterQ: 3 },
          air: {
            // On the page's clock, so the fading runs on between overs.
            ...(qsbDb > 0 ? { fade: { fade: fadeFor(them.call), atSec: performance.now() / 1000 } } : {}),
            // With the over, unless the band already plays it.
            ...(band && !bandOn ? { band } : {}),
            ...(bandMix && agc !== "off"
              ? {
                  agc: {
                    mode: agc,
                    band: bandMix.agc,
                    ...(bandOn && gate ? { onDuck: gate.duck, bandAt: gate.bandAt } : {}),
                  },
                }
              : {}),
          },
        });
      },
      (delaySec ?? lo + Math.random() * (hi - lo)) * 1000,
    );
  };

  /* Going on after a pause or a reload: you hear where the QSO was. A reply
     the pause cut off before it went in the log goes in now. Otherwise the
     station's line last in the log plays again, and nothing is added. Not
     when your over is last, with no reply to it, nor once the QSO is over. */
  replay.current = () => {
    const due = pending.current;
    if (due) {
      sendReply(due.reply, due.them, due.at, due.n, null, due.model);
      return;
    }
    const n = qsoNo.current;
    let at = lines.length - 1;
    while (at >= 0 && lines[at]!.qso !== n) at--;
    const line = lines[at];
    if (!line || line.you) return;
    const speed = line.sentWpm
      ? { charWpm: line.sentWpm.charWpm, farnsworthWpm: line.sentWpm.farnsworthWpm }
      : qso.current.speed;
    sendReply(line.text, qso.current.them, speed, n, at);
  };

  /* You have begun sending: see `isSending`. Only characters read back, not
     one still being keyed. */
  const sending =
    phase === "listening" &&
    copy.turn !== answered.current &&
    isSending(copy.text);


  /* You have begun sending with the cursor in your copy: the box lets go,
     so R redoes your sending. The cursor waits just before the box, so Tab
     goes back into it. When the station next sends, a box you are in keeps
     the cursor, even from a new line's box. Otherwise the box you left has
     it back, unless a new line's box has taken it. */
  const letGo = useRef<{ box: HTMLInputElement; stop: HTMLElement | null } | null>(null);
  /** What had the cursor just before the station's line began. */
  const focusBefore = useRef<Element | null>(null);
  useEffect(() => {
    if (!sending) return;
    const box = document.activeElement;
    if (!(box instanceof HTMLInputElement) || !box.closest(".qsolog")) return;
    const stop = box.closest("li")?.querySelector<HTMLElement>(".focusstop") ?? null;
    letGo.current = { box, stop };
    if (stop) stop.focus({ preventScroll: true });
    else box.blur();
  }, [sending]);
  useEffect(() => {
    if (phase !== "playing") return;
    const before = focusBefore.current;
    const left = letGo.current;
    focusBefore.current = null;
    letGo.current = null;
    const open = (el: unknown): el is HTMLInputElement =>
      el instanceof HTMLInputElement && el.isConnected && !el.disabled && !el.readOnly;
    if (open(before)) {
      if (document.activeElement !== before) before.focus();
      return;
    }
    if (!left || !open(left.box)) return;
    const now = document.activeElement;
    if (now && now !== document.body && now !== left.stop) return;
    left.box.focus();
  }, [phase]);

  /* Your next over has begun: the copy of the QSO before is done. */
  useEffect(() => {
    if (finished === null || !sending) return;
    close(finished);
    setNote("");
  }, [finished, sending, close]);

  /* The QSO is over and every box holds something: your copy is graded once
     you stop typing, with no Enter. */
  useEffect(() => {
    if (finished === null || typing || !itemsIn(finished)) return;
    const typedIn = items[finished] ?? {};
    if (!itemLabels(ends[finished] ?? qso.current).every((label) => (typedIn[label] ?? "").trim())) return;
    close(finished);
    setNote("");
    // On the end of the QSO, a pause in typing, or a box changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, typing, items]);

  /* You have started sending: with Lock on, your copy of the station's overs
     can no longer change. */
  useEffect(() => {
    if (!lockCopy || !sending) return;
    setLines((l) =>
      l.some((line) => !line.you && line.mode === "copy" && !line.locked)
        ? l.map((line) => (!line.you && line.mode === "copy" ? { ...line, locked: true } : line))
        : l,
    );
  }, [lockCopy, sending]);

  /* Your over is done: answer it. */
  useEffect(() => {
    if (!copy.over || phase !== "listening" || !recorder) return;
    if (copy.turn === answered.current) return;
    answered.current = copy.turn;
    const heard = copy.text.trim();
    // The over as the decoder had it, kept for the debug download.
    {
      const audio = recorder.since(0);
      keepDebugAudio(`over ${qsoNo.current}: ${heard || "(nothing)"}`, audio, recorder.rate);
      micLog("qso: over", {
        heard,
        sentWpm: copy.sentWpm,
        seconds: Number((audio.length / recorder.rate).toFixed(2)),
        // The same over at each step: recorded, read, sent to the decoder,
        // dropped while the station played, and received by the decoder.
        recorded: audio.length,
        ...copy.flow,
        lenient,
        speed,
      });
    }
    // One character alone is noise on the line, a click or a bump of the key,
    // not a turn. Not answered, and the turn starts over. K, R and ? alone
    // are answers, so they still count.
    if (NOISE_RE.test(heard)) {
      recorder.restart();
      return;
    }
    const user = loadUser();
    const turn = respond(qso.current, heard, {
      ear: { lenient, saved: user.callsign },
      region: user.qthRegionShort,
      speed,
      length:
        length !== "mixed"
          ? length
          : piecesStation.current
            ? "pieces"
            : Math.random() < 0.5
              ? "full"
              : "short",
    });
    const them = turn.qso.them;
    const n = qsoNo.current;
    // After the exchange, where the station would begin to sign, the model
    // writes its line, and the QSO stays where it was. Your 73 or SK still
    // ends it as before. The line that completes the exchange gets the
    // model's line too, in place of the station's sign-off.
    const before = qso.current;
    const completes = !isRun(before) && !isScript(before) && before.stage !== "signing" && turn.qso.stage === "signing";
    const chatting =
      ragChew &&
      agreed() &&
      modelState().kind === "ready" &&
      !isRun(before) &&
      !isScript(before) &&
      !turn.ended &&
      (completes || chatsOn(before, heard, { lenient, saved: user.callsign }));
    const chatFrom = completes ? ({ ...turn.qso, stage: "exchanged", last: (before as Qso).last } as Qso) : before;
    const sent: Line = {
      // Your own call: what the station copied of it shows in the report.
      who: user.callsign.trim().toUpperCase() || turn.qso.you || "You",
      text: heard,
      you: true,
      qso: n,
      typed: "",
      mode: "before",
      locked: false,
      sentWpm: copy.sentWpm,
      ...(replyRef.current ? { hint: replyRef.current } : {}),
    };

    qso.current = turn.ended ? following(turn.qso, Math.random, speed) : chatting ? chatFrom : turn.qso;
    // A CQ that started another kind of QSO makes it the preferred mode.
    const started = kindOf(turn.qso);
    if (started && started !== guideKind) setGuideKind(started);
    if (turn.ended) {
      const done = turn.qso;
      setEnds((e) => ({ ...e, [n]: done }));
      qsoNo.current++;
      piecesStation.current = Math.random() < MIXED_PIECES;
    }
    const at = turn.qso.speed;
    const clip = trimmed({ samples: recorder.since(0), rate: recorder.rate });
    setLines((l) => {
      yourAudio.current.set(l.length, clip);
      void keepQsoOver(l.length, clip.samples, clip.rate);
      return [...l, sent];
    });

    if (turn.reply === null) {
      // Your TU ended a QSO in a run, and the station sends nothing back.
      // Your line ended a script.
      if (turn.ended) {
        if (isRun(turn.qso)) endInRun(n);
        else endQso(n);
        return;
      }
      setNote("No answer. Call CQ again.");
      recorder.restart();
      return;
    }
    if (turn.ended) closing.current = n;
    // In a contest or POTA QSO, the 73 after your TU comes right behind it.
    const [lo, hi] = SIGN_OFF_DELAY_SEC;
    const delaySec = turn.ended && isRun(turn.qso) ? lo + Math.random() * (hi - lo) : undefined;

    setNote("");
    if (chatting) {
      void chatReply(chatFrom as Qso, heard, copy.sentWpm, n, () => {
        // No line from the model: the station answers as the scripts have it.
        qso.current = turn.qso;
        if (turn.reply === null) {
          recorder.restart();
          return;
        }
        sendReply(turn.reply, them, at, n, null);
      });
      return;
    }
    sendReply(turn.reply, them, at, n, null, false, delaySec);
  }, [copy.over, copy.text, copy.turn, phase, recorder, player, speed, lenient, length, ragChew]);

  /** The station's rag chew line to `heard`, from the model. A line that is
   *  not words, reads yours back, takes your details as its own, or opens as
   *  its last one did, is written again once. `fallback` sends the scripts'
   *  line instead. The log shows the robot from the start until the line is
   *  in the log, or until `fallback`. */
  const chatReply = async (q: Qso, heard: string, yourWpm: SentWpm | null, n: number, fallback: () => void) => {
    setPhase("waiting");
    const id = ++modelCalls.current;
    setWriting({ id, n });
    const done = () => setWriting((w) => (w?.id === id ? null : w));
    const hushed = hush.current;
    const user = loadUser();
    // On the key Paddle gives it, as `sendReply` sends the line: the same
    // call and habit pick the same key there.
    const them = withKeys(q.them, keyStyle.keys);
    const d = detailsOf(them);
    const said = toEnglish(heard, [them.call, q.you, user.callsign.trim().toUpperCase()].filter(Boolean));
    const turns: ChatTurn[] = [...(chats.current.get(n) ?? []), { role: "user", content: said }];
    const system = systemPrompt(them, d, user, { wpm: q.speed.farnsworthWpm, yourWpm: yourWpm?.farnsworthWpm ?? null });
    let english: string | null = null;
    let line = "";
    for (let tries = 0; tries < 2 && !line; tries++) {
      english = await chat(system, turns);
      const cw = english ? toCw(unlabeled(english)) : "";
      const why = rejected(english, cw, heard, d, q.last);
      if (!why) line = cw;
      llmLog("qso: rag chew", { system: tries === 0 && turns.length === 1 ? system : undefined, said, english, cw, kept: !!line, why });
    }
    if (hush.current !== hushed || qsoNo.current !== n) return done();
    if (!line) {
      done();
      return fallback();
    }
    // The line as toCw had it: a "Lynn:" the model wrote before it stays out of the history.
    const chatted: ChatTurn[] = [...turns, { role: "assistant", content: unlabeled(english!) }];
    chats.current.set(n, chatted);
    qso.current = { ...q, last: line };
    sendReply(line, them, q.speed, n, null, true);
    // While the line plays, the model writes your reply to it.
    if (hintsRef.current !== "off" && modelHintsRef.current) void suggestReply(q, chatted, line, n);
  };

  /** Your suggested reply to the station's rag chew line `after`, from the
   *  model. */
  const suggestReply = async (q: Qso, turns: readonly ChatTurn[], after: string, n: number) => {
    const hushed = hush.current;
    const id = ++modelCalls.current;
    setSuggesting({ id, n, after });
    const user = loadUser();
    const english = await suggest(replyPrompt(q.them, user), yourTurn(q.them, user, turns));
    const cw = english ? toCw(unlabeled(english)) : "";
    const why = english === null ? "error" : cw ? null : notWords(english) ? "morse" : "empty";
    llmLog("qso: suggested reply", { english, cw, why });
    setSuggesting((w) => (w?.id === id ? null : w));
    if (hush.current !== hushed || qsoNo.current !== n) return;
    setChatHint({ n, after, reply: cw || null });
  };

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  /* A new session clears the page only once the microphone is open, before
     that render is painted: what was on the page, the guide or the last
     session's log, stays until then, and the session's controls replace it
     in one step. If the microphone does not open, nothing has changed. */
  const freshOnStart = useRef(false);
  /** The microphone is opening: the button says so at once, so the click
   *  is seen to land while the page waits to swap. */
  const [starting, setStarting] = useState(false);
  /** A script to work as the next session's QSO, set by Script. */
  const scriptNext = useRef<AnyQso | null>(null);
  /** The script last saved: Restart, and Start after it ends, work it again
   *  from the top. Clear forgets it. */
  const scriptLast = useRef<ScriptQso | null>(null);
  const fresh = useRef<() => void>(() => {});
  fresh.current = () => {
    setStopped(false);
    setLines([]);
    yourAudio.current.clear();
    void forgetQsoOvers();
    setNote("");
    setClosed([]);
    setEnds({});
    setItems({});
    setOpened(new Set());
    setPlaying(null);
    setWriting(null);
    setSuggesting(null);
    qsoNo.current = 0;
    closing.current = null;
    setFinished(null);
    qso.current = scriptNext.current ?? newQso(Math.random, "", speed, loadFriends());
    scriptNext.current = null;
    setTheirSpeed(speed);
    answered.current = -1;
  };
  useLayoutEffect(() => {
    if (!recorder || !freshOnStart.current) return;
    freshOnStart.current = false;
    fresh.current();
  }, [recorder]);
  const start = () => {
    // A script, under way or the last saved, goes again from the top.
    const now = qso.current;
    if (!scriptNext.current) scriptNext.current = isScript(now) ? fromTop(now) : scriptLast.current;
    listen.stop();
    player.wake();
    replayOnStart.current = false;
    freshOnStart.current = true;
    setStarting(true);
    void rec.start().finally(() => setStarting(false));
  };

  /** Script: the text in the dialog, or null while it is closed. */
  const [scriptDraft, setScriptDraft] = useState<{
    text: string;
    picks: readonly (number | null)[];
    you: 0 | 1 | null;
  } | null>(null);
  const editScript = () => {
    const p = loadPrefs();
    setScriptDraft({ text: p.qsoScript ?? "", picks: p.qsoScriptPicks ?? [], you: p.qsoScriptYou ?? null });
  };
  /** The script in the dialog starts a new session, as Start does. */
  const startScript = (next: { text: string; picks: (number | null)[]; you?: 0 | 1 }) => {
    const you = next.you ?? 1;
    savePrefs({ ...loadPrefs(), qsoScript: next.text, qsoScriptPicks: next.picks, qsoScriptYou: you });
    const script = newScript(next.text, { picks: next.picks, you, user: loadUser(), speed });
    setScriptDraft(null);
    if (!script) return;
    scriptNext.current = script;
    scriptLast.current = script;
    start();
  };

  /** Clear the log while no session runs: the page goes back to the guide. */
  const clear = () => {
    listen.stop();
    scriptLast.current = null;
    pending.current = null;
    fresh.current();
    setStopped(true);
  };

  /** Go on with the QSO a reload brought back: the log and the QSO stay. */
  const resume = () => {
    listen.stop();
    player.wake();
    freshOnStart.current = false;
    setStarting(true);
    setStopped(false);
    setPlaying(null);
    answered.current = -1;
    // A reply still due goes out either way. The setting is for the last
    // over, already in the log.
    replayOnStart.current = replayOnContinue || pending.current !== null;
    void rec.start().finally(() => setStarting(false));
  };

  /** End the session but not the QSO: Continue goes on with it. */
  const pause = () => {
    pausing.current = true;
    void rec.discard();
  };
  pauseRef.current = pause;

  /* Remember the session as it changes, so a reload comes back to it. The
     QSO itself moves with the log: each over you send adds a line. */
  useEffect(() => {
    rememberQso(
      lines.length === 0
        ? null
        : {
            v: 1,
            lines,
            closed: [...closed],
            finished,
            qso: qso.current,
            qsoNo: qsoNo.current,
            theirSpeed,
            piecesStation: piecesStation.current,
            note,
            stopped,
            pending: pending.current,
            ends,
            items,
            ...(chats.current.has(qsoNo.current) ? { chat: chats.current.get(qsoNo.current) } : {}),
          },
    );
    // The phase, for a reply that is due: it is kept as soon as it is. A
    // station's pitch set by hand is kept when its dialog closes.
  }, [lines, closed, finished, theirSpeed, note, stopped, phase, ends, items, pitchDialog]);

  /** Paused, or a reload came back to a session under way: Continue goes
   *  on with it, where Start would clear the log. */
  const open = !recorder && !stopped && lines.length > 0;
  goRef.current = open ? resume : start;

  const setTyped = (at: number, typed: string) =>
    setLines((l) => l.map((line, i) => (i === at ? { ...line, typed } : line)));
  const setSlots = (at: number, slots: string[]) =>
    setLines((l) => l.map((line, i) => (i === at ? { ...line, slots } : line)));
  const lock = (at: number) =>
    setLines((l) => l.map((line, i) => (i === at ? { ...line, locked: true } : line)));
  /** Open a locked copy again, to put a mistake right. It locks again when
   *  you next start sending, or on Cmd+Enter. */
  const unlock = (at: number) =>
    setLines((l) => l.map((line, i) => (i === at ? { ...line, locked: false } : line)));

  /** Edit, on a locked copy of a QSO still under way. */
  const lineEdit = (line: Line, i: number): React.ReactElement | null => {
    if (!allowEdits || closed.includes(line.qso)) return null;
    // Its place kept on a line that cannot be edited, so every line's speed
    // and play button line up.
    if (line.you || !line.locked || theirModeOf(line) !== "copy") return <span className="lspace" aria-hidden="true" />;
    return (
      <button
        type="button"
        className="iconbtn qsoplay"
        data-testid="qso-line-edit"
        aria-label="Edit my copy"
        title="Edit my copy"
        onClick={() => unlock(i)}
      >
        <IconEdit />
      </button>
    );
  };

  /** Line `i` as the tape needs it, or null when its audio is gone: your
   *  over after a reload. */
  const tapeLineOf = (i: number): TapeLine | null => {
    const line = lines[i];
    if (!line) return null;
    if (line.you) {
      const clip = yourAudio.current.get(i);
      return clip ? { you: true, clip } : null;
    }
    const at = line.sentWpm ?? theirSpeed;
    return {
      you: false,
      text: line.text,
      speed: { charWpm: at.charWpm, farnsworthWpm: at.farnsworthWpm },
      toneHz: line.toneHz ?? DEFAULT_TONE_HZ,
      call: line.who,
      fist: line.fist,
    };
  };
  /** The rate the tape is made at: your recording's, so it is not changed. */
  const tapeRate = () => yourAudio.current.values().next().value?.rate ?? TAPE_RATE;
  /** Play `clip` as `key`, or stop it when it is the one playing. */
  /** What a replay adds, as the QSO was heard: the station's fading, and
   *  the band where it is not already looping under the session. Null with
   *  nothing to add. */
  const replayAdded = (): Added | null => {
    if (!anyAdded({ qsbDb, noiseDb, qrn, qrmDb })) return null;
    const quiet = bandOn ? { noiseDb: NOISE_OFF_DB, qrn: 0, qrmDb: QRM_OFF_DB } : { noiseDb, qrn, qrmDb };
    return { qsbDb, ...quiet, seed: Math.floor(Math.random() * 2 ** 31), qrmLines, agc };
  };
  /** One line to play again, as it was heard. */
  const lineHeard = (part: TapeLine): Clip => {
    const added = replayAdded();
    return added ? tape([part], tapeRate(), added) : lineAudio(part, tapeRate());
  };
  /** Play `clip`, or stop it if it plays now. With `again`, play it from
   *  its start even then. With `span`, only that part of it, in seconds. */
  const playClip = (key: string, clip: Clip, again = false, span?: readonly [number, number]) => {
    if (replaying === key && !again) {
      listen.stop();
      return;
    }
    listen.wake();
    setReplaying(key);
    // In a session, the microphone is not read while the line plays, so the
    // line is not copied as your sending.
    if (recorder) setPhase("replaying");
    void listen.playBuffer(encodeWavBuffer(clip.samples, clip.rate), span?.[0], span?.[1]);
  };
  /* The line has played: in a session, your turn starts over, clear of it.
     In a run between QSOs, the wait for the next station starts over. */
  replayEnded.current = () => {
    if (!recorder || phase !== "replaying") return;
    recorder.restart();
    setPhase("listening");
    const now = qso.current;
    if (isRun(now) && now.stage === "waiting") waitForNext();
  };
  /** Option+L anywhere on the page, or Alt+L: the station's last Line plays
   *  again, with the play buttons on every line, as Option+L plays the line
   *  again on the Copy page. Option+W and Option+C play part of a line, as
   *  there too. */
  const replayLast = () => {
    if (playback !== "always") return;
    let i = lines.length - 1;
    while (i >= 0 && lines[i]!.you) i--;
    const part = i >= 0 ? tapeLineOf(i) : null;
    if (!part || cannotPlay() !== null) return;
    // From its start every time, even while it plays.
    playClip(`line ${i}`, lineHeard(part), true);
  };
  const replayKey = useRef(replayLast);
  replayKey.current = replayLast;
  /** Option+W and Option+C, or Alt off a Mac: part of a line plays, as on
   *  the Copy page. Bound below, once each is. */
  const partKeys = useRef({ letter: () => {}, fromWord: (_el: EventTarget | null) => {} });
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (modalOpen()) return;
      // Option+Shift+R: R, from anywhere, a box or a slot too.
      if (ev.altKey && ev.shiftKey && !ev.metaKey && !ev.ctrlKey && ev.code === "KeyR") {
        ev.preventDefault();
        ev.stopPropagation();
        if (!ev.repeat) restartKey();
        return;
      }
      if (!altOf(ev)) return;
      if (ev.code === "KeyL") {
        if (!ev.repeat) replayKey.current();
      } else if (ev.code === "KeyW") partKeys.current.fromWord(ev.target);
      else if (ev.code === "KeyC") partKeys.current.letter();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [restartKey]);
  /** Why a line cannot play now, or null when it can. In a session, it plays
   *  on your turn before you start sending. */
  const cannotPlay = (): string | null => {
    if (!recorder || replaying !== null) return null;
    if (phase !== "listening") return "Plays on your turn";
    if (sending) return "Plays before you start sending";
    return null;
  };
  /** Play part of the station's line `i`, from `t0` to `t1` on its
   *  timeline, as heard. Where its play button is, and when it can play. */
  const playPart = (i: number, t0: number, t1: number) => {
    const line = lines[i];
    if (!line || line.you || playback === "never") return;
    if (playback === "end" && !closed.includes(line.qso)) return;
    const part = tapeLineOf(i);
    if (!part || cannotPlay() !== null) return;
    const clip = lineHeard(part);
    const end = clip.samples.length / clip.rate;
    playClip(`line ${i}`, clip, true, [
      Math.max(0, LINE_PAD_SEC + t0 - PART_PAD_SEC),
      Math.min(end, LINE_PAD_SEC + t1 + PART_PAD_SEC),
    ]);
  };
  /** The selected slot's character and its word. */
  const selectedChar = () => {
    const sel = selected.current;
    const line = sel ? lines[sel.line] : undefined;
    if (!sel || !line || line.you) return null;
    let k = sel.slot;
    for (const w of overOf(line).words) {
      if (k < w.chars.length) return { char: w.chars[k]!, word: w };
      k -= w.chars.length;
    }
    return null;
  };
  const playLetter = () => {
    const at = selectedChar();
    if (at) playPart(selected.current!.line, at.char.t0, at.char.t1);
  };
  const playWord = () => {
    const at = selectedChar();
    if (at) playPart(selected.current!.line, at.word.chars[0]!.t0, at.word.chars.at(-1)!.t1);
  };
  /** Play on to the end of the line from the start of the word you are
   *  copying: the word the cursor is in, in a box, or the selected slot's. */
  const fromWord = (el: EventTarget | null) => {
    if (el instanceof HTMLInputElement && el.dataset.line !== undefined) {
      const i = Number(el.dataset.line);
      const line = lines[i];
      if (!line || line.you) return;
      const over = overOf(line);
      const before = el.value.slice(0, el.selectionStart ?? el.value.length).trimStart();
      const k = before ? before.split(/\s+/).length - 1 : 0;
      const word = over.words[Math.min(k, over.words.length - 1)];
      if (word) playPart(i, word.chars[0]!.t0, over.t1);
      return;
    }
    const at = selectedChar();
    if (at) playPart(selected.current!.line, at.word.chars[0]!.t0, overOf(lines[selected.current!.line]!).t1);
  };
  partKeys.current = { letter: playLetter, fromWord };
  /** A button that plays the selected slot's letter or word, as on the Copy
   *  page. A press keeps you in the slot. */
  const slotPlay = (label: string, title: string, run: () => void, testId: string) => (
    <button
      type="button"
      aria-label={title}
      title={title}
      data-testid={testId}
      disabled={!selectedChar() || cannotPlay() !== null}
      onMouseDown={(ev) => ev.preventDefault()}
      onClick={run}
    >
      <i className="ico">
        <IconPlay />
      </i>
      {label}
    </button>
  );
  /** A selection in the station's line plays that part of it. A click on
   *  one of its characters plays its word. */
  const onLogMouseUp = (ev: React.MouseEvent) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      // Within the first line the selection takes in.
      let i: number | null = null;
      let from = Infinity;
      let to = -Infinity;
      for (const el of (ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-line] [data-t0]")) {
        if (!range.intersectsNode(el)) continue;
        const at = Number(el.closest<HTMLElement>("[data-line]")!.dataset.line);
        if (i === null) i = at;
        if (at !== i) break;
        from = Math.min(from, Number(el.dataset.t0));
        to = Math.max(to, Number(el.dataset.t1));
      }
      if (i !== null && from < to) playPart(i, from, to);
      return;
    }
    const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-t0]");
    const row = el?.closest<HTMLElement>("[data-line]");
    if (!el || !row || el.tagName === "INPUT") return;
    const i = Number(row.dataset.line);
    const line = lines[i];
    if (!line || line.you) return;
    const t = Number(el.dataset.t0);
    const word = overOf(line).words.find((w) => w.chars.at(-1)!.t1 >= t);
    if (word) playPart(i, word.chars[0]!.t0, word.chars.at(-1)!.t1);
  };
  /** The lines of QSO `n`, as the tape needs them, or null when any of their
   *  audio is gone. Cheap: the tape itself is made on a click. */
  const qsoParts = (n: number): TapeLine[] | null => {
    const parts: TapeLine[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]!.qso !== n) continue;
      const part = tapeLineOf(i);
      if (!part) return null;
      parts.push(part);
    }
    return parts.length ? parts : null;
  };
  /** Save QSO `n` as a WAV file named for the station, and as heard when
   *  `heard`. With `line`, the clip is that line of it, counted from 1. */
  const download = (n: number, clip: Clip, heard = false, line?: number) => {
    const who = lines.find((l) => l.qso === n && !l.you)?.who ?? "qso";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(encodeWav(clip.samples, clip.rate));
    a.download = `qso-${who.toLowerCase()}-${new Date().toISOString().slice(0, 10)}${line ? `-line-${line}` : ""}${heard ? "-as-heard" : ""}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  /** The play button at the end of line `i`. Off while the microphone is
   *  on, and for an over whose recording is gone. */
  const linePlay = (i: number): React.ReactElement | null => {
    if (playback === "never") return null;
    if (playback === "end" && !closed.includes(lines[i]!.qso)) return null;
    const part = tapeLineOf(i);
    const key = `line ${i}`;
    const on = replaying === key;
    const why = part ? cannotPlay() : "This over's recording was not kept";
    return (
      <button
        type="button"
        className="iconbtn qsoplay"
        data-testid="qso-line-play"
        disabled={why !== null}
        aria-label={on ? "Stop" : "Play this line"}
        title={why ?? (on ? "Stop" : "Play this line")}
        onClick={() => part && playClip(key, lineHeard(part))}
      >
        {on ? <IconStop /> : <IconPlay />}
      </button>
    );
  };

  /** ⋯ at the end of line `i`: the line to save, clean or as heard, as the
   *  QSO's ⋯ saves the QSO. */
  const lineMore = (i: number): React.ReactElement => {
    const line = lines[i]!;
    const part = tapeLineOf(i);
    const added = anyAdded({ qsbDb, noiseDb, qrn, qrmDb });
    const gone = part ? null : "This over's recording was not kept";
    const nth = lines.filter((l) => l.qso === line.qso).indexOf(line) + 1;
    /** As heard: the station's fading and the band, made again. */
    const heard = (): Clip =>
      tape([part!], tapeRate(), { qsbDb, noiseDb, qrn, qrmDb, seed: Math.floor(Math.random() * 2 ** 31), qrmLines, agc });
    // The station of the QSO under way, whose pitch can be set by hand.
    const them = qso.current.them;
    const tunable = !line.you && line.qso === qsoNo.current && !closed.includes(line.qso) && line.who === them.call;
    return (
      <MoreMenu label="More for this line" testId="qso-line-more" up>
        {tunable && (
          <>
            <MenuHeading>Pitch</MenuHeading>
            <button type="button" data-testid="qso-station-pitch" onClick={() => setPitchDialog(true)}>
              Set {them.call}'s pitch…
            </button>
          </>
        )}
        <MenuHeading>Download</MenuHeading>
        <DownloadItem
          label={added ? "Audio, clean" : "Audio"}
          testId="qso-line-download"
          disabled={gone !== null}
          title={gone ?? undefined}
          onClick={() => download(line.qso, lineAudio(part!, tapeRate()), false, nth)}
        />
        {added && (
          <DownloadItem
            label="Audio, as heard"
            testId="qso-line-download-heard"
            disabled={gone !== null}
            title={gone ?? DOWNLOAD_LINE_HEARD_HELP}
            onClick={() => download(line.qso, heard(), true, nth)}
          />
        )}
      </MoreMenu>
    );
  };

  /** Play QSO and Download, under the last line of QSO `n` once it is over. */
  /** Under a QSO that is over: each item of the exchange as one side sent
   *  it and the other copied it, with what went wrong marked. */
  /** A script's report, read at a glance: how often the station asked you
   *  to repeat, how many of your lines got through clean, your error signs,
   *  and what you asked for. None for a QSO kept before the station kept
   *  count. */
  const scriptReportOf = (done: ScriptQso): React.ReactElement | null => {
    if (!scriptReportOn) return null;
    const rows = scriptReport(done);
    if (rows.length === 0 || !done.tally) return null;
    const repeats = rows.reduce((sum, r) => sum + r.again, 0);
    const errorSigns = rows.reduce((sum, r) => sum + r.errorSigns, 0);
    // Clean: every character of the line, and nothing else in the over.
    const clean = rows.filter((r) => {
      if (!r.accepted) return false;
      const grade = gradeCopy(r.line, r.accepted);
      return grade.right === grade.total && grade.yours.every((m) => m.ok !== false);
    }).length;
    const asked = rows.flatMap((r) => r.asked);
    const counts = [...new Set(asked)]
      .map((w) => ({ w, k: asked.filter((x) => x === w).length }))
      .sort((a, b) => b.k - a.k);
    const row = (label: string, value: string, testId: string) => (
      <tr>
        <th scope="row">{label}</th>
        <td data-testid={testId}>{value}</td>
      </tr>
    );
    return (
      <div className="qsoreport" data-testid="qso-report">
        <table>
          <tbody>
            {row("Repeats", String(repeats), "qso-script-repeats")}
            {row("Clean lines", `${clean} of ${rows.length}`, "qso-script-clean")}
            {row("Error signs", String(errorSigns), "qso-script-errors")}
            {row(
              "You asked",
              counts.length === 0 ? "—" : counts.map(({ w, k }) => (k > 1 ? `${w} ×${k}` : w)).join(" · "),
              "qso-script-asked",
            )}
          </tbody>
        </table>
      </div>
    );
  };

  /** The exchange of QSO `n`, item by item, once it is over. Null for a
   *  script, or a QSO the station never answered. */
  const reportRows = (n: number) => {
    const done = ends[n];
    if (!closed.includes(n) || !done || isScript(done)) return null;
    const theirLines = lines.filter((l) => l.qso === n && !l.you);
    if (theirLines.length === 0) return null;
    const user = loadUser();
    const city = user.qthCity.trim();
    const region = user.qthRegionShort.trim();
    return exchangeReport(
      done,
      theirLines.map((l) => ({ text: l.text, typed: l.mode === "copy" ? typedOf(l) : null })),
      {
        call: user.callsign.trim(),
        name: user.name.trim(),
        qth: [city, region].filter(Boolean).join(" "),
        region,
        nr: user.cwopsNumber.trim(),
      },
      itemsIn(n) ? (items[n] ?? {}) : undefined,
    );
  };
  /** The report of QSO `n`: what the station sent and you copied, and what
   *  you sent and it copied. */
  const qsoReport = (n: number): React.ReactElement | null => {
    const done = ends[n];
    if (!closed.includes(n) || !done) return null;
    if (isScript(done)) return scriptReportOf(done);
    const rows = reportRows(n);
    if (!rows || rows.length === 0) return null;
    const call = done.them.call;
    const group = (from: "them" | "you", sent: string, copied: string) => (
      <>
        <tr className="side">
          <th scope="col" />
          <th scope="col">{sent}</th>
          <th scope="col">{copied}</th>
        </tr>
        {rows
          .filter((r) => r.from === from)
          .map((r) => (
            <tr key={`${from} ${r.label}`} className={r.ok === false ? "bad" : undefined} data-ok={String(r.ok)}>
              <th scope="row">{r.label}</th>
              <td>{r.sent || "—"}</td>
              <td>{r.copied === null ? "—" : r.copied || "(missed)"}</td>
            </tr>
          ))}
      </>
    );
    // The two halves side by side: what the station sent and you copied,
    // then what you sent and it copied.
    return (
      <div className="qsoreport" data-testid="qso-report">
        <table>
          <tbody>{group("them", `${call} sent`, "You copied")}</tbody>
        </table>
        <table>
          <tbody>{group("you", "You sent", `${call} copied`)}</tbody>
        </table>
      </div>
    );
  };
  /** Under a QSO that is over: its report, under the start of its lines, and
   *  at the end of the row its name, then ▶, which plays it as heard, and ⋯,
   *  with the clean and the heard versions to play or save, in line with
   *  the lines' own buttons. */
  const qsoTapeRow = (n: number, at: number, bare = false, report: React.ReactNode = null): React.ReactElement | null => {
    if (!closed.includes(n)) return null;
    const play = playback !== "never";
    // The row shows while your overs come back after a reload, so the log
    // does not move when they do.
    const parts = qsoParts(n);
    const make = () => tape(parts!, tapeRate());
    /** As heard: the station's fading and the band, made again. */
    const heard = (): Clip =>
      tape(parts!, tapeRate(), { qsbDb, noiseDb, qrn, qrmDb, seed: Math.floor(Math.random() * 2 ** 31), qrmLines, agc });
    const added = anyAdded({ qsbDb, noiseDb, qrn, qrmDb });
    const gone = parts ? null : "This QSO's recording was not kept";
    const why = gone ?? cannotPlay();
    const playKey = (asHeard: boolean) => `qso ${n}${asHeard ? " heard" : ""}`;
    const playIt = (asHeard: boolean) =>
      playClip(playKey(asHeard), asHeard ? tape(parts!, tapeRate(), replayAdded() ?? undefined) : make());
    const playing = replaying === playKey(added) || replaying === playKey(false);
    const name = `QSO ${at + 1}${ends[n] ? ` · ${ends[n]!.them.call}` : ""}`;
    const end = (
        <span className="tapeend">
          {play && (
            <button
              type="button"
              className="iconbtn qsoplay"
              data-testid="qso-play"
              disabled={why !== null}
              aria-label={playing ? "Stop" : `Play ${name}`}
              title={why ?? (playing ? "Stop" : added ? "Play this QSO as you heard it" : "Play this QSO")}
              /* Stop is for whichever version is playing, clean from ⋯
                 included; only when nothing is does it play as heard. */
              onClick={() => (playing ? listen.stop() : playIt(added))}
            >
              {playing ? <IconStop /> : <IconPlay />}
            </button>
          )}
          {/* Up: the row is at the foot of a QSO, often low on the page. */}
          <MoreMenu label={`More for ${name}`} testId="qso-more" up>
            {play && added && (
              <>
                <MenuHeading>Play</MenuHeading>
                <PlayItem label="Clean" testId="qso-play-clean" disabled={why !== null} title={why ?? undefined} onClick={() => playIt(false)} />
                <PlayItem label="As heard" testId="qso-play-heard" disabled={why !== null} title={why ?? undefined} onClick={() => playIt(true)} />
              </>
            )}
            <MenuHeading>Download</MenuHeading>
            <DownloadItem
              label={added ? "Audio, clean" : "Audio"}
              testId="qso-download"
              disabled={gone !== null}
              title={gone ?? undefined}
              onClick={() => download(n, make())}
            />
            {added && (
              <DownloadItem
                label="Audio, as heard"
                testId="qso-download-heard"
                disabled={gone !== null}
                title={gone ?? DOWNLOAD_HEARD_HELP}
                onClick={() => download(n, heard(), true)}
              />
            )}
          </MoreMenu>
        </span>
    );
    // Its buttons alone, for a row of the logbook.
    if (bare) return end;
    return (
      <li className="qsotape" data-testid="qso-tape">
        {report}
        <span className="tapeside">
          <span className="tapename">{name}</span>
          {end}
        </span>
      </li>
    );
  };

  /** How one of the station's overs shows. Every choice applies to the
   *  overs already shown, but Copy: switched on mid-QSO, it does not turn
   *  overs already read into boxes. An over that arrived under Copy keeps
   *  what you typed whatever shows, and shows it again under Copy, locked
   *  if it was. */
  const theirModeOf = (line: Line): TheirText => {
    if (theirText !== "copy") return theirText;
    return line.mode === "copy" ? "copy" : line.mode;
  };

  /** One of the station's lines as an over, each character where it falls
   *  at the speed it was sent. */
  const overOf = (line: Line): Over => {
    const at = line.sentWpm ?? theirSpeed;
    return overOfText(line.text, at.charWpm, at.farnsworthWpm, line.fist);
  };
  /** Where each character of one of the station's lines is in its audio,
   *  for a click or a selection to play. */
  const attrsOf = (line: Line): SentAttrs => {
    const chars = charsOf(overOf(line));
    return (k) => {
      const c = chars[k];
      return c ? { "data-t0": c.t0, "data-t1": c.t1 } : {};
    };
  };
  /** One of the station's lines as it was sent, each character where it
   *  is in the audio. As plain text when the two do not match. */
  const sentOf = (line: Line): React.ReactNode => {
    const over = overOf(line);
    if (over.text !== line.text.toUpperCase()) return line.text;
    return over.words.map((w, wi) => (
      <Fragment key={wi}>
        {wi > 0 && " "}
        {w.chars.map((c, ci) => (
          <span key={ci} data-t0={c.t0} data-t1={c.t1}>
            {c.char}
          </span>
        ))}
      </Fragment>
    ));
  };
  /** Your copy of one of the station's lines, as the slots take it: a slot
   *  for each character of `over`. */
  const lineCopyOf = (line: Line, over: Over): LineCopy => ({
    typed: line.typed,
    slots: charsOf(over).map((_, i) => line.slots?.[i] ?? ""),
    locked: line.locked,
    kept: null,
  });
  /** Your copy of one of the station's lines as text: the box, or the slots. */
  const typedOf = (line: Line): string => {
    if (line.input !== "slots") return line.typed;
    const over = overOf(line);
    return copyText(over, lineCopyOf(line, over), "slots");
  };

  /** Whether you have the station's call in QSO `n`: the exact call in one
   *  of your overs as copied, or in your copy of one of its overs. */
  const identified = (n: number, call: string): boolean =>
    lines.some(
      (l) =>
        l.qso === n &&
        (l.you ? l.text : typedOf(l)).toUpperCase().replace(/\s+/g, "").includes(call),
    );

  /** Whether you have the word `word` in QSO `n`: in one of your overs as
   *  copied, or in your copy of one of the station's overs. A whole word,
   *  so ED is not in RED. */
  const heard = (n: number, word: string): boolean =>
    lines.some(
      (l) => l.qso === n && (l.you ? l.text : typedOf(l)).toUpperCase().split(/\s+/).includes(word),
    );

  /** Who sent a line. The station's call shows only once you have it, when
   *  the over shows whole, or when the QSO is over. Until then, Station. */
  const whoOf = (line: Line): string => {
    if (line.you) return line.who;
    if (closed.includes(line.qso) || theirModeOf(line) === "before") return line.who;
    return identified(line.qso, line.who) ? line.who : "Station";
  };

  /** The label of a line: who sent it, blurred when Blur call with copy is
   *  on and the line's text is not shown as it is, until you have the call. */
  const labelOf = (line: Line): React.ReactElement => {
    const mode = theirModeOf(line);
    const blurred =
      blurCall &&
      !line.you &&
      !closed.includes(line.qso) &&
      (mode === "hidden" || mode === "copy" || mode === "exchange" || mode === "none") &&
      !identified(line.qso, line.who);
    return blurred ? (
      <span className="who blurred" aria-hidden="true" data-testid="qso-who-blurred">
        {line.who}
      </span>
    ) : (
      <span className="who">{whoOf(line)}</span>
    );
  };

  /** With slots graded as you type, whether your copy of a line in slots
   *  has nothing wrong. Its dots already say so, so it shows without the
   *  line sent and the count under it. */
  const allRight = (line: Line, sent: Over): boolean => {
    if (!gradeTyping) return false;
    const copy = lineCopyOf(line, sent);
    return charsOf(sent).every((c, i) => !patternOf(c.char) || slotRight(c.char, copy.slots[i] ?? ""));
  };

  /** Your copy of QSO `n`'s items, while it is under way: a box for each,
   *  the cells of its row in the logbook. Enter goes to the next box, and in
   *  the last one, or with Cmd (Ctrl), grades your copy once the QSO is over. */
  const itemBoxes = (n: number): React.ReactElement[] => {
    const labels = itemLabels(ends[n] ?? qso.current);
    const grade = () => {
      if (finished !== n) return;
      close(n);
      setNote("");
    };
    return labels.map((label, k) => (
      <span key={label} className="bookcell" role={cell}>
        <input
          id={`qso-item-${n}-${k}`}
          className="bookbox"
          data-testid="qso-item"
          data-label={label}
          aria-label={label}
          value={items[n]?.[label] ?? ""}
          autoFocus={k === 0}
          spellCheck={false}
          autoComplete="off"
          onKeyDown={(ev) => {
            typed();
            if (ev.key === "Escape") ev.stopPropagation();
            if (ev.key !== "Enter") return;
            ev.preventDefault();
            ev.stopPropagation();
            const next = document.getElementById(`qso-item-${n}-${k + 1}`);
            if (next && !(ev.metaKey || ev.ctrlKey)) next.focus();
            else grade();
          }}
          onChange={(ev) => {
            const value = ev.target.value;
            setItems((all) => ({ ...all, [n]: { ...all[n], [label]: value } }));
          }}
        />
      </span>
    ));
  };

  /** What shows of one line of the log. */
  const textOf = (line: Line, at: number): React.ReactElement => {
    const over = closed.includes(line.qso);
    const mode = line.you ? yourText : theirModeOf(line);
    const sent = !line.you && line.mode === "copy" && line.input === "slots" ? overOf(line) : null;
    // The grade is the record of a copy: it stays, whatever shows now.
    if (over && !line.you && line.mode === "copy") {
      if (sent) return <SlotsLocked over={sent} copy={lineCopyOf(line, sent)} marks sent={!allRight(line, sent)} />;
      return <Graded sent={line.text} typed={line.typed} attrs={attrsOf(line)} />;
    }
    if (over || mode === "before") {
      if (!line.you && line.text) return <span className="text">{sentOf(line)}</span>;
      return <span className="text">{line.text || "(nothing copied)"}</span>;
    }
    if (mode === "none" || mode === "exchange") return <span className="text off">not shown</span>;
    if (mode === "copy" && sent) {
      if (line.locked) {
        return (
          <SlotsLocked
            over={sent}
            copy={lineCopyOf(line, sent)}
            marks={lockedShows !== "nothing"}
            sent={lockedShows === "grade" && !allRight(line, sent)}
          />
        );
      }
      return (
        <Slots
          over={sent}
          copy={lineCopyOf(line, sent)}
          label={whoOf(line)}
          onSlots={(next) => setSlots(at, next)}
          onSelect={(slot) => (selected.current = { line: at, slot })}
          onLock={() => lock(at)}
          grade={gradeTyping}
          onKey={typed}
        />
      );
    }
    if (mode === "copy" && line.locked) {
      if (lockedShows === "grade") return <Graded sent={line.text} typed={line.typed} attrs={attrsOf(line)} />;
      if (lockedShows === "right") return <RightOnly sent={line.text} typed={line.typed} attrs={attrsOf(line)} />;
      return (
        <span className="text locked" data-testid="qso-locked">
          {line.typed.trim() ? line.typed.toUpperCase() : "(nothing copied)"}
        </span>
      );
    }
    if (mode === "copy") {
      return (
        <input
          className="qsotype"
          data-testid="qso-type"
          data-line={at}
          aria-label={`Your copy of ${whoOf(line)}`}
          value={line.typed}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          onKeyDown={(ev) => {
            typed();
            const el = ev.currentTarget;
            const atEnd = el.selectionStart === el.value.length;
            keepKeys(ev, () => lock(at), atEnd && copiedAll(line.typed, line.text));
          }}
          onChange={(ev) => setTyped(at, ev.target.value)}
        />
      );
    }
    if (!line.you && mode !== "hidden" && playing?.line !== at && line.text) {
      return <span className="text">{sentOf(line)}</span>;
    }
    const shown = playing?.line === at ? revealed(line.text, playing.shown) : line.text;
    return (
      <span className={mode === "hidden" ? "text blurred" : "text"} aria-hidden={mode === "hidden"}>
        {shown || (line.you ? "(nothing copied)" : "")}
      </span>
    );
  };

  /* The guide is on the page while there is nothing else to show: no session
     running and nothing sent. It goes when the microphone opens, in the same
     step as Stop and the level meter, and comes back after a session that
     sent nothing. Behind the ? the rest of the time. */
  const guideShown = !recorder && lines.length === 0;

  /* A suggested reply, on your turn. Once copied, it waits for your copy of
     the station's last line to be all right. A line not for copying has
     played by the time it is your turn. */
  const lastTheirs = [...lines].reverse().find((l) => l.qso === qsoNo.current && !l.you);
  const copiedRight = (): boolean => {
    if (!lastTheirs || theirModeOf(lastTheirs) !== "copy") return true;
    const grade = gradeCopy(lastTheirs.text, typedOf(lastTheirs));
    return grade.right === grade.total;
  };
  /* The station's call and name go in the reply once you have each, or once
     one of its lines shows its text. Until then, (THEIR CALL), (THEIR NAME). */
  const theirsShown = lines.some(
    (l) => l.qso === qsoNo.current && !l.you && ["before", "sent"].includes(theirModeOf(l)),
  );
  const callShown = theirsShown || identified(qsoNo.current, them.call);
  const nameShown = theirsShown || heard(qsoNo.current, them.name);
  /* With the station's items in boxes, the reply uses what you typed, never
     what it sent: the reply must not tell you if your copy is right. */
  const typedItem = (label: string, or: string) =>
    (items[qsoNo.current]?.[label] ?? "").toUpperCase().replace(/\s+/g, " ").trim() || or;
  const theirRegion = regionOf(them);
  const theirsIn = headless(qsoNo.current)
    ? { call: typedItem("Call", THEIR_CALL), name: typedItem("Name", THEIR_NAME), region: typedItem("State", "") }
    : {
        call: callShown ? them.call : THEIR_CALL,
        name: nameShown ? them.name : THEIR_NAME,
        region: theirsShown || heard(qsoNo.current, theirRegion) ? theirRegion : "",
      };
  /** The station's last line, when the rag chew model wrote it and writes
   *  your replies too: none shows until the model is writing one. */
  const lastLine = lines.at(-1);
  const chatLine =
    modelHints && lastLine && !lastLine.you && lastLine.model && lastLine.qso === qsoNo.current ? lastLine : null;
  const scripted = () =>
    hint(
      qso.current,
      meOf(loadUser()),
      guideKind === "cq" ? null : guideKind,
      {
        ...seededVoice(qsoNo.current * 1000 + lines.length, new Date().getHours()),
        // A station that goes piece by piece: your exchange goes so too.
        pieces: length === "pieces" || (length === "mixed" && piecesStation.current),
      },
      theirsIn,
    );
  /** The scripts' reply when the model gave none it could use, but never
   *  their sign-off in the middle of a chat. */
  const unlessSignOff = (line: string) => (new CqOver(line, STRICT).closing() ? null : line);
  /** The suggested reply for your turn, shown or not: the debug save keeps
   *  it with your line. */
  /** Whether the model's reply `h` answers the station's last line. */
  const forChatLine = (h: { n: number; after: string } | null): boolean =>
    !!h && !!chatLine && h.n === chatLine.qso && h.after === chatLine.text;
  const yourTurnNow = !!recorder && (phase === "listening" || phase === "replaying");
  /* While the model writes it, the scripts' reply shows in its place, as
     when the model gives none. */
  const reply = yourTurnNow
    ? chatLine
      ? forChatLine(chatHint)
        ? (chatHint!.reply ?? unlessSignOff(scripted()))
        : forChatLine(suggesting)
          ? unlessSignOff(scripted())
          : null
      : scripted()
    : null;
  replyRef.current = reply;
  // A script always shows what is to be sent next: that is the exercise.
  // It stays while a line plays again, so the page does not jump.
  const hintsShow = () => isScript(qso.current) || hints === "always" || (hints === "copied" && copiedRight());
  const suggestion = reply !== null && hintsShow() && !callerDue ? reply : null;
  /** The model is still writing your suggested reply: its robot pulses in
   *  the suggested reply's line, with the scripts' reply or nothing. */
  const hintWriting = yourTurnNow && forChatLine(suggesting) && hintsShow();

  /* A new line, or more of one, keeps the end of the log in view: unless you
     scrolled up, in which case the log stays where you are reading. The
     character you are keying counts, so your line does not push the
     suggested reply out of view as you start to send. */
  useLayoutEffect(() => {
    const box = logBox.current;
    if (box && atEnd.current) box.scrollTop = box.scrollHeight;
  }, [lines, playing, copy.text, copy.keying, note, finished, suggestion, writing, hintWriting]);

  /** The session in one file, for Save session: every line, the QSOs as the
   *  station had them, your copy in Exchange's boxes, your settings, and the
   *  session's clean audio. */
  const debugSession = () => {
    const parts = lines.map((_, i) => tapeLineOf(i)).filter((p): p is TapeLine => p !== null);
    return {
      data: {
        prefs: loadPrefs(),
        user: loadUser(),
        lines,
        ends,
        current: qso.current,
        items,
        closed,
      },
      audio: parts.length ? tape(parts, tapeRate()) : null,
    };
  };
  /** Your line still being sent, for Save log and Save audio. */
  const debugCurrent = () =>
    recorder
      ? {
          label: `in progress: ${copy.text || "(nothing)"}${copy.keying ? ` [${copy.keying}]` : ""}`,
          samples: recorder.since(0),
          rate: recorder.rate,
        }
      : null;

  const status = !recorder
    ? open
      ? "Press Continue to go on, or New QSO to start again."
      : lines.length > 0
        ? "Press Start for a new QSO."
        : "Press Start, then call CQ."
    : writing
      ? // The robot in the log says so too, but only to the eye.
        WRITING.reply
    : phase === "listening"
      ? qso.current.stage === "cq"
        ? "Call CQ to make a contact."
        : qso.current.stage === "waiting"
          ? "Call CQ, or wait for the next station."
          : "Send your reply to the station."
      : phase === "waiting"
        ? "The station is about to answer."
        : theirText === "copy"
          ? "Type what you hear."
          : theirText === "exchange"
            ? "Type each item as you hear it."
            : "Listen to the station.";


  /* The score of the QSO last logged, for a screen reader. Its row shows it,
     and a row is not read out as it comes. */
  const logged = theirText === "exchange" ? closed.at(-1) : undefined;
  const loggedRows = logged === undefined ? [] : (reportRows(logged) ?? []).filter((r) => r.from === "them" && r.sent !== "");
  const loggedSay =
    logged === undefined || loggedRows.length === 0
      ? ""
      : `QSO ${qsoGroups(lines).findIndex((g) => g.qso === logged) + 1} logged: ` +
        `${loggedRows.filter((r) => r.ok === true).length} of ${loggedRows.length} right.`;

  /* A run under way: its format, the QSOs made, and in an MST the serial
     number you send next. */
  const run = isRun(qso.current) && lines.length > 0 ? qso.current : null;
  const tally = run
    ? `${FORMATS[run.format].word}: ${run.made} ${run.made === 1 ? "QSO" : "QSOs"}` +
      (run.format === "mst" ? `. Your next number is ${run.made + 1}.` : "")
    : null;

  /** Where things are, in a word, beside the sentence that says what to do,
   *  as the Copy page shows it. */
  const state: QsoState = !recorder
    ? open
      ? "paused"
      : lines.length > 0
        ? "over"
        : "ready"
    : phase === "listening"
      ? "sending"
      : phase === "waiting"
        ? "waiting"
        : "receiving";

  /** The station's line the model is writing, after your line in QSO
   *  group `at`: the station's label as its last line has it, no text, and
   *  the robot pulsing where the speed goes. Not a line in `lines`, so no
   *  line's index moves. */
  const modelWait = (at: readonly number[]): React.ReactElement => {
    const theirs = at.map((i) => lines[i]!).reverse().find((l) => !l.you);
    return (
      <li className="modelwait" data-testid="qso-model-wait">
        {theirs ? labelOf(theirs) : <span className="who">Station</span>}
        <span className="text" />
        <span className="lend">
          <span className="lwpm">
            <ModelMark writing="reply" />
          </span>
          {allowEdits && <span className="lspace" aria-hidden="true" />}
          {playback === "always" && <span className="lspace" aria-hidden="true" />}
          <span className="lspace" aria-hidden="true" />
        </span>
      </li>
    );
  };

  /** One line of the log: who sent it, its text, and its end. */
  const lineItem = (i: number): React.ReactElement => {
    const line = lines[i]!;
    return (
      <Fragment key={i}>
        {/* The reply suggested before this one of yours, above it. */}
        {pastHints && line.you && line.hint && (
          <li className="pasthint" data-testid="qso-past-hint">
            <p className="qsohint">
              Suggested reply:<code>{line.hint}</code>
            </p>
          </li>
        )}
        <li className={line.you ? "you" : "them"} data-line={i}>
          {labelOf(line)}
          {/* Where your copy lets the cursor go once you are sending: Tab
              from here goes back into the box. Never a stop of Tab's own. */}
          {!line.you && <span className="focusstop" tabIndex={-1} data-testid="qso-focus-stop" />}
          {textOf(line, i)}
          <span className="lend">
            {(line.you ? showSpeed : showTheirSpeed) && line.sentWpm ? (
              <span className="lwpm" data-testid="qso-line-wpm">
                {!line.you && line.model && <ModelMark />}
                {!line.you && <KeyMark fist={line.fist} />}
                {wpmOf(line.sentWpm)}
              </span>
            ) : (
              // The speed's room on a line without one, so every line's text
              // ends in the same place.
              (showSpeed || showTheirSpeed) && <span className="lwpm" aria-hidden="true" />
            )}
            {lineEdit(line, i)}
            {linePlay(i)}
            {lineMore(i)}
          </span>
        </li>
      </Fragment>
    );
  };

  /* With the station's lines as Exchange, the log is a logbook: one row per
     QSO, the station's items as you copied them. The QSO under way is the
     last row, with a box for each item. A row opens to its lines and what
     the station copied of yours. */
  const book = theirText === "exchange";
  const bookLabels = (n: number) => itemLabels(ends[n] ?? qso.current);
  /** The logbook as a table to a screen reader, so each item is read with its
   *  heading. Only when every QSO in it is a row: a script's QSO shows its
   *  lines instead. Each row's line is the row, its lines and report below it
   *  a row of one cell. */
  const bookTable = book && qsoGroups(lines).every((group) => !isScript(ends[group.qso] ?? qso.current));
  const cell = bookTable ? "cell" : undefined;
  /** The logbook's headings: #, then the items. Again wherever the items
   *  change, as from a plain CQ to a POTA run. */
  const bookHead = (labels: readonly string[], key: string): React.ReactElement => (
    <li
      key={`head ${key}`}
      className="bookhead"
      role={bookTable ? "none" : undefined}
      aria-hidden={bookTable ? undefined : "true"}
      style={{ "--items": labels.length } as React.CSSProperties}
    >
      <span className="bookline" role={bookTable ? "row" : undefined}>
        <span className="bookn" role={bookTable ? "columnheader" : undefined}>
          #
        </span>
        {labels.map((l) => (
          <span key={l} className="bookcell" role={bookTable ? "columnheader" : undefined}>
            {l}
          </span>
        ))}
      </span>
    </li>
  );
  const bookRow = (group: { qso: number; at: number[] }, g: number, all: readonly { qso: number }[]): React.ReactElement | null => {
    const n = group.qso;
    const labels = bookLabels(n);
    const before = g > 0 ? bookLabels(all[g - 1]!.qso) : labels;
    const head = labels.join() !== before.join() ? bookHead(labels, String(n)) : null;
    const style = { "--items": labels.length } as React.CSSProperties;
    if (!closed.includes(n)) {
      // Under way: its boxes once the station has answered, else nothing yet.
      if (!headless(n) || !boxesFor(n)) return head;
      const status =
        finished === n ? "" : state === "receiving" || state === "waiting" ? "Station sending" : state === "sending" ? "Your turn" : "";
      return (
        <Fragment key={group.at[0]}>
          {head}
          <li className="bookrow now" data-testid="qso-items" style={style} role={bookTable ? "none" : undefined}>
            <span className="bookline" role={bookTable ? "row" : undefined}>
              <span className="bookn" role={cell}>
                {g + 1}
              </span>
              {itemBoxes(n)}
              <span className="bookend" role={cell}>
                {status && (
                  <span className="bookstatus" data-state={state}>
                    {status}
                  </span>
                )}
              </span>
            </span>
          </li>
        </Fragment>
      );
    }
    const rows = (reportRows(n) ?? []).filter((r) => r.from === "them");
    const counted = rows.filter((r) => r.sent !== "");
    const right = counted.filter((r) => r.ok === true).length;
    const isOpen = opened.has(n);
    const toggle = () =>
      setOpened((o) => {
        const next = new Set(o);
        if (next.has(n)) next.delete(n);
        else next.add(n);
        return next;
      });
    const call = ends[n]?.them.call ?? "";
    return (
      <Fragment key={group.at[0]}>
        {head}
        <li className={isOpen ? "bookrow done open" : "bookrow done"} data-testid="qso-book-row" style={style} role={bookTable ? "none" : undefined}>
          <span
            className="bookline"
            role={bookTable ? "row" : undefined}
            onClick={(e) => {
              // The row opens on a click, but not one on its buttons.
              if ((e.target as Element).closest("button, .menu")) return;
              toggle();
            }}
          >
            <span className="bookn" role={cell}>
              {g + 1}
            </span>
            {labels.map((label, k) => {
              const r = rows[k];
              if (!r || r.sent === "") {
                return (
                  <span key={label} className="bookcell" role={cell} data-ok="null">
                    —
                  </span>
                );
              }
              return (
                <span key={label} className={r.ok === false ? "bookcell bad" : "bookcell"} role={cell} data-ok={String(r.ok)}>
                  {r.copied === null ? "—" : r.copied || <span className="missed">(missed)</span>}
                  {r.ok === false && <span className="booksent">sent {r.sent}</span>}
                </span>
              );
            })}
            <span className="bookend" role={cell}>
              {counted.length > 0 && (
                <span className={right === counted.length ? "bookscore all" : "bookscore"} data-testid="qso-book-score">
                  {right} of {counted.length}
                </span>
              )}
              {qsoTapeRow(n, g, true)}
              <button
                type="button"
                className="iconbtn booktoggle"
                data-testid="qso-book-toggle"
                aria-expanded={isOpen}
                aria-label={isOpen ? `Close QSO ${g + 1}` : `Open QSO ${g + 1} · ${call}`}
                onClick={toggle}
              >
                {/* A chevron, not ▸: that reads as Play beside the play button. */}
                <i className="ico">
                  <IconChevron />
                </i>
              </button>
            </span>
          </span>
          {/* Its lines and the rest of its report, open or closed by the
              height of a grid row, so the change can move. */}
          <div className="bookmore" inert={!isOpen} role={bookTable ? "row" : undefined}>
            <div className="bookinner" role={cell} aria-colspan={bookTable ? labels.length + 2 : undefined}>
              <div className="bookbody">
                <ol className="qsolines">{group.at.map(lineItem)}</ol>
                {qsoReport(n)}
              </div>
            </div>
          </div>
        </li>
      </Fragment>
    );
  };

  /* Why a setting of your copy does nothing now: no copy to type, or no
     slots to type it in. */
  const copyBar = theirText === "copy" ? null : NEEDS_THEIR_LINES_COPY;
  const slotsBar = copyBar ?? (copyInput === "slots" ? null : NEEDS_SLOTS);

  /* What the chips and Settings share: one copy of each, drawn wherever it
     is open. */
  const lengthChoice = (
    <ChoiceGroup
      id="qso-length"
      label="How much the station sends"
      help={LENGTH_HELP}
      value={length}
      options={LENGTHS}
      onChange={(v) => setLength(v as LengthChoice)}
    />
  );
  const theirTextChoice = (
    <ChoiceGroup
      id="qso-their-text"
      label="The station's lines show"
      help={THEIR_TEXT_HELP}
      value={theirText}
      options={THEIR_TEXTS}
      onChange={(v) => setTheirText(v as TheirText)}
    />
  );
  const kindChoice = (
    <ChoiceGroup
      id="qso-kind"
      label="Preferred mode"
      help={KIND_HELP}
      value={guideKind}
      options={KINDS}
      onChange={(v) => setGuideKind(v as GuideId)}
    />
  );
  const hintsChoice = (
    <ChoiceGroup
      id="qso-hints"
      label="Suggest my reply"
      help={HINTS_HELP}
      value={hints}
      options={HINTS}
      onChange={(v) => setHints(v as Hints)}
    />
  );
  const speedSection = (
    <Section name="speed" title="Speed">
      <div className="panelgroups">
        <SpeedSliders
          charWpm={speed.charWpm}
          farnsworthWpm={speed.farnsworthWpm}
          onChange={(patch) => setSpeed({ ...speed, ...patch })}
          locked={recorder !== null}
          charHelp={STRAIGHT_SPEED_HELP}
        />
      </div>
    </Section>
  );
  /** Why the band settings are barred: changed while recording, the band
   *  would be made again in the middle of your sending. */
  const whileRecording = recorder !== null ? NEEDS_PAUSE : null;
  const soundSection = (
    <SoundSection
      gainDb={gainDb}
      onGainDb={setGainDb}
      preview={{ ...preview, barred: whileRecording }}
    >
    <PitchSlider pitch={pitchShown} barred={whileRecording} onChange={setPitch} />
    <NoiseSlider noiseDb={noiseShown} barred={whileRecording ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setNoiseDb} />
    <QrnSlider qrn={qrnShown} barred={whileRecording ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQrn} />
    <QrmSlider qrmDb={qrmShown} barred={whileRecording ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQrmDb} />
    <QsbSlider qsbDb={qsbShown} barred={whileRecording ?? (bandShown ? null : NEEDS_BAND_ON)} onChange={setQsbDb} />
    <BreakInSlider
      ms={breakInMs}
      barred={!bandShown ? NEEDS_BAND_ON : !hasBandShown ? NEEDS_BAND : !bandNoise ? NEEDS_BAND_BETWEEN : null}
      onChange={setBreakInMs}
    />
    <AgcChoice
      agc={agcShown}
      barred={whileRecording ?? (!bandShown ? NEEDS_BAND_ON : hasBandShown ? null : NEEDS_BAND)}
      onChange={setAgc}
    />
    <Check
      id="qso-band-noise"
      label="Play the band between the station's lines"
      help={keyed ? BAND_NOISE_HELP : BAND_NOISE_HELP + BAND_NOISE_MIC_HELP}
      barred={!bandShown ? NEEDS_BAND_ON : hasBandShown ? null : NEEDS_BAND}
      checked={bandNoise}
      onChange={setBandNoise}
    />
    <BandOnCheck on={bandShown} barred={whileRecording} onChange={setBandPlays} />
    </SoundSection>
  );

  return (
    <>
      <header>
        <HomeButton onHome={onHome} disabled={recorder !== null} />
        <PageSwitch page="qso" onPage={onPage} disabled={recorder !== null} />
        <div className="cornergroup">
          <MicChip ask={asksForMic(rec)} devices={rec.devices} deviceId={deviceId} profiles={profiles} profileId={profileId} keyed={rec.keyed} />
          <PageHelp
            title="QSO"
            guide={
              <QsoGuide onSettings={showSettings} settingsOpen={settingsOpen} shown={guideKind} onShown={setGuideKind} />
            }
            keys={QSO_KEYS}
          />
          <SettingsButton />
        </div>

        <Toolbar
          actions={
            <>
              {!recorder ? (
                <>
                  <RecordButton rec={rec} testId={open ? "qso-continue" : "qso-start"} disabled={starting} onGo={open ? resume : start}>
                    {starting ? "Starting…" : open ? "Continue" : "Start"}
                  </RecordButton>
                  {/* New QSO clears the log and starts a new QSO with a new
                      station, as Start does when there is nothing to go on with. */}
                  {open && !starting && !rec.needAccess && (
                    <button
                      data-testid="qso-restart"
                      disabled={rec.probing || rec.blocked || rec.busy}
                      onClick={start}
                    >
                      New QSO
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button data-testid="qso-pause" onClick={pause}>
                    Pause
                  </button>
                  <button data-testid="qso-stop" onClick={() => void rec.discard()}>
                    Stop
                  </button>
                  <LevelMeter level={rec.level} />
                </>
              )}

              {/* A QSO of your own, as on the Copy page. Off while a
                  session runs. */}
              <button
                data-testid="qso-script"
                disabled={recorder !== null || starting}
                title="Paste or type a whole QSO, both sides, and work it line by line"
                onClick={editScript}
              >
                Script
              </button>
              {/* Always here, as on the other pages. Off while a session runs or
                  with nothing in the log. */}
              <button
                data-testid="qso-clear"
                disabled={recorder !== null || starting || lines.length === 0}
                title="Clear the log of every QSO"
                onClick={clear}
              >
                Clear log
              </button>
            </>
          }
          chips={
            <>
              <QuickChip id="speed" label="Speed" value={fmtSpeed(speed)} widest={WIDEST_SPEED} tab="speed" locked={recorder !== null}>
                {speedSection}
              </QuickChip>
              <QuickChip id="paddle" label="Paddle" value={paddleLabel(keyStyle)} tab="page">
                <Section name="station" title="The other station">
                  <div className="panelgroups">
                    <KeyStyleGroup ks={keyStyle} />
                  </div>
                </Section>
              </QuickChip>
              <QuickChip id="kind" label="Preferred mode" value={KINDS.find((k) => k.value === guideKind)!.label} tab="page">
                <Section name="you" title="You">
                  <div className="panelgroups">{kindChoice}</div>
                  <ExampleLines shown={guideKind} testId="qso-kind-example" />
                </Section>
              </QuickChip>
              <QuickChip id="station" label="Station" value={LENGTHS.find((l) => l.value === length)!.label} tab="page">
                <Section name="station" title="The other station">
                  <div className="panelgroups">{lengthChoice}</div>
                </Section>
              </QuickChip>
              <QuickChip id="lines" label="Lines" value={THEIR_TEXTS.find((t) => t.value === theirText)!.label} tab="page">
                <Section name="lines" title="The other station">
                  <div className="panelgroups">{theirTextChoice}</div>
                </Section>
              </QuickChip>
              <QuickChip id="hints" label="Reply hint" value={HINTS.find((h) => h.value === hints)!.label} tab="page">
                <Section name="you" title="You">
                  <div className="panelgroups">{hintsChoice}</div>
                </Section>
              </QuickChip>
              <QuickChip id="band" label="Band" value={anyAdded(soundShown) ? "On" : "Clean"} widest="Clean" tab="sound">
                {soundSection}
              </QuickChip>
            </>
          }
          more={<ShareItem page="qso" />}
        />
      </header>

      {/* The page's own settings, then the ones Copy shares, then sound and
          speed. Audio and Speed lock while a session runs: your copy is read
          at this speed, through this microphone. */}
      <PageSettings
        tabs={[
          {
            id: "page",
            label: "QSO",
            scope: "Only on the QSO page.",
            content: (
              <>
              <Section name="station" title="The other station">
                <div className="panelgroups">
                  {lengthChoice}
                  {theirTextChoice}
                  <ChoiceGroup
                    id="qso-next-caller"
                    label="When the next station calls"
                    help={NEXT_CALLER_HELP}
                    value={nextCaller}
                    options={NEXT_CALLERS}
                    onChange={(v) => setNextCaller(v as NextCaller)}
                  />
                  <NextWaitSlider when={nextCaller} wait={nextWaitSet} onChange={setNextWait} />
                  <KeyStyleGroup ks={keyStyle} />
                  <Check
                    id="qso-blur-call"
                    label="Hide the station's call until I copy it"
                    help={BLUR_CALL_HELP}
                    checked={blurCall}
                    onChange={setBlurCall}
                  />
                  <Check
                    id="qso-show-their-speed"
                    label="Show the station's speed on each line"
                    help={SHOW_THEIR_SPEED_HELP}
                    checked={showTheirSpeed}
                    onChange={setShowTheirSpeed}
                  />
                  <RagChewGroup on={ragChew} onChange={setRagChew} hints={modelHints} onHints={setModelHints} />
                </div>
              </Section>
                <Section name="you" title="You">
                  <div className="panelgroups">
                    <ChoiceGroup
                      id="qso-copy"
                      label="The station reads my sending"
                      help={COPY_HELP}
                      value={copyMode}
                      options={COPY_MODES}
                      onChange={(v) => setCopyMode(v as CopyMode)}
                    />
                    <ChoiceGroup
                      id="qso-your-text"
                      label="My lines show"
                      help={YOUR_TEXT_HELP}
                      barred={theirText === "exchange" ? NOT_WITH_EXCHANGE : null}
                      value={yourText}
                      options={YOUR_TEXTS}
                      onChange={(v) => setYourText(v as YourText)}
                    />
                    {hintsChoice}
                    {kindChoice}
                    <Check
                      id="qso-show-speed"
                      label="Show my speed on each line"
                      help={SHOW_SPEED_HELP}
                      checked={showSpeed}
                      onChange={setShowSpeed}
                    />
                  </div>
                </Section>
                <Section name="after" title="After a QSO">
                  <div className="panelgroups">
                    <ChoiceGroup
                      id="qso-playback"
                      label="Play buttons"
                      help={playbackHelp(!keyed)}
                      value={playback}
                      options={PLAYBACKS}
                      onChange={(v) => setPlayback(v as Playback)}
                    />
                    <Check
                      id="qso-script-report"
                      label="Show a report after a script"
                      help={SCRIPT_REPORT_HELP}
                      checked={scriptReportOn}
                      onChange={setScriptReportOn}
                    />
                    <Check
                      id="qso-replay"
                      label="Continue plays the station's last line again"
                      help={REPLAY_HELP}
                      checked={replayOnContinue}
                      onChange={setReplayOnContinue}
                    />
                  </div>
                </Section>
              </>
            ),
          },
          {
            id: "copy",
            label: "Typing",
            scope: "On the QSO page. The Copy page has its own.",
            content: (
              <Section name="copy" title="Typing">
                <div className="panelgroups">
                  <ChoiceGroup
                    id="qso-copy-input" barred={copyBar}
                    label="Copy in"
                    help={COPY_INPUT_HELP}
                    value={copyInput}
                    options={COPY_INPUTS}
                    onChange={(v) => setCopyInput(v as CopyInput)}
                  />
                  <Check
                    id="qso-grade-typing" barred={slotsBar}
                    label="Grade slots as I type"
                    help={GRADE_TYPING_HELP}
                    checked={gradeTyping}
                    onChange={setGradeTyping}
                  />
                  <Check
                    id="qso-lock-copy" barred={copyBar}
                    label="Lock my copy when I start sending"
                    help={LOCK_HELP}
                    checked={lockCopy}
                    onChange={setLockCopy}
                  />
                  <ChoiceGroup
                    id="qso-locked-shows" barred={copyBar}
                    label="My locked copy shows"
                    help={LOCKED_SHOWS_HELP}
                    value={lockedShows}
                    options={LOCKED_SHOWS}
                    onChange={(v) => setLockedShows(v as LockedShows)}
                  />
                  <Check
                    id="qso-allow-edits" barred={copyBar}
                    label="Allow edits"
                    help={ALLOW_EDITS_HELP}
                    checked={allowEdits}
                    onChange={setAllowEdits}
                  />
                </div>
              </Section>
            ),
          },
          {
            id: "sound",
            label: "Sound",
            scope: "Volume is the same on every page. Station pitch, Noise, QRN, QRM and QSB are the same on the Copy and QSO pages.",
            content: soundSection,
          },
          { id: "speed", label: "Speed", scope: "The same on the Send and QSO pages.", content: speedSection },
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
                  // Always the microphone here, so a calibration always applies.
                  appliesToTake: true,
                  rereading: false,
                  onCalibrate,
                  // The session holds the microphone open, and its copy is read
                  // through this correction.
                  locked: recorder !== null,
                  needAccess: rec.needAccess,
                  onAllow: () => void rec.grantAccess(),
                }}
              />
            ),
          },
        ]}
      />

      <main className="panel qso" data-testid="qso">
        {/* The page's heading, for a screen reader: the page switch shows the name. */}
        <h2 className="visually-hidden">QSO</h2>
        <div className="qsotop">
          <div className="copyhead" role="status" aria-live="polite">
            <span className="uplabel" data-testid="qso-state" data-state={state}>
              {STATE_WORDS[state]}
            </span>
            <span className="copysay qsostatus">{status}</span>
            <span className="visually-hidden" data-testid="qso-logged">
              {loggedSay}
            </span>
            {run && tally && (
              <span className="hint qsotally" data-testid="qso-tally" data-format={run.format} data-made={run.made}>
                {tally}
              </span>
            )}
          </div>

          <div className="qsocontrols">
            <DebugDownload session={debugSession} current={debugCurrent} />
            <DebugTools>
              <DebugDownload session={debugSession} current={debugCurrent} />
              <MicReadout rec={rec} />
            </DebugTools>
            {/* Your speed does two jobs: your sending is copied at it, and each
                new station answers at it. QRS and QRQ change the station's speed
                alone. */}
            {/* Only once QRS or QRQ has moved it: a station starts at your speed,
                and the guide says so. */}
            {/* Only with slots on the page: Exchange and the other modes show
                none, so there is nothing to select. */}
            {playback === "always" &&
              lines.some((l) => !l.you && l.input === "slots" && theirModeOf(l) === "copy") && (
              <div className="modeswitch" role="group" aria-label="Play the selected slot">
                {slotPlay("Letter", `Play the selected letter (${ALT}+C)`, playLetter, "qso-play-letter")}
                {slotPlay("Word", "Play the selected word", playWord, "qso-play-word")}
              </div>
            )}
            {!same(sentSpeed(theirSpeed, theirFist), speed) && (
              <span className="hint" data-testid="qso-their-speed">
                The station sends at {fmtSpeed(sentSpeed(theirSpeed, theirFist))}
                {theirFist ? ` on ${keyName(theirFist.key)}` : ""}.
              </span>
            )}
          </div>
        </div>

        {guideShown && (
          <div className="qsoguide prose" data-testid="qso-guide">
            <QsoGuide onSettings={showSettings} settingsOpen={settingsOpen} shown={guideKind} onShown={setGuideKind} />
          </div>
        )}

        <div className="qsobody">
          <div
            className="qsomain"
            ref={logBox}
            onScroll={(e) => {
              const box = e.currentTarget;
              atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < END_SLACK_PX;
            }}
          >
            <ol
              className="qsolog"
              data-testid="qso-log"
              role={bookTable ? "table" : undefined}
              aria-label={bookTable ? "Logbook" : undefined}
              onMouseUp={onLogMouseUp}
            >
              {/* Each QSO: its lines, and its report beside them once it is
                  over. A line divides one QSO from the next. */}
              {book && bookHead(bookLabels(qsoGroups(lines)[0]?.qso ?? qsoNo.current), "first")}
              {qsoGroups(lines).map((group, g, all) => {
                if (book && !isScript(ends[group.qso] ?? qso.current)) return bookRow(group, g, all);
                return (
                <Fragment key={group.at[0]}>
                  <li className="qsogroup">
                    <ol className="qsolines">
                      {group.at.map(lineItem)}
                      {writing?.n === group.qso && modelWait(group.at)}
                      {qsoTapeRow(group.qso, g, false, qsoReport(group.qso))}
                    </ol>
                  </li>
                  {g < all.length - 1 && <li className="qsodivider" role="separator" data-testid="qso-divider" />}
                </Fragment>
              );
              })}
              {/* Not an over already answered: after a reply, the last one is
                  still the copy until the recording starts over. */}
              {recorder &&
                phase === "listening" &&
                !typing &&
                copy.turn !== answered.current &&
                yourText !== "none" &&
                !headless(qsoNo.current) &&
                (copy.text || copy.keying) && (
                <li className="you live">
                  <span className="who">{qso.current.you || "You"}</span>
                  <span
                    className={yourText === "hidden" ? "text blurred" : "text"}
                    aria-hidden={yourText === "hidden"}
                  >
                    {copy.text}
                    {copy.keying && <span className="keying"> {copy.keying}</span>}
                  </span>
                  {/* The room the line's end takes once it is sent, kept
                      empty while you send, so the text wraps where it will
                      stay: the speed at your set speed until it is read. */}
                  <span className="lend reserve" aria-hidden="true">
                    {(showSpeed || showTheirSpeed) && <span className="lwpm">{showSpeed && wpmOf(copy.sentWpm ?? speed)}</span>}
                    {allowEdits && <span className="lspace" />}
                    {playback === "always" && <span className="lspace" />}
                    <span className="lspace" />
                  </span>
                </li>
              )}
            </ol>

            {(suggestion || hintWriting) && (
              <p className="qsohint" data-testid="qso-hint">
                Suggested reply:
                {hintWriting && <ModelMark writing="hint" />}
                {suggestion && <code>{suggestion}</code>}
              </p>
            )}

            {note && (
              <p className="hint qsonote">
                {note}
                {finished !== null && (
                  <>
                    {" "}
                    <button
                      className="link"
                      data-testid="qso-grade"
                      onClick={() => {
                        close(finished);
                        setNote("");
                      }}
                    >
                      Grade my copy
                    </button>
                  </>
                )}
              </p>
            )}

          </div>
        </div>
      </main>
      {pitchDialog && (
        <StationPitchDialog
          call={qso.current.them.call}
          hz={qso.current.them.pitchHz ?? pitchIn(qso.current.them.toneHz, pitch)}
          note={`${qso.current.them.call} sends at this pitch for the rest of this QSO. The next station picks its pitch from Station pitch.`}
          station={{ call: qso.current.them.call, speed: theirSpeed, fist: withKeys(qso.current.them, keyStyle.keys).fist }}
          gainDb={gainDb}
          onPreview={() => {
            player.stop();
            listen.stop();
          }}
          onCancel={() => setPitchDialog(false)}
          onSet={(hz) => {
            const call = qso.current.them.call;
            qso.current = { ...qso.current, them: { ...qso.current.them, pitchHz: hz } };
            const due = pending.current;
            if (due && due.them.call === call) pending.current = { ...due, them: { ...due.them, pitchHz: hz } };
            // The station's lines already sent in this QSO play again at the new pitch.
            const n = qsoNo.current;
            setLines((l) => l.map((line) => (line.qso === n && !line.you && line.who === call ? { ...line, toneHz: hz } : line)));
            setPitchDialog(false);
          }}
        />
      )}
      {scriptDraft && (
        <CopyText
          text={scriptDraft.text}
          picks={scriptDraft.picks}
          you={scriptDraft.you}
          onStart={startScript}
          onCancel={() => setScriptDraft(null)}
          onConfigureUser={() => {
            setScriptDraft(null);
            settings.show("you");
          }}
        />
      )}
    </>
  );
}
