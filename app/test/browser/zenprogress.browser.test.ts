/* Live progress on the Zen sheet, end to end.
 *
 * A real recorder on a stream that plays a keyed message, and the real worker
 * decoding it. The DOM tier stands a fake in for the worker. This is the test
 * that the worker loads, gets the audio and answers while the take runs.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { startRecording, type Recorder } from "@/capture/mic";
import { synthesize } from "@/audio/synth";
import { targetTiming } from "@/timing";
import { ZenMode } from "@/ui/ZenMode";
import { FollowSending } from "@/ui/FollowSending";
import type { Chart } from "@/render/canvas";
import { idealTimeline } from "@/timing";
import "@/ui/base.css";

const MESSAGE = "CQ DE W7YFR";
const WPM = 25;

/** A stream that keys `MESSAGE` once, from the moment it is asked for. */
function keyedMic(): { restore: () => void; seconds: number } {
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  const { samples, rate } = synthesize(MESSAGE, targetTiming(WPM, WPM), {
    rate: ctx.sampleRate,
    padSec: 0.5,
    amplitude: 0.5,
  });
  const buffer = ctx.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const was = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = () => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(dest);
    src.start();
    return Promise.resolve(dest.stream);
  };
  return {
    seconds: samples.length / rate,
    restore: () => {
      navigator.mediaDevices.getUserMedia = was;
      void ctx.close();
    },
  };
}

/* How many times a test that reads the keyed audio back may run again.

   The audio crosses from this file's AudioContext to the recorder's through a
   MediaStream. On a starved runner that bridge fills a late frame with
   silence, and a 20 ms hole inside a dah misreads its character. The decoder
   reads the same audio the same way every time, so a real fault fails every
   run; a hole fails one. */
const CAPTURE_RETRY = 2;

let host: HTMLDivElement;
let root: Root;
let mic: ReturnType<typeof keyedMic>;
let recorder: Recorder | null = null;

beforeEach(async () => {
  // A real click first. The browser holds every audio context suspended until
  // a gesture, and a suspended recorder captures nothing.
  const go = document.createElement("button");
  go.textContent = "go";
  document.body.append(go);
  await userEvent.click(go);
  go.remove();

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  mic = keyedMic();
});

afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  await recorder?.cancel();
  recorder = null;
  mic.restore();
});

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

describe("live progress", { retry: CAPTURE_RETRY }, () => {
  it("colors and grades the message as it is keyed, and stops at its end", async () => {
    recorder = await startRecording();
    const rec = recorder;
    let finished = 0;
    act(() =>
      root.render(
        createElement(ZenMode, {
          message: MESSAGE,
          times: 1,
          elapsed: () => rec.elapsed(),
          level: 0,
          busy: false,
          live: { recorder: rec, charWpm: WPM, farnsworthWpm: WPM },
          grade: true,
          onFinish: () => finished++,
          onRestart: () => {},
          onDiscard: () => {},
        }),
      ),
    );

    // Started, or read back: anything colored.
    const keyed = () => document.querySelectorAll(".zenkeyed, .zenright, .zenwrong").length;
    const seen: number[] = [];
    // Past the end, and past the wait after it.
    const until = mic.seconds + 2.5;
    for (let t = 0; t < until; t += 0.25) {
      await wait(250);
      seen.push(keyed());
    }

    expect(seen[0], "nothing before the first character").toBe(0);
    expect(seen[seen.length - 1], `counts seen: ${seen.join(" ")}`).toBe(9);
    // On the way, not all at the end.
    expect(seen.some((n) => n > 0 && n < 9), `counts seen: ${seen.join(" ")}`).toBe(true);
    const right = document.querySelectorAll<HTMLElement>(".zenright");
    expect(right.length, "every character right").toBe(9);
    // The verdict is a dot under the character, in the theme's blue. The
    // letter itself keeps the text color.
    const dot = getComputedStyle(right[0]!, "::after");
    const blue = getComputedStyle(document.documentElement).getPropertyValue("--you").trim();
    const probe = document.createElement("span");
    probe.style.color = blue;
    document.body.append(probe);
    const blueRgb = getComputedStyle(probe).color;
    probe.remove();
    expect(parseFloat(dot.width), "a dot is drawn").toBeGreaterThan(0);
    expect(dot.backgroundColor).toBe(blueRgb);
    expect(getComputedStyle(right[0]!).color).not.toBe(blueRgb);
    // The message is sized to fill the sheet. The dots must not push it over.
    const text = document.querySelector<HTMLElement>(".zenmessage")!;
    expect(text.scrollHeight, "the dots add no scroll").toBeLessThanOrEqual(text.clientHeight + 1);
    expect(finished, "the take finished itself, once").toBe(1);
  }, 20_000);
});

describe("the grading dots", () => {
  it("fit under every line when the passes fill the sheet", async () => {
    /* Eight passes, so the type is as large as the height allows and the last
       line sits at the bottom of the box. A stand-in worker grades every
       character at once. */
    const posted: Array<{ type: string; gen?: number; target?: string[] }> = [];
    let answer: ((ev: { data: unknown }) => void) | null = null;
    class Graded {
      set onmessage(fn: (ev: { data: unknown }) => void) {
        answer = fn;
      }
      postMessage(msg: { type: string }) {
        posted.push(msg);
      }
      terminate() {}
    }
    const real = window.Worker;
    (window as unknown as { Worker: unknown }).Worker = Graded;
    try {
      recorder = await startRecording();
      const rec = recorder;
      act(() =>
        root.render(
          createElement(ZenMode, {
            message: "CQ CQ DE W7YFR K",
            times: 8,
            elapsed: () => 0,
            level: 0,
            busy: false,
            live: { recorder: rec, charWpm: WPM, farnsworthWpm: WPM },
            grade: true,
            onFinish: () => {},
            onRestart: () => {},
            onDiscard: () => {},
          }),
        ),
      );
      await wait(100);
      const start = posted.find((m) => m.type === "start")!;
      const n = start.target!.length;
      // All but the last right, the last wrong: both kinds of dot drawn.
      const graded = Array.from({ length: n }, (_, i) => i < n - 1);
      act(() => answer!({ data: { gen: start.gen, reached: n, graded, unspaced: graded.map(() => false), done: false } }));
      await wait(50);

      expect(document.querySelectorAll(".zenright").length).toBe(n - 1);
      expect(document.querySelectorAll(".zenwrong").length).toBe(1);
      const text = document.querySelector<HTMLElement>(".zenmessage")!;
      expect(text.scrollHeight, "the dots add no scroll").toBeLessThanOrEqual(
        text.clientHeight + 1,
      );
      // And the last dot is inside the box.
      const last = document.querySelector<HTMLElement>(".zenwrong")!;
      const dotBottom = last.getBoundingClientRect().bottom
        - parseFloat(getComputedStyle(last, "::after").bottom);
      expect(dotBottom).toBeLessThanOrEqual(text.getBoundingClientRect().bottom + 1);
    } finally {
      (window as unknown as { Worker: unknown }).Worker = real;
    }
  });
});

describe("following the sending in Plain mode", { retry: CAPTURE_RETRY }, () => {
  it("slides the next word in as a word's last letter begins, and stops at the end", async () => {
    recorder = await startRecording();
    const rec = recorder;
    const ideal = idealTimeline(MESSAGE, targetTiming(WPM, WPM));
    const revealed: number[] = [];
    let finished = 0;
    let marks: { reached: number; graded: readonly boolean[] } | null = null;
    const handle = {
      chart: {
        reveal: (t: number) => revealed.push(t),
        // Every word of CQ DE W7YFR fits a real chart; this one keeps nothing.
        keepInView: () => {},
        endReveal: () => {},
        setLiveMarks: (m: typeof marks) => {
          if (m) marks = m;
        },
      } as unknown as Chart,
    };
    act(() =>
      root.render(
        createElement(FollowSending, {
          recorder: rec,
          charWpm: WPM,
          farnsworthWpm: WPM,
          ideal,
          handle,
          follow: true,
          grade: true,
          onFinish: () => finished++,
        }),
      ),
    );
    // In steps: React holds updates until each act ends.
    let halfway = -1;
    for (let t = 0; t < mic.seconds + 1.5; t += 0.25) {
      await wait(250);
      if (halfway < 0 && t >= mic.seconds / 2) halfway = finished;
    }

    // CQ DE W7YFR: CQ at the start, then DE as the Q begins, then W7YFR as
    // the E begins. The last word has none after it, so its R moves nothing.
    const c = ideal.chars;
    expect(revealed).toEqual([c[0]!.t0, c[2]!.t0, c[4]!.t0]);
    // And the take finished itself at the end of the message, once.
    expect(halfway, "not halfway through").toBe(0);
    expect(finished).toBe(1);
    // And Live grading marked every character, each read back right.
    expect(marks!.reached).toBe(c.length);
    expect(marks!.graded).toEqual(c.map(() => true));
  }, 20_000);

  it("marks without following when Follow is off", async () => {
    recorder = await startRecording();
    const rec = recorder;
    const ideal = idealTimeline(MESSAGE, targetTiming(WPM, WPM));
    let moved = 0;
    let finished = 0;
    let marks: { reached: number } | null = null;
    const handle = {
      chart: {
        reveal: () => moved++,
        keepInView: () => moved++,
        endReveal: () => {},
        setLiveMarks: (m: typeof marks) => {
          if (m) marks = m;
        },
      } as unknown as Chart,
    };
    act(() =>
      root.render(
        createElement(FollowSending, {
          recorder: rec,
          charWpm: WPM,
          farnsworthWpm: WPM,
          ideal,
          handle,
          follow: false,
          grade: true,
          onFinish: () => finished++,
        }),
      ),
    );
    for (let t = 0; t < mic.seconds + 1.5; t += 0.25) await wait(250);
    expect(moved, "the chart stays where it is").toBe(0);
    expect(finished, "and the take runs until it is stopped").toBe(0);
    expect(marks!.reached).toBe(ideal.chars.length);
  }, 20_000);
});

describe("the message's size", () => {
  it("fits a long word across a phone, with room for the mark of a missed space", async () => {
    await page.viewport(390, 700);
    for (const grade of [false, true]) {
      act(() =>
        root.render(
          createElement(ZenMode, {
            key: String(grade),
            message: "THE INTERNATIONALLY",
            times: 1,
            elapsed: () => 0,
            level: 0,
            busy: false,
            grade,
            onFinish: () => {},
            onRestart: () => {},
            onDiscard: () => {},
          }),
        ),
      );
      const box = document.querySelector<HTMLElement>("[data-testid='zen-message']")!;
      expect(box.scrollWidth, `grading ${grade}`).toBeLessThanOrEqual(box.clientWidth);
    }
  });
});
