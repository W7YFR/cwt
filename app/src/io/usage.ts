/* How the app is used: every visit count the app sends, in one place.
 *
 * A screen says what happened, as `usage.qsoDone(ragChew)`. This module
 * decides what that counts as, and whether it counts each time or once per
 * load. count.ts sends it. Nothing else in the app names an event or calls
 * count.ts.
 *
 * What a count may carry is in count.ts and on the privacy page
 * (app/public/privacy.html). A new event here keeps to both.
 */

import type { AdapterDevice, AdapterStatus } from "@/capture/adapter";
import type { ModelState } from "@/llm/engine";
import { isLiveSource } from "@/types";
import { count } from "./count";
import type { SharePage } from "./share";

/** A page of the app, as the code names it. The Send page is "practice". */
type AppPage = SharePage | "live";

/** What a share link carries: one page's settings, the colors or a playlist. */
export type ShareOf = SharePage | "colors" | "playlist";

/** Count `event` each time. */
const each = (event: string): void => count(event, "event");
/** Count `event` the first time in this load. */
const once = (event: string): void => count(event, "once");

/** A page as a count names it: the Send page as "send", as the page switch says. */
const pageName = (page: AppPage): string => (page === "practice" ? "send" : page);

/** How a Vail adapter keyer counts, by its program number (capture/vail.ts):
 *  1 is a straight key, 2 and 3 are bugs, the rest are paddles. */
export function keyName(program: number | undefined): string | null {
  if (program === undefined) return null;
  if (program === 1) return "key-straight";
  if (program === 2 || program === 3) return "key-bug";
  return "key-paddle";
}

/** Zen mode as last reported, so that only a change to on counts. */
let zenWas: boolean | null = null;

export const usage = {
  /** The app loaded: count errors nothing caught, an install, and opening as an installed app. */
  watch(): void {
    window.addEventListener("error", () => once("error"));
    window.addEventListener("unhandledrejection", () => once("error"));
    window.addEventListener("appinstalled", () => each("installed"));
    if (window.matchMedia?.("(display-mode: standalone)").matches) once("opened-installed");
  },

  /** A page is on show. Each page counts once per load. */
  page(page: AppPage): void {
    count(pageName(page), "page");
  },

  /** A share link opened the app. */
  linkOpened(kind: "settings" | "colors" | "playlist"): void {
    each(`${kind}-link`);
  },

  /** A share link was copied, or sent with the system's Share…. */
  shared(of: ShareOf, how: "copy" | "share"): void {
    each(`share-${of === "colors" || of === "playlist" ? of : `settings-${pageName(of)}`}-${how}`);
  },

  /** A recording started, from the microphone, the Vail adapter or a
   *  Morserino. The input, and the adapter's key, count once per load. */
  recording(input: "mic" | AdapterDevice, keyer?: number): void {
    once(`input-${input}`);
    if (input !== "vail") return;
    const key = keyName(keyer);
    if (key) once(key);
  },

  /** The browser refused the microphone. */
  micDenied(): void {
    each("mic-denied");
  },

  /** The status of the Vail adapter or the Morserino changed. */
  adapter(status: AdapterStatus, device: AdapterDevice): void {
    if (status === "connected") each(`${device}-connected`);
    else if (status === "none" || status === "refused" || status === "failed") each(`${device}-failed`);
  },

  /** A take on the Send page was graded, from `source`. A file counts once per load as the input. */
  graded(source: string): void {
    each("send-graded");
    if (!isLiveSource(source)) once("input-file");
  },

  /** A file was dropped onto the page. */
  fileDropped(): void {
    each("file-dropped");
  },

  /** A calibration was saved. */
  calibrated(): void {
    each("calibrated");
  },

  /** A QSO on the Copy page played to its end. */
  copyDone(): void {
    each("copy-done");
  },

  /** A QSO on the QSO page ended by its sign-off. */
  qsoDone(ragChew: boolean): void {
    each("qso-done");
    if (ragChew) each("rag-chew-done");
  },

  /** An Echo run ended with a word done. */
  echoRunDone(): void {
    each("echo-run-done");
  },

  /** Live decoding started. */
  liveStarted(): void {
    each("live-started");
  },

  /** The rag chew was turned on, with the terms accepted. */
  ragChewOn(): void {
    each("rag-chew-on");
  },

  /** The rag chew model's state changed. A browser that can't run it counts
   *  once per load. Each failure counts, with why. */
  model(state: ModelState): void {
    if (state.kind === "no-gpu") once("rag-chew-no-gpu");
    else if (state.kind === "failed") each(`rag-chew-failed-${state.why}`);
  },

  /** Zen mode, as the Send page has it now. Turning it on counts. A page that opens with it on does not. */
  zen(on: boolean): void {
    if (on && zenWas === false) each("zen-on");
    zenWas = on;
  },

  /** Settings opened. */
  settingsOpened(): void {
    each("settings-open");
  },
};
