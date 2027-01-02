/* How far through the message the sender has got, while the take runs.
 *
 * The recorder is read on a timer and what it captured since the last read
 * goes to a worker, which decodes and answers with a count and a verdict on
 * each finished character. See live.worker.ts and timing/live.ts.
 *
 * The count only ever rises within one take. Restart starts it again from 0.
 */

import { useEffect, useState } from "react";
import type { Recorder } from "@/capture/mic";
import type { Calibration } from "@/dsp";
import type { Progress } from "@/timing/live";
import type { LiveAudio, LiveReached, LiveStart } from "./live.worker";

/** How often the recorder is read. The worker sets its own pace; this only
 *  has to keep it fed. */
const READ_EVERY_MS = 75;

export interface LiveSource {
  readonly recorder: Recorder;
  readonly charWpm: number;
  readonly farnsworthWpm: number;
  /** The microphone path's correction, when one is chosen: the same one the
   *  take is read through afterwards. */
  readonly calibration?: Calibration | null | undefined;
}

const NONE: Progress = { reached: 0, graded: [], unspaced: [], done: false };
const NO_STARTS: readonly boolean[] = [];

/** How far the sender has got, or nothing with no source.
 *
 * `target` is the take's characters in order, as `keyedSymbols` gives them,
 * every pass included. With `starts`, from `wordStarts`, the spaces are graded
 * too. */
export function useLiveProgress(
  source: LiveSource | null,
  target: readonly string[],
  starts: readonly boolean[] = NO_STARTS,
): Progress {
  const [progress, setProgress] = useState<Progress>(NONE);
  const recorder = source?.recorder ?? null;
  const charWpm = source?.charWpm ?? 0;
  const farnsworthWpm = source?.farnsworthWpm ?? 0;
  const calibration = source?.calibration ?? null;
  // The effect depends on the correction, not on the object that holds it.
  const calKey = calibration ? calibration.releaseOffsetSec : null;
  // The effect depends on the characters, not on the array that holds them.
  const key = `${target.join("\u0000")}:${starts.map(Number).join("")}`;

  useEffect(() => {
    setProgress(NONE);
    if (!recorder || target.length === 0) return;

    let worker: Worker;
    try {
      worker = new Worker(new URL("./live.worker.ts", import.meta.url), { type: "module" });
    } catch {
      // No workers here. The sheet still shows the message, uncolored.
      return;
    }

    let gen = 0;
    let read = 0;
    let restarts = recorder.restarts();
    let shown = "";
    let best = 0;

    const begin = () => {
      gen++;
      read = 0;
      shown = "";
      best = 0;
      setProgress(NONE);
      const start: LiveStart = {
        type: "start",
        gen,
        rate: recorder.rate,
        target,
        starts,
        charWpm,
        farnsworthWpm,
        calibration,
      };
      worker.postMessage(start);
    };

    worker.onmessage = (ev: MessageEvent<LiveReached>) => {
      if (ev.data.gen !== gen) return;
      const { graded, unspaced, done } = ev.data;
      best = Math.max(best, ev.data.reached);
      const reached = best;
      // Most passes change nothing, and a render per pass would be for nothing.
      const now = `${reached}:${graded.map((ok) => (ok ? 1 : 0)).join("")}:${unspaced.map(Number).join("")}:${done}`;
      if (now === shown) return;
      shown = now;
      setProgress({ reached, graded, unspaced, done });
    };

    begin();
    const timer = setInterval(() => {
      if (recorder.restarts() !== restarts) {
        restarts = recorder.restarts();
        begin();
      }
      const samples = recorder.since(read);
      if (samples.length === 0) return;
      read += samples.length;
      const audio: LiveAudio = { type: "audio", samples };
      worker.postMessage(audio, [samples.buffer]);
    }, READ_EVERY_MS);

    return () => {
      clearInterval(timer);
      worker.terminate();
    };
    // `target` and `starts` are read through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder, charWpm, farnsworthWpm, key, calKey]);

  return recorder ? progress : NONE;
}
