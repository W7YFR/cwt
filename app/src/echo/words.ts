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
 *  ladder, each word changes one letter of the word before it, or adds one.
 *  A ladder never takes a letter away, so its words only grow. A step uses
 *  only its own letters and the letters of the steps before it. */
export interface Step {
  readonly adds: string;
  readonly ladders: readonly string[];
}

/** Progression's steps, in order. The first steps use the letters heard
 *  most. The words grow longer from step to step. */
export const STEPS: readonly Step[] = [
  {
    adds: "ETAN",
    ladders: [
      "AT EAT NEAT",
      "AN ANT",
      "TAN TEN",
    ],
  },
  {
    adds: "OS",
    ladders: [
      "TO TOO TOE TONE STONE STONES",
      "SO NO NOT NOTE NOTES",
      "ON ONE ONES",
      "SON SOON",
      "SEA SEE SET SETS SEAS SEAT SENT TENT TEST NEST NESTS TESTS",
      "SAT OAT OATS EATS",
    ],
  },
  {
    adds: "IR",
    ladders: [
      "IN IT SIT SIN TIN TIE TIRE TORE SORE SNORE STORE STARE STARS START",
      "AIR SIR STIR STAR SEAR NEAR TEAR TEARS",
      "RAT RAN RAIN RAINS TRAINS",
      "ROT RIOT RIOTS",
      "OR ORE ARE",
      "RISE RISEN",
    ],
  },
  {
    adds: "HD",
    ladders: [
      "HE HER HERD HERO HERE HARE HATE HATS HEATS HEADS READS ROADS",
      "HAT HAD HID DID AID ADD AND SAND HAND HARD HEARD HEART",
      "HIT HOT DOT DOE HOE SHOE SHOT SHORT SHORE SHARE SHADE SHADES",
      "HEN DEN DENT",
    ],
  },
  {
    adds: "LU",
    ladders: [
      "LOT LIT LIE LID LIDS LIES LINES LANES LANDS LENDS",
      "LAD LOAD LEAD LEND LAND LANE LONE LOSE LOST LAST LEST LEAST",
      "OUT NUT RUT RUN SUN SUE DUE DUET DUST RUST",
      "ROLE SOLE SOLD TOLD HOLD HOLE",
      "ALL TALL TALE TILE TILL HILL HILLS",
    ],
  },
  {
    adds: "CM",
    ladders: [
      "ME MET MEN MAN MAT MATH MASH CASH CAST CART CHART",
      "CAT COT COST MOST MUST MUSH MUSE MUTE MATE MANE CANE CAME",
      "CAN CAR CARD CORD CORN CORE MORE MOLE MILE MINE MIND MILD",
      "ICE NICE MICE RICE DICE DIME DOME HOME SOME COME CODE CONE",
    ],
  },
  {
    adds: "WG",
    ladders: [
      "TON TOWN DOWN GOWN",
      "WE WET GET GOT GOD GOLD GOOD WOOD WORD WORLD",
      "WIT WITH WISH WISE WIDE WINE WING RING SING SINGS SONGS",
      "WAR WARM WARN WORN",
      "WIN WON WOW LOW TOW HOW SOW SEW SAW SAG STAG SNAG",
    ],
  },
  {
    adds: "FY",
    ladders: [
      "FAT FIT FIST FAST FACT FACE FATE FARE FARM FORM FORT",
      "FAR FAIR FAIL FALL FELL FULL FUEL FEEL FEED FEET FELT",
      "TOY TRY DRY FRY FLY SLY SAY LAY DAY WAY WAYS",
      "SOFT LOFT LEFT LIFT GIFT GIFTS",
    ],
  },
  {
    adds: "PB",
    ladders: [
      "BIG BIT BID BIND BEND BOND BOLD BOLT BOAT BOAST BEAST BEASTS",
      "BAG BAT BRAT BEAT BENT BEST PEST POST PORT PORTS POSTS PESTS",
      "BOY BUY BUT BET BED BRED BREW BROW BLOW BLEW BLED BLEND",
      "PAN PANT PLANT",
      "TIP TRIP TRAP STRAP",
    ],
  },
  {
    adds: "KV",
    ladders: [
      "KIT KID KIN PIN PINK PICK KICK SICK STICK STACK SNACK SHACK",
      "ASK TASK TALK TACK SACK RACK ROCK LOCK LOOK TOOK HOOK BOOK",
      "INK SINK LINK LINE LIKE LAKE MAKE BAKE RAKE WAKE CAKE CAVE",
      "VAN VANS VANE VINE DINE DIVE LIVE FIVE GIVE GAVE RAVE SAVE",
    ],
  },
  {
    adds: "JXQZ",
    ladders: [
      "JAM JAR JAW JAB JOB JOG JOY JOT JET JETS JOTS JOBS",
      "SIX MIX FIX FOX BOX BOW BOG LOG DOG DIG JIG JIGS",
      "TAX TAXI",
      "QUIZ QUIT QUITE QUOTE QUOTES",
      "GATE GAZE MAZE HAZE DAZE",
      "ZAP ZIP ZIPS",
    ],
  },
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
