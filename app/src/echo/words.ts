/* What the Echo page sends: call signs, ham words, common words, or a list of
 * your own.
 *
 * Pure.
 */

import { ENGLISH_WORDS } from "@/qso/chatwords";
import { pick, randomCall, randomStation, type Rand } from "@/qso/station";

/** Which calls: any, US only, or DX only. */
export type CallKind = "any" | "us" | "dx";

/** Which words: ham words, common words, or both. */
export type WordList = "ham" | "common" | "both";

/** Words heard on the air: Q codes, abbreviations, and the words of the
 *  hobby. */
const HAM = `
CQ DE TU TNX TKS FB OM YL XYL OP QTH QRL QRM QRN QRS QRQ QRP QRO QSB QSL QSO QSY QRZ QRV QRX QRT RST UR ES HR HW
WX RIG ANT PWR AGN PSE SRI FER GA GE GM GN CUL CU NAME BEAM DIPOLE YAGI VERT KEY BUG PADDLE TEMP RAIN SUN CLDY HOT
COLD SIG SIGS RPT CPY SOLID HPE NR ABT AGE BURO CFM DX GL HI LID MSG NIL OB OT RCVD RX TX SKED TEST WKD WPM 73 88
5NN 599 579 559 RADIO COAX TUNER WATTS BAND BANDS LOG CLUB CONTEST POTA SOTA PARK SUMMIT MORSE CODE CW SHACK HAM
WIRE LOOP TOWER MAST KEYER AMP BATTERY SOLAR QRP FIELD MOBILE PORTABLE EFHW HEX DAY NITE MNI FINE GUD NICE COPY
`;

/** Common words that read oddly with no apostrophe, left out. */
const NOT_COMMON = new Set(["DONT", "DIDNT", "DOESNT", "ISNT", "CANT", "IM", "THATS", "WHATS", "LETS", "ITS"]);

const HAM_WORDS: readonly string[] = [...new Set(HAM.split(/\s+/).filter(Boolean))];
const COMMON_WORDS: readonly string[] = ENGLISH_WORDS.filter((w) => !NOT_COMMON.has(w));

/** The shortest and longest word, in letters. */
export interface Letters {
  readonly min: number;
  readonly max: number;
}

/** Every word in `list` with `letters` letters. With none that fit, every
 *  word in the list. */
export function wordsIn(list: WordList, letters: Letters): readonly string[] {
  const all = list === "ham" ? HAM_WORDS : list === "common" ? COMMON_WORDS : [...new Set([...HAM_WORDS, ...COMMON_WORDS])];
  const fit = all.filter((w) => w.length >= letters.min && w.length <= letters.max);
  return fit.length ? fit : all;
}

/** DX prefixes, each with the call area's digit when it has its own, as
 *  HB9. */
const DX_PREFIXES = [
  "G", "M", "GM", "GW", "EI", "F", "DL", "DK", "DJ", "EA", "I", "IK", "ON", "PA", "OK", "OM", "SP", "HA", "OE", "HB9",
  "LA", "SM", "OH", "OZ", "ES", "YL", "LY", "S5", "9A", "LZ", "YO", "SV", "UA", "UR", "TF", "4X", "JA", "JH", "JR", "HL",
  "BV", "VK", "ZL", "ZS", "PY", "LU", "CE", "CX", "XE", "VU", "9V", "DU", "HS", "YB", "A7", "CT", "EA8", "OA", "HK",
];

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function letters(rand: Rand, n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += LETTERS[Math.floor(rand() * LETTERS.length)]!;
  return out;
}

/** A DX call: a prefix, a digit unless the prefix has one, and one to three
 *  letters. */
export function dxCall(rand: Rand): string {
  const prefix = pick(rand, DX_PREFIXES);
  const digit = /\d$/.test(prefix) ? "" : String(Math.floor(rand() * 10));
  const r = rand();
  return `${prefix}${digit}${letters(rand, r < 0.15 ? 1 : r < 0.6 ? 2 : 3)}`;
}

/** How often Any sends a DX call. The rest are US and Canada. */
const ANY_DX = 0.3;
/** How often a call ends in /P or /M, with Portable on. */
const PORTABLE = 0.2;

function oneCall(rand: Rand, kind: CallKind): string {
  return kind === "us" ? randomCall(rand) : kind === "dx" || rand() < ANY_DX ? dxCall(rand) : randomStation(rand).call;
}

/** The most calls drawn to find one of the length asked for. */
const TRIES_FOR_LENGTH = 500;

/** A call of `kind`, `length` characters long when given, not counting a
 *  /P or /M. With `portable`, now and then with /P or /M. */
export function randomEchoCall(rand: Rand, kind: CallKind, portable: boolean, length?: Letters): string {
  let call = oneCall(rand, kind);
  if (length) {
    for (let i = 0; i < TRIES_FOR_LENGTH && (call.length < length.min || call.length > length.max); i++) call = oneCall(rand, kind);
  }
  return portable && rand() < PORTABLE ? `${call}/${rand() < 0.5 ? "P" : "M"}` : call;
}

/** The words in a text you typed or a .txt file you opened: anything
 *  between spaces or new lines, upper case. A comma counts as a space, so a
 *  list pasted as W1AW, N5ZO reads as two words. Only characters CW can send
 *  stay. */
export function listWords(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((w) => w.toUpperCase().replace(/[^A-Z0-9/?.=]/g, ""))
    .filter(Boolean);
}

/** Draws words from a list: shuffled, with no word again until all have
 *  gone, or in order, from the top again at the end. */
export interface Draw {
  next(): string;
}

/** In order, the draw starts at word `from`, as for a run that goes on
 *  after a reload. */
export function drawFrom(words: readonly string[], shuffled: boolean, rand: Rand, from = 0): Draw {
  let left: string[] = [];
  let at = from;
  let last = "";
  const deal = () => {
    left = [...words];
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [left[i], left[j]] = [left[j]!, left[i]!];
    }
    // Never the same word twice in a row across a new deal.
    if (left.length > 1 && left[left.length - 1] === last) [left[0], left[left.length - 1]] = [left[left.length - 1]!, left[0]!];
  };
  return {
    next() {
      if (words.length === 0) return "";
      if (!shuffled) return words[at++ % words.length]!;
      if (left.length === 0) deal();
      last = left.pop()!;
      return last;
    },
  };
}

/** One step of Progression: the letters it adds, and its ladders. In a
 *  ladder, each word is one letter away from the word before it: one letter
 *  changed, added or taken away. A step uses only its own letters and the
 *  letters of the steps before it. */
export interface Step {
  readonly adds: string;
  readonly ladders: readonly string[];
}

/** Progression's steps, in order. The first steps use the letters heard
 *  most. The words grow longer from step to step. */
export const STEPS: readonly Step[] = [
  { adds: "ETAN", ladders: ["NET NEAT EAT AT ANT AN TAN TEN TENT"] },
  { adds: "OS", ladders: ["TO TOO TOE TONE ONE ON TON SON SO NO NOT NOTE NOSE"] },
  { adds: "IR", ladders: ["IN IT SIT SIN TIN TIE TIRE TORE SORE SNORE STORE STARE STAR STIR"] },
  { adds: "HD", ladders: ["HE HEN THEN THE SHE SHED SHOD SHOE HOE DOE DO DOT HOT HAT HEAT HEART HEARD HEAD READ ROAD"] },
  { adds: "LU", ladders: ["LOT LOST LOSS LESS LEST LEAST", "LEAN LEAD LOAD LOUD", "SUN RUN RUT RUST DUST DUET DUE SUE"] },
  { adds: "CM", ladders: ["ME MEN MAN MAT CAT CAN CANE CONE CORE CORD CARD CART CHART CHAT CHAR CHAIR CHAIN CHIN COIN CORN"] },
  { adds: "WG", ladders: ["TO TOW TOWN DOWN GOWN OWN SOWN SOW SNOW SLOW LOW LOG LONG SONG SING RING WING WINGS"] },
  { adds: "FY", ladders: ["FAT FIT FIST FAST FACT FACE FATE FARE FAR FAIR FAIL FALL FELL", "SAY DAY DRY FRY FLY SLY SHY WHY"] },
  {
    adds: "PB",
    ladders: ["PAN PANT PLANT PLAN PLAY PRAY TRAY TRAP TRIP TIP TOP STOP", "BEAT BEAN BEAD BREAD BRED BLED BLEND BEND BOND"],
  },
  {
    adds: "KV",
    ladders: ["KIT KNIT KNOT KNOW KNEW", "VAN VAT VET VEST VAST", "LIKE LAKE TAKE MAKE WAKE WAVE SAVE GAVE CAVE COVE DOVE LOVE LIVE"],
  },
  { adds: "JXQZ", ladders: ["SIX FIX FOX BOX BOY JOY JOG JOB JOT JET", "TONE ZONE BONE DONE DOZE DAZE GAZE MAZE", "QUITE QUIT QUIZ"] },
];

/** The words of a step, in order. */
export function stepWords(step: Step): string[] {
  return step.ladders.flatMap((l) => l.split(" "));
}

/** The words of Progression from step `from` (from 1) to the last step, in
 *  order. A run that gets past the last step starts again at step 1. With
 *  `only`, the words of step `from` alone. */
export function progressionFrom(from: number, only = false): string[] {
  const at = Math.min(Math.max(1, Math.round(from)), STEPS.length) - 1;
  if (only) return stepWords(STEPS[at]!);
  return [...STEPS.slice(at), ...STEPS.slice(0, at)].flatMap(stepWords);
}
