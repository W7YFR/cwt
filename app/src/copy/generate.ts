/* A QSO generated for the Copy page: both sides as text, then as sound.
 *
 * Two generated stations work each other through the QSO page's own script.
 * One calls CQ and sends what a suggested reply would (qso/hint.ts), in a
 * wording picked at random. The other answers as the QSO page's station
 * does (qso/run.ts). So a generated QSO reads as a QSO on the QSO page does,
 * in every format, and the station never has to ask again.
 *
 * A format is a run: the station that called CQ works one caller after
 * another. A plain CQ is a standard QSO with one station.
 *
 * The text is the answer key. Each line is sent at its station's speed and
 * pitch, so every character's time is known, with no decoder.
 *
 * Pure.
 */

import type { AgcMode } from "@/audio/agc";
import { fadeOf, NOISE_OFF_DB, seedOf } from "@/audio/qsb";
import { synthesize } from "@/audio/synth";
import { endLead } from "@/morse";
import { newQso } from "@/qso/cq";
import { GUIDE_IDS, type GuideId } from "@/qso/examples";
import { FORMATS } from "@/qso/formats";
import { hint, type Me } from "@/qso/hint";
import { callIn, following, isRun, respond, wpmOf, type AnyQso, type RunQso } from "@/qso/run";
import type { Speed } from "@/qso/speed";
import {
  DEFAULT_PITCH,
  onKey,
  randomCaller,
  randomPitch,
  regionOf,
  STANDARD_KEYS,
  withKeys,
  type FriendInfo,
  type PitchRange,
  type Rand,
  type Station,
} from "@/qso/station";
import type { Length } from "@/qso/wording";
import { targetTiming } from "@/timing";
import { BREAK_DEFAULT_SEC, longGapSec } from "@/timing/timeline";
import { isFist, type Fist, type KeyKind } from "@/timing/fist";
import type { Over, Recording } from "./decode";
import { overOfText } from "./lines";
import { addBand, QRM_OFF_DB, type QrmLine } from "./band";

/** What a generated QSO is: a standard QSO from a plain CQ, or a run of a format. */
export type Kind = GuideId;

/** One station of a generated QSO. */
export interface ScriptStation {
  readonly call: string;
  readonly toneHz: number;
  /** The speed it sends at, unless the page sets one for all. */
  readonly speed: Speed;
  /** Its fist on a bug. Absent: a keyer. */
  readonly fist?: Fist;
}

/** One line: an over, sent by one station. */
export interface ScriptLine {
  /** The station's place in `stations`. */
  readonly station: number;
  readonly text: string;
}

/** A QSO as text: generated, or given as text. In a generated one, the
 *  station that called CQ is the first. */
export interface Script {
  readonly kind: Kind | "text";
  /** Text given: what the page calls it. */
  readonly title?: string;
  /** Text given: the text as it was given, to edit again. */
  readonly source?: string;
  /** Text given: the station you set for each line, or null where the text
   *  says. */
  readonly picks?: readonly (number | null)[];
  readonly stations: readonly ScriptStation[];
  readonly lines: readonly ScriptLine[];
}

export interface MakeOptions {
  readonly kind: Kind;
  readonly rand?: Rand;
  /** The local hour, 0 to 23, for GM, GA or GE. Absent: at random. */
  readonly hour?: number;
  /** A standard QSO: how much each over says. */
  readonly length?: Length;
  /** A run: how many QSOs. */
  readonly qsos?: number;
  /** Your friends, from Settings. Now and then one calls, at most once. */
  readonly friends?: readonly FriendInfo[];
  /** The keys every station sends with, from Paddle. Absent or null: as on
   *  the air. Friends keep their own. */
  readonly keys?: readonly KeyKind[] | null;
  /** The pitches the stations send at, from Station pitch. Absent: the
   *  default. */
  readonly pitch?: PitchRange;
}

/** The speeds a standard QSO is sent at, slowest and fastest. The station that
 *  answers starts at the speed of the CQ, as on the QSO page. */
export const STANDARD_QSO_WPM: readonly [number, number] = [15, 25];

/** The closest two stations' pitches may be, in Hz. */
export const PITCH_APART_HZ = 40;

/** The most overs a generated QSO may take. Far more than any needs. */
const MOST_OVERS = 200;

function wpmIn(rand: Rand, [lo, hi]: readonly [number, number]): Speed {
  const wpm = lo + Math.floor(rand() * (hi - lo + 1));
  return { charWpm: wpm, farnsworthWpm: wpm };
}

/** A pitch in `range`, at least `PITCH_APART_HZ` from `from` when given and
 *  `range` has room for that. */
function pitchApart(rand: Rand, range: PitchRange, from?: number): number {
  const room = from !== undefined && (range.highHz - from >= PITCH_APART_HZ || from - range.lowHz >= PITCH_APART_HZ);
  for (;;) {
    const hz = randomPitch(rand, range);
    if (from === undefined || !room || Math.abs(from - hz) >= PITCH_APART_HZ) return hz;
  }
}

/** A station's fist, as a script station holds it: none for a keyer. */
function fistOf(s: Station): { fist?: Fist } {
  return s.fist ? { fist: s.fist } : {};
}

/** The station that calls CQ, as the hints send it. */
function meOf(s: Station): Me {
  return { call: s.call, name: s.name, qth: s.qth, region: regionOf(s), nr: s.nr ?? "", rst: s.rst };
}

/** A generated QSO of `kind`, both sides, start to finish. */
export function makeScript(options: MakeOptions): Script {
  const { kind, rand = Math.random, length = "full", qsos = 3, pitch = DEFAULT_PITCH } = options;
  const hour = options.hour ?? Math.floor(rand() * 24);
  const start = kind === "cq" ? null : kind;
  const keys = options.keys ?? null;
  const caller = withKeys(onKey(randomCaller(rand), start ? FORMATS[start].keys : STANDARD_KEYS), keys);
  const me = meOf(caller);
  const mySpeed = wpmIn(rand, start ? wpmOf(start, caller) : STANDARD_QSO_WPM);
  const stations: ScriptStation[] = [{ call: me.call, toneHz: pitchApart(rand, pitch), speed: mySpeed, ...fistOf(caller) }];
  const lines: ScriptLine[] = [];
  const voice = { rand, hour, pieces: length === "pieces" };
  const context = { rand, hour, length, region: me.region, speed: mySpeed };

  /** The place of the station in `qso`, added when first heard. */
  const placeOf = (qso: AnyQso): number => {
    const at = stations.findIndex((s) => s.call === qso.them.call);
    if (at >= 0) return at;
    // Apart from the station that runs: the two take turns. Callers in a
    // run never send at the same time, so they may share a pitch.
    const toneHz = pitchApart(rand, pitch, stations[0]!.toneHz);
    return stations.push({ call: qso.them.call, toneHz, speed: qso.speed, ...fistOf(withKeys(qso.them, keys)) }) - 1;
  };

  let qso: AnyQso = newQso(rand, me.call, mySpeed, options.friends);
  let done = 0;
  for (let n = 0; n < MOST_OVERS; n++) {
    const mine = hint(qso, me, start, voice);
    lines.push({ station: 0, text: mine });
    const turn = respond(qso, mine, context);
    qso = turn.qso;
    if (turn.reply !== null) lines.push({ station: placeOf(qso), text: turn.reply });
    if (!turn.ended) continue;
    done++;
    if (!isRun(qso) || done >= qsos) return { kind, stations, lines };
    let next = following(qso, rand) as RunQso;
    // Never a caller at the call of the station that runs.
    while (next.them.call === me.call) next = following(qso, rand) as RunQso;
    const call = callIn(next, rand);
    qso = call.qso;
    lines.push({ station: placeOf(qso), text: call.reply! });
  }
  const last = lines.slice(-6).map((l) => l.text).join(" / ");
  throw new Error(`A generated ${kind} QSO did not end: ${last}`);
}

/** How a script is sent. */
export interface SendOptions {
  /** The silence between two lines, in seconds. */
  readonly gapSec: number;
  /** One speed for every station, in place of each one's own. */
  readonly speed?: Speed | undefined;
  /** How deep each station fades, in dB. 0 or absent: no fading. */
  readonly qsbDb?: number;
  /** The band noise, in dB under each station's peak. Absent: none. */
  readonly noiseDb?: number;
  /** QRN, an index into `QRN_LEVELS`. Absent: none. */
  readonly qrn?: number;
  /** QRM, in dB under each station's peak. Absent: none. */
  readonly qrmDb?: number;
  /** The receiver's AGC. Absent: off. */
  readonly agc?: AgcMode;
  /** When the QRM station first sends, in seconds. Absent: as on the air. */
  readonly qrmFirstSec?: number;
  /** The band alone: as long as the QSO, with the same band, and none of
   *  its stations. */
  readonly bandOnly?: boolean;
  readonly rate?: number;
}

/** Text given: the pause between two lines from one station, in seconds,
 *  when the gap between lines is longer. */
export const SAME_STATION_PAUSE_SEC = 0.5;

/** Silence before the first line and after the last, in seconds. */
const LEAD_SEC = 0.5;

/** How loud each station is: below full scale, so two never clip. */
const AMPLITUDE = 0.8;

/** A script, sent: the sound, and the answer key the Copy page reads. */
export function sendScript(script: Script, options: SendOptions): { samples: Float32Array; rate: number; rec: Recording } {
  const rate = options.rate ?? 8000;
  const qsbDb = options.qsbDb ?? 0;
  const band = { noiseDb: options.noiseDb ?? NOISE_OFF_DB, qrn: options.qrn ?? 0, qrmDb: options.qrmDb ?? QRM_OFF_DB };
  const overs: Over[] = [];
  const sounds: { at: number; samples: Float32Array }[] = [];
  let t = LEAD_SEC;
  script.lines.forEach((line, i) => {
    const same = script.kind === "text" && i > 0 && script.lines[i - 1]!.station === line.station;
    const station = script.stations[line.station]!;
    const { charWpm, farnsworthWpm } = options.speed ?? station.speed;
    if (i > 0) {
      const gap = same ? Math.min(options.gapSec, SAME_STATION_PAUSE_SEC) : options.gapSec;
      // A mark at the end of the line before holds its pause here, if longer.
      const end = endLead(script.lines[i - 1]!.text);
      const held = end === "break" ? BREAK_DEFAULT_SEC : end === "long" ? longGapSec(targetTiming(charWpm, farnsworthWpm)) : 0;
      t += Math.max(gap, held);
    }
    const over = overOfText(line.text, charWpm, farnsworthWpm, station.fist);
    const sound = synthesize(line.text, targetTiming(charWpm, farnsworthWpm), {
      fist: station.fist,
      toneHz: station.toneHz,
      rate,
      padSec: 0,
      amplitude: AMPLITUDE,
    });
    const at = Math.round(t * rate);
    const fade = fadeOf(qsbDb, seedOf(station.call || String(line.station)));
    if (qsbDb > 0) for (let j = 0; j < sound.samples.length; j++) sound.samples[j]! *= fade((at + j) / rate);
    sounds.push({ at, samples: sound.samples });
    overs.push({
      ...over,
      sender: line.station,
      words: over.words.map((w) => ({ chars: w.chars.map((c) => ({ ...c, t0: c.t0 + t, t1: c.t1 + t })) })),
      t0: t,
      t1: t + over.t1,
    });
    t += over.t1;
  });
  const durationSec = t + LEAD_SEC;
  const samples = new Float32Array(Math.ceil(durationSec * rate));
  if (!options.bandOnly) for (const s of sounds) samples.set(s.samples.subarray(0, samples.length - s.at), s.at);
  // One band under every station, on the pitch between them.
  const tones = script.stations.map((s) => s.toneHz);
  addBand(samples, {
    ...band,
    rate,
    toneHz: (Math.min(...tones) + Math.max(...tones)) / 2,
    peak: AMPLITUDE,
    qsbDb,
    seed: seedOf(script.stations[0]!.call || script.lines[0]!.text),
    qrmLines,
    agc: options.agc ?? "off",
    ...(options.qrmFirstSec !== undefined ? { qrmFirstSec: options.qrmFirstSec } : {}),
  });
  return {
    samples,
    rate,
    rec: {
      durationSec,
      senders: script.stations.map((s) => ({ toneHz: s.toneHz, call: s.call })),
      overs,
    },
  };
}

/** An opened recording as a script: each line as read, from the station
 *  that sent it, at that station's pitch, every station at `speed`. */
export function recordingScript(name: string, rec: Recording, speed: Speed): Script {
  return {
    kind: "text",
    title: name,
    stations: rec.senders.map((s) => ({ call: s.call ?? "", toneHz: s.toneHz, speed })),
    lines: rec.overs.map((o) => ({ station: o.sender, text: o.text })),
  };
}

/** Another QSO for QRM to send: any kind, its lines in order. */
export function qrmLines(rand: () => number): readonly QrmLine[] {
  const script = makeScript({ kind: GUIDE_IDS[Math.floor(rand() * GUIDE_IDS.length)]!, rand, qsos: 2 });
  return script.lines.map((l) => {
    const station = script.stations[l.station]!;
    return { text: l.text, speed: station.speed, call: station.call, station: l.station, fist: station.fist };
  });
}

/** What a generated QSO is called on the page: A generated POTA run of 3 QSOs. */
export function nameOf(script: Script): string {
  if (script.kind === "text") return script.title ?? "Your text";
  if (script.kind === "cq") return "A generated standard QSO";
  const qsos = script.stations.length - 1;
  return `A generated ${FORMATS[script.kind].word} run of ${qsos} QSO${qsos === 1 ? "" : "s"}`;
}

const KINDS: readonly string[] = ["cq", "cwt", "sst", "mst", "pota", "text"];

function isSpeed(v: unknown): v is Speed {
  const s = v as Speed | null;
  return !!s && typeof s.charWpm === "number" && s.charWpm > 0 && typeof s.farnsworthWpm === "number" && s.farnsworthWpm > 0;
}

/** Whether `v` is a script, as one kept in the browser comes back. */
export function isScript(v: unknown): v is Script {
  const s = v as Script | null;
  if (!s || !KINDS.includes(s.kind) || !Array.isArray(s.stations) || !Array.isArray(s.lines)) return false;
  if (s.title !== undefined && typeof s.title !== "string") return false;
  if (s.source !== undefined && typeof s.source !== "string") return false;
  if (s.picks !== undefined && !(Array.isArray(s.picks) && s.picks.every((p) => p === null || p === 0 || p === 1))) return false;
  const stations = s.stations.every((x) => typeof x?.call === "string" && typeof x.toneHz === "number" && isSpeed(x.speed) && (x.fist === undefined || isFist(x.fist)));
  return (
    stations &&
    s.stations.length > 0 &&
    s.lines.every((l) => typeof l?.text === "string" && Number.isInteger(l.station) && l.station >= 0 && l.station < s.stations.length)
  );
}

/** Where time `t` of `from` falls in `to`, the same script sent again at
 *  another speed or gap: as far into the same line, or into the gap after
 *  it. */
export function timeIn(from: Recording, to: Recording, t: number): number {
  if (t <= 0) return 0;
  if (t >= from.durationSec) return to.durationSec;
  let i = -1;
  for (let k = 0; k < from.overs.length && from.overs[k]!.t0 <= t; k++) i = k;
  const first = to.overs[0];
  if (i < 0 || !first) return Math.min(t, first?.t0 ?? to.durationSec);
  const a = from.overs[i]!;
  const b = to.overs[i]!;
  if (t <= a.t1) return b.t0 + ((t - a.t0) * (b.t1 - b.t0)) / Math.max(a.t1 - a.t0, 1e-9);
  return Math.min(b.t1 + (t - a.t1), to.overs[i + 1]?.t0 ?? to.durationSec);
}
