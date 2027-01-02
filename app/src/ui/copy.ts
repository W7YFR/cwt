/* Every name and tooltip the interface uses.
 *
 * Worth spelling the class names out because they are only obvious once you
 * know the model: "intra-char gap" is easy to read as the gap *between*
 * characters, which is a different class with a target three times as large.
 *
 * Short, and about what the reader does next. A tooltip is read standing over
 * a control with a decision to make, not sat down — the reasoning behind a
 * setting belongs in the module that implements it, where the person who needs
 * it is looking.
 */

import type { BlockKind } from "@/types";

export const CLASS_LABEL: Record<BlockKind, string> = {
  dit: "dit",
  dah: "dah",
  "element-gap": "intra-char gap",
  "char-gap": "character gap",
  "word-gap": "word gap",
  pause: "rest",
};

/** Longer names, for the tooltip over a block on the chart. */
export const CLASS_LONG: Record<BlockKind, string> = {
  dit: "dit",
  dah: "dah",
  "element-gap": "intra-character gap",
  "char-gap": "character gap",
  "word-gap": "word gap",
  pause: "rest",
};

export const CLASS_HELP: Record<BlockKind, string> = {
  dit:
    "A short mark, and the unit everything else is measured in: 1.00u by " +
    "definition. Off target means your dits are uneven, not slow.",
  dah:
    "A long mark \u2014 3.00u, exactly three dits. Keyed short is the usual " +
    "reason a letter comes back as a different one.",
  "element-gap":
    "The silence INSIDE one character, between its own dits and dahs. Should " +
    "be 1.00u. Too narrow to label on the chart, so hover the bracket for the " +
    "length; clicking plays the character it is inside.",
  "char-gap":
    "The silence BETWEEN two letters of a word. Should be 3.00u, and wider " +
    "under Farnsworth \u2014 the target column has the figure for the speeds " +
    "now set. Clicking plays the letter either side with the gap between.",
  "word-gap":
    "The silence between two words. Should be 7.00u, wider under Farnsworth. " +
    "Long enough and it becomes a rest, which is not graded. Clicking plays " +
    "the word either side.",
  pause:
    "A silence long enough to be you stopping rather than spacing. Not " +
    "graded, and drawn at a fixed width with its real length on the label.",
};

/** Appended to a deviation row's class tooltip. A single element being out is
 *  a different claim from the class average being out, and the table shows
 *  both — so each has to say which it is. */
export const DEVIATION_NOTE =
  " This row is one element, not the class average — the class can sit inside " +
  "tolerance and still have this one out.";

export const COLLAPSE_RESTS_HELP =
  "A silence longer than three word gaps is you stopping, not mis-spacing. " +
  "Collapsed, it takes a fixed sliver of the chart and stays out of the " +
  "grading. Off, every silence is graded and drawn to scale.";

export const PACE_CURSOR_HELP =
  "A cursor runs along the target in real time while you record, after a " +
  "count-in. A metronome you can see. It is a guide, not a gate: falling " +
  "behind costs nothing but the drift plot showing it.";

export const PACE_ABSOLUTE_HELP =
  "Show the clock axis while a paced take runs, and put your view back " +
  "after. The cursor moves in real time and the per-character axis does not, " +
  "so the two disagree about how far along you are. Off if you would rather " +
  "the chart held still.";

export const CHAR_MARKERS_HELP =
  "Draw each character as a tick where it starts, instead of the dits and " +
  "dahs inside it. What is being practiced is when the next character " +
  "begins, not how long this one was. The grading does not change.";

export const ZEN_MODE_HELP =
  "While you record, the message alone on screen in large type, with the " +
  "clock and the way to stop. No beat and no count-in.";

export const PLAIN_FOLLOW_HELP =
  "While you record, slide the next word to the left edge of the chart as " +
  "you begin the last letter of a word, and stop the take a second or so " +
  "after the last character. Off, the chart stays where it is and the take " +
  "runs until you stop it.";

export const PLAIN_GRADING_HELP =
  "Put a dot under each character of the target on the chart as you key " +
  "it. It turns blue once the character is read back right, and red if it " +
  "was wrong or left out.";

export const PLAIN_MODE_HELP =
  "Record with the chart in view, and no cursor or count-in.";

/** What each recording mode does, for the switch in the record bar. Their
 *  options are in Settings. */
export const MODE_HELP = {
  plain: PLAIN_MODE_HELP,
  paced: PACE_CURSOR_HELP,
  zen: ZEN_MODE_HELP,
} as const;

export const ZEN_PROGRESS_HELP =
  "Color each character of the message as you start to key it, so you can " +
  "see where you are. The take stops itself a second or so after the last " +
  "character, so you still have a chance to send it again.";

export const ZEN_GRADING_HELP =
  "Put a dot under each character you key, in place of coloring the letters. " +
  "It turns blue once the character is read back right, and red if it was " +
  "wrong or left out. A red bar in front of a word means the space before " +
  "that word was too short.";

export const PACE_LEAD_HELP =
  "How long the count-in runs before the cursor reaches the first " +
  "character. Recording starts the moment you click either way, and the dead " +
  "air at the front is trimmed off.";

export const BREAK_HELP =
  "How long the target waits at each break in the message. It sets the pace " +
  "cursor and the target audio. A break is never graded, so you can rest " +
  "longer or shorter.";

export const TIMES_HELP =
  "How many times you send the message in one take. The box still holds one " +
  "copy; the target you hear, the row the chart draws and what you are " +
  "graded against carry that many, with a break between each.";

export const TIMES_FILE_HELP =
  "Not for a recording opened from disk. It says how many passes you are " +
  "about to send, and a file already holds what it holds.";

export const GAIN_HELP =
  "Applied at playback only — the recording and any download stay at the level " +
  "you recorded.";

export const QSB_HELP =
  "How deep the station's signal fades, as it does over the air. With noise on, a deep fade " +
  "drops the signal into the noise. *Off* sends a steady signal.";

export const BAND_ON_HELP =
  "Turn noise, QRN, QRM and QSB on and off together. Off sends a clean signal, and keeps " +
  "their settings for when you turn them on again.";

export const KEY_STYLE_HELP =
  "What the stations send with. *Keyer*: every station sends with a keyer. *Mixed*: mostly a keyer, now and " +
  "then a bug or a straight key, as on the air. *Custom*: each station uses one of the keys you check. Friends use their own.";
export const AGC_HELP =
  "How the receiver keeps what you hear at one level, as a radio's AGC does. Under a strong " +
  "signal the band goes quiet, and it comes back up between characters and words: fast at " +
  "*Fast*, slowly at *Slow*. *Off* keeps the band at one level.";

export const NOISE_HELP =
  "How loud the band noise is, under the station's signal. *Off* sends a clean signal.";

export const BREAK_IN_HELP =
  "How long the band stays cut after your last mark, as a radio's break-in delay. *Full* is " +
  "full break-in (QSK): you hear the band between your marks.";

export const QRN_HELP =
  "Static crashes, as from lightning far away, on top of the station's signal.";

export const QRM_HELP =
  "Another station near the frequency, sending a QSO of its own, and how loud it is under " +
  "the station you copy.";

export const PITCH_HELP =
  "Each station sends at its own pitch, picked at random between the two ends. " +
  "Drag the ends together to hear every station at one pitch. The default is 550 to 750 Hz.";

export const PREVIEW_HELP =
  "*All* plays three stations again and again over the band: one at the lowest pitch, one in the middle and one at the highest.\n\n" +
  "*Pitch* plays the same three stations with nothing added.\n\n" +
  "*Band* plays the band alone.\n\n" +
  "You hear each change as you make it. The QSO on the page gets the new sound when you close these settings.";

export const OPEN_FILE_HELP = "Open a recording from disk";

/** Why a file cannot join a session that already has attempts in it. */
export const OPEN_FILE_CLOSED =
  "A recording sets the speed for the session, so it can only start one. " +
  "Clear or start a new session to open a file.";

/** Why a file cannot be opened while a playlist is on the page. */
export const OPEN_FILE_PLAYLIST = "Leave the playlist to open a file. A recording sets a speed of its own.";

export const AT_GOAL_HELP =
  "What a playlist does when a run reaches the goal. With *Next drill and " +
  "record*, a run that misses the goal starts another recording of the same " +
  "drill. With the other two, the playlist waits for you. To go through a " +
  "playlist without pressing a button, each recording also has to stop by itself. Paced mode always does. In Plain " +
  "mode, turn on *Scroll the chart with me, and stop when I finish*. In Zen " +
  "mode, turn on *Show where I am in the message*.";

export const RUN_SORT_HELP =
  "What order the attempts are drawn in. A run keeps the number it was " +
  "recorded with wherever it lands, and nothing about the grading moves. " +
  "*Best* means most consistent: you can send every character " +
  "correctly and still be all over the place.";

export const ZOOM_HELP =
  "Scroll over the chart to zoom where the pointer is. *Fit* zooms so the whole session fills the width, " +
  "as the chart does when it opens. *Loop* replays the range or the whole track each time it reaches " +
  "its end. L turns Loop on and off.";

export const DEVIATION_SCOPE_NOTE =
  "Hover a value to find it on the chart, click to hear it. You get what the " +
  "class covers: the character for a dit, dah or intra-char gap, the " +
  "characters either side of a letter gap, the words either side of a word " +
  "gap.";

/* ---- what the calibration result is reporting ---------------------------- */

export const CAL_TAIL_HELP =
  "How long a note keeps sounding after the key comes up — the time it " +
  "spends within 20 dB of full level. Against the dit at the speed you " +
  "calibrated, this is what the verdict is.";

export const CAL_MAXWPM_HELP =
  "The speed at which that tail is still three quarters of a dit or less. " +
  "Send faster and elements start running together.";

export const CAL_CORRECTION_HELP =
  "How much longer every mark reads than it was keyed. That time is moved " +
  "from the end of each mark into the silence after it, so the recording\u2019s " +
  "length never changes. Measured by holding a paddle at a speed you state.";

export const RUN_SCORES_HELP =
  "Each run\u2019s two scores in the gutter beside its name: how much " +
  "landed inside the tolerance, and how much decoded to the target. Which " +
  "run went better, without clicking through them one at a time.";

export const CAPTION_ALL_HELP =
  "Caption every run with what it came out as, rather than only the one " +
  "being read. The band is reserved either way, so nothing moves — what you " +
  "get is every decode at once.";

export const LETTER_SIZE_HELP =
  "How large the letters over and under the marks are. The rows make room for them.";

export const IGNORE_CONSTRUCTION_HELP =
  "Grade only the spacing between characters and between words. An " +
  "automatic keyer forms each character, so its dits, dahs and inner gaps " +
  "are left out of the score, the tables and the chart.";

export const ADVANCED_GRADING_HELP =
  "The three tables under the chart: every class with its jitter, the " +
  "deviations worth working on, and what came out against what you meant. " +
  "Off by default — turn them on when the scores say it did not go well and " +
  "you want to know why.";

export const SHOW_DOWNLOADS_HELP =
  "The download buttons: your audio, the target at the speeds now set, the " +
  "chart as a PNG, and every number on the page as JSON.";

export const SHOW_HINTS_HELP =
  "The notes saying what clicking, scrolling and dragging do, which keys " +
  "work, and what hovering a deviation gets you. The color key stays either " +
  "way \u2014 it is a legend, not an instruction.";

export const SHOW_RUNS_HELP =
  "How many of the session\u2019s attempts the chart draws. All of them is " +
  "the comparison: the rows share one column axis, so they read down as well " +
  "as along. The last alone is the loop — send it, look at it, send it again.";

export const SHOW_CHART_CONTROLS_HELP =
  "The row above the chart: the order the rows are in, the axis, which " +
  "attempts are drawn, and the zoom. The cog stays either way, so there is " +
  "always a way back.";

/* Why a setting is barred. Each is shown on the setting itself, dimmed in
   place, above what the setting does. A barred setting stays where it is, so
   the panel does not move under the pointer as other settings change. */

export const NEEDS_LIVE_PROGRESS = "Needs *Show where I am in the message*.";
export const NEEDS_RUNS = "Needs more than one run.";
export const NEEDS_RUNS_SHOWN = "Needs more than one run on the chart.";
export const ONE_INPUT = "This is the only input the browser offers.";
export const NEEDS_MIC_ALLOWED = "Needs the microphone allowed. The browser lists the inputs after you allow it.";
export const CAL_FILE = "Not for a recording opened from disk. A file is read exactly as recorded.";
export const CAL_ADAPTER = "Not for a take keyed on the Vail adapter. The adapter sends the timing straight from the key.";
export const CAL_MORSERINO = "Not for a take keyed on the Morserino. The Morserino sends the timing straight from the key.";
export const CAL_NONE = "No calibration is saved for this input. *Calibrate* to make one.";
export const CAL_REREADING = "Re-reading the session.";
export const NEEDS_BAND = "Needs *Noise*, *QRN* or *QRM* on.";
export const NEEDS_LINES_COPY = "Needs *Each line shows* = *Copy*.";
export const NEEDS_THEIR_LINES_COPY = "Needs *The station's lines show* = *Copy*.";
export const NEEDS_SLOTS = "Needs *Copy in* = *Slots*.";
export const NOT_WITH_EXCHANGE = "Not with *The station's lines show* = *Exchange*.";
export const NOT_AT_END = "Not with *Copy in* = *At the end*.";
export const NEEDS_BAND_BETWEEN = "Needs *Play the band between the station's lines*.";
export const NEEDS_BAND_ON = "Needs *Play noise, QRN, QRM and QSB*.";
export const NEEDS_PAUSE = "Can't change this while recording. Press *Pause* first.";

export const MIC_HELP = "The input the next recording is made from.";
export const CAL_HELP =
  "The correction for this input's sound path. Changing it re-reads the " +
  "recordings on screen.";

/** A barred setting's tooltip: why it is barred, then what it does. */
export function barredTitle(reason: string | null, help: string): string {
  return reason ? `${reason}\n\n${help}` : help;
}
