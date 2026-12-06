/* A generated QSO for the Copy page: its script, and the sound and answer key
 * sent from it. */

import { describe, expect, it } from "vitest";
import { decodeRecording, type Recording } from "@/copy/decode";
import { PITCH_APART_HZ, makeScript, recordingScript, sendScript, type Kind } from "@/copy/generate";
import { charsOf } from "@/copy/lines";
import { GUIDE_IDS } from "@/qso/examples";
import { previewClip } from "@/ui/usePreview";
import type { KeyKind } from "@/timing/fist";

/** A fixed sequence, so each QSO is the same every run. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("a generated QSO", () => {
  it("runs to its end, for every kind", () => {
    for (const kind of GUIDE_IDS) {
      for (let seed = 1; seed <= 40; seed++) {
        const script = makeScript({ kind, rand: seeded(seed), qsos: 3 });
        expect(script.lines[0]!.station).toBe(0);
        expect(script.lines[0]!.text).toMatch(kind === "cq" ? /^CQ / : new RegExp(kind.toUpperCase()));
        // The station that runs, and one station per QSO.
        expect(script.stations).toHaveLength(kind === "cq" ? 2 : 4);
        const calls = script.stations.map((s) => s.call);
        expect(new Set(calls).size).toBe(calls.length);
        // Each caller apart in pitch from the station it works.
        const [runs, ...callers] = script.stations.map((s) => s.toneHz);
        for (const hz of callers) expect(Math.abs(hz - runs!)).toBeGreaterThanOrEqual(PITCH_APART_HZ);
      }
    }
  });

  it("is a run of as many QSOs as asked", () => {
    for (const qsos of [1, 5]) {
      const script = makeScript({ kind: "cwt", rand: seeded(7), qsos });
      expect(script.stations).toHaveLength(qsos + 1);
    }
  });

  it("is a standard QSO of each length", () => {
    const lines = (length: "full" | "short" | "pieces") =>
      makeScript({ kind: "cq", rand: seeded(3), length }).lines.length;
    expect(lines("pieces")).toBeGreaterThan(lines("full"));
  });

  it("sends a run at the format's speeds", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const script = makeScript({ kind: "sst", rand: seeded(seed) });
      for (const s of script.stations) {
        expect(s.speed.farnsworthWpm).toBeGreaterThanOrEqual(14);
        expect(s.speed.farnsworthWpm).toBeLessThanOrEqual(20);
      }
    }
  });
});

describe("a generated QSO, sent", () => {
  const script = makeScript({ kind: "pota" as Kind, rand: seeded(11), qsos: 2 });
  const sent = sendScript(script, { gapSec: 1 });

  it("has one line of the key per line of the script, in order, apart", () => {
    const { overs } = sent.rec;
    expect(overs.map((o) => o.text)).toEqual(script.lines.map((l) => l.text));
    expect(overs.map((o) => o.sender)).toEqual(script.lines.map((l) => l.station));
    for (let i = 1; i < overs.length; i++) expect(overs[i]!.t0 - overs[i - 1]!.t1).toBeCloseTo(1, 6);
    for (const o of overs) {
      for (const w of o.words) for (const c of w.chars) expect(c.t0 >= o.t0 && c.t1 <= o.t1 + 1e-9).toBe(true);
    }
    expect(sent.rec.senders.map((s) => s.call)).toEqual(script.stations.map((s) => s.call));
  });

  it("sounds where the key has a character, and is silent between lines", () => {
    const { samples, rate, rec } = sent;
    expect(samples.length).toBe(Math.ceil(rec.durationSec * rate));
    const peak = (t0: number, t1: number) => {
      let p = 0;
      for (let i = Math.floor(t0 * rate); i < Math.ceil(t1 * rate); i++) p = Math.max(p, Math.abs(samples[i]!));
      return p;
    };
    for (const o of rec.overs) {
      const c = o.words[0]!.chars[0]!;
      expect(peak(c.t0, c.t1)).toBeGreaterThan(0.5);
    }
    for (let i = 1; i < rec.overs.length; i++) expect(peak(rec.overs[i - 1]!.t1 + 0.01, rec.overs[i]!.t0 - 0.01)).toBe(0);
  });

  it("sends every station at one speed when given", () => {
    const slow = sendScript(script, { gapSec: 1, speed: { charWpm: 10, farnsworthWpm: 10 } });
    expect(slow.rec.durationSec).toBeGreaterThan(sent.rec.durationSec);
    const longer = sendScript(script, { gapSec: 2 });
    expect(longer.rec.durationSec - sent.rec.durationSec).toBeCloseTo(script.lines.length - 1, 6);
  });
});

describe("an opened recording, sent again at your speeds", () => {
  const speed = { charWpm: 25, farnsworthWpm: 10 };
  const chars = (rec: Recording) => rec.overs.map((o) => charsOf(o).map((c) => c.char));

  it("sends each line as read, from its station, at its pitch, a character for each one read", () => {
    const first = sendScript(makeScript({ kind: "cq", rand: seeded(5), length: "short" }), { gapSec: 1 });
    const read = decodeRecording(first.samples, first.rate)!;
    const again = sendScript(recordingScript("qso.wav", read, speed), { gapSec: 2, speed });
    expect(again.rec.overs.map((o) => o.sender)).toEqual(read.overs.map((o) => o.sender));
    expect(chars(again.rec)).toEqual(chars(read));
    expect(again.rec.senders.map((s) => s.toneHz)).toEqual(read.senders.map((s) => s.toneHz));
    expect(again.rec.durationSec).toBeGreaterThan(read.durationSec);
  }, 30_000);

  it("keys a pattern read with no name", () => {
    const read: Recording = {
      durationSec: 1,
      senders: [{ toneHz: 600, call: null }],
      overs: [{ sender: 0, text: "AB <UN> C", words: [], t0: 0, t1: 1 }],
    };
    const again = sendScript(recordingScript("qso.wav", read, speed), { gapSec: 1, speed });
    expect(chars(again.rec)).toEqual([["A", "B", "<UN>", "C"]]);
  });
});

describe("Station pitch on a generated QSO", () => {
  it("draws each station's pitch from the range", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const script = makeScript({ kind: "cwt", rand: seeded(seed), qsos: 3, pitch: { lowHz: 800, highHz: 950 } });
      for (const s of script.stations) {
        expect(s.toneHz).toBeGreaterThanOrEqual(800);
        expect(s.toneHz).toBeLessThanOrEqual(950);
      }
    }
  });

  it("sends every station at one pitch when the range is one pitch", () => {
    const script = makeScript({ kind: "cwt", rand: seeded(4), qsos: 3, pitch: { lowHz: 700, highHz: 700 } });
    expect(new Set(script.stations.map((s) => s.toneHz))).toEqual(new Set([700]));
  });
});

describe("Paddle on a generated QSO", () => {
  /** Each station's key over 30 plain CQs: null for a keyer. */
  const keysOf = (keys: readonly KeyKind[] | null) =>
    Array.from({ length: 30 }, (_, i) => makeScript({ kind: "cq", rand: seeded(i + 1), keys }).stations)
      .flat()
      .map((s) => s.fist?.key ?? null);

  it("sends every station on a keyer at Keyer", () => {
    expect(new Set(keysOf(["keyer"]))).toEqual(new Set([null]));
  });

  it("sends some stations on a bug or a straight key at Mixed", () => {
    const keys = keysOf(null);
    expect(keys.filter((k) => k !== null).length).toBeGreaterThan(0);
    expect(keys.filter((k) => k === null).length).toBeGreaterThan(keys.length / 2);
  });

  it("sends every station on the keys checked at Custom", () => {
    expect(new Set(keysOf(["straight"]))).toEqual(new Set(["straight"]));
  });
});

describe("the preview clip", () => {
  const calls = ["K7AB", "N0CD", "W1EF"];
  const speed = { charWpm: 25, farnsworthWpm: 25 };
  const sound = { pitch: { lowHz: 500, highHz: 800 }, qsbDb: 0, noiseDb: -20, qrn: 0, qrmDb: -100, agc: "off" as const };
  const quiet = (x: Float32Array) => x.filter((v) => v === 0).length / x.length;

  it("is as long in each mode, so a switch plays on from the same place", () => {
    const lengths = (["all", "pitch", "band"] as const).map((m) => previewClip(m, calls, sound, speed).samples.length);
    expect(new Set(lengths).size).toBe(1);
  });

  it("plays the stations with nothing added for Pitch, and the band alone for Band", () => {
    const all = previewClip("all", calls, sound, speed).samples;
    const pitch = previewClip("pitch", calls, sound, speed).samples;
    const band = previewClip("band", calls, sound, speed).samples;
    // The band fills the gaps of All. Pitch has silence between the calls.
    expect(quiet(all)).toBeLessThan(0.01);
    expect(quiet(pitch)).toBeGreaterThan(0.2);
    expect(quiet(band)).toBeLessThan(0.01);
    // Band is All with the stations taken out.
    let louder = 0;
    for (let i = 0; i < all.length; i += 97) if (Math.abs(all[i]!) > Math.abs(band[i]!) + 0.05) louder++;
    expect(louder).toBeGreaterThan(0);
  });
});
