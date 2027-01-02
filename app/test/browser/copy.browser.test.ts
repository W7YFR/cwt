/* The Copy page, end to end: open a recording of a QSO, play it, copy it,
 * and go again.
 *
 * The recording is a QSO made from text, two stations at two pitches, as a
 * WAV file. The file reader, the decoder worker and the browser's storage are
 * the real ones. The player is a stand-in that plays nothing and runs its
 * clock fast, so a recording plays in a fraction of its length. It reports
 * where it is as the real one does, and the page moves on that.
 */

import { withSettings } from "../settings-host";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type MutableRefObject } from "react";
import { createRoot, type Root } from "react-dom/client";
import { synthesize } from "@/audio/synth";
import { encodeWavBuffer } from "@/audio/wav";
import { RESTART_SEC } from "@/copy/lines";
import { HOLD_PAD_SEC } from "@/copy/stop";
import { forgetCopyFile, loadPrefs, recallCopy, savePrefs, type Prefs } from "@/io/storage";
import { targetTiming } from "@/timing/model";
import { CopyScreen } from "@/ui/CopyScreen";
import "@/ui/base.css";

/** How much faster than real time the stand-in player runs. */
const SPEED = 8;

/* Every station in a plain CQ is on a bug as on the air, so the key on each
   line shows what Paddle let through. */
vi.mock("@/qso/station", async (real) => ({ ...(await real<typeof import("@/qso/station")>()), STANDARD_KEYS: { bug: 1 } }));

vi.mock("@/audio/player", async (real) => {
  const actual = await real<typeof import("@/audio/player")>();
  /** How long a WAV file made by encodeWavBuffer plays, in seconds. */
  const lengthOf = (data: ArrayBuffer | AudioBuffer): number => {
    if (!(data instanceof ArrayBuffer)) return data.duration;
    const d = new DataView(data);
    return d.getUint32(40, true) / 2 / d.getUint32(24, true);
  };
  return {
    ...actual,
    createPlayer(callbacks: import("@/audio/player").PlayerCallbacks = {}): import("@/audio/player").Player {
      let frame: ReturnType<typeof setInterval> | null = null;
      const end = (reason: "done" | "stopped") => {
        if (frame === null) return;
        clearInterval(frame);
        frame = null;
        callbacks.onEnded?.(reason);
      };
      let gain = 0;
      return {
        async playBuffer(data, from = 0, to) {
          end("stopped");
          (globalThis as { plays?: [number, number | undefined][] }).plays?.push([from, to]);
          (globalThis as { played?: unknown }).played = data;
          const stop = to ?? lengthOf(data);
          let t = from;
          frame = setInterval(() => {
            t = Math.min(stop, t + (0.016 * SPEED));
            callbacks.onProgress?.(t, "you");
            if (t >= stop) end("done");
          }, 16);
        },
        playTarget() {
          throw new Error("the Copy page plays no target");
        },
        stop: () => end("stopped"),
        wake() {},
        setGainDb(db) {
          gain = db;
        },
        gainDb: () => gain,
        playing: () => (frame === null ? null : "you"),
        renderTarget: () => Promise.reject(new Error("not here")),
        destroy: () => end("stopped"),
      };
    },
  };
});

const RATE = 8000;
const WPM = 20;

/** The QSO on the recording: each over, and which station sends it. */
/** How many characters a line sends, as its grade counts them. */
const keyed = (text: string) => text.replace(/ /g, "").length;

const QSO = [
  { text: "CQ CQ DE W7YFR K", toneHz: 600 },
  { text: "W7YFR DE N1AK KN", toneHz: 640 },
  { text: "N1AK DE W7YFR UR 599 BK", toneHz: 600 },
];

/** The QSO as a WAV file: each over at its station's pitch, with a pause
 *  between overs. */
function recording(name = "qso.wav"): File {
  const timing = targetTiming(WPM, WPM);
  const parts = QSO.map(
    (o) => synthesize(o.text, timing, { toneHz: o.toneHz, rate: RATE, padSec: 0.6, amplitude: 0.5 }).samples,
  );
  const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let k = 0;
  for (const p of parts) {
    samples.set(p, k);
    k += p.length;
  }
  return new File([encodeWavBuffer(samples, RATE)], name, { type: "audio/wav" });
}

let host: HTMLDivElement;
let root: Root;
let errors: string[];
const fileTarget: MutableRefObject<((file: File) => void) | null> = { current: null };

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

/** Wait until `ok` holds, or fail saying `what`. `ms` is real time, and ends
 *  before the test's own 15 s limit: a test stopped at its limit would leave
 *  this loop running, and its act() calls would fail the tests after it. */
async function until(what: string, ok: () => boolean, ms = 12_000): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (ok()) return;
    await wait(50);
  }
  if (ok()) return;
  throw new Error(`timed out waiting for ${what}`);
}

/* The whole document, not the page alone: Settings draws on the body. */
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
const button = (id: string) => $<HTMLButtonElement>(`[data-testid="${id}"]`)!;

/** Open Settings, if it is not, at one of its tabs: "page", "copy" (Typing),
 *  "sound" or "speed". */
async function settingsTab(tab: string): Promise<void> {
  if (button("panel-toggle").getAttribute("aria-expanded") !== "true") await click(button("panel-toggle"));
  await click($(`[data-testid="settings-tab"] [data-tab="${tab}"]`));
}

/** Close Settings: what changed in its Audio tab plays from then on. */
async function closeSettings(): Promise<void> {
  // By its ×: the page behind an open drawer, ⚙ too, is out of reach.
  if (button("panel-toggle").getAttribute("aria-expanded") === "true") await click($('[data-testid="settings"] .drawerclose'));
}
/** Where the page is, as its heading's `data-state` says. */
const state = () => $('[data-testid="copy-state"]')?.dataset.state ?? "";
const lines = () => $$('[data-testid="copy-line"]');
/** Stop after's choices in Settings, in order: Nothing, Each line, Each word. */
const stopButtons = () => $$<HTMLButtonElement>('.drawerwrap [data-testid="copy-stop-after"] button');
/** Which of them is chosen. */
const stopChoice = () => stopButtons().findIndex((b) => b.getAttribute("aria-pressed") === "true");
/** Why the page is stopped: after a line or a word, or neither. */
const held = () => $('[data-testid="copy-state"]')?.dataset.held ?? "";
/** Where the recording is, as the slider under Play has it. */
const where = () => Number($<HTMLInputElement>(".copyscrub")!.value);
const boxes = () => $$<HTMLInputElement>('[data-testid="copy-type"]');

async function click(el: HTMLElement | null): Promise<void> {
  expect(el, "a control to click").not.toBeNull();
  await act(async () => el!.click());
}

/** Type `text` into a box, as typing would. */
async function fill(el: HTMLInputElement, text: string): Promise<void> {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    el.focus();
    set.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Press `key` on `el`. */
async function key(el: Element, key: string, init: KeyboardEventInit = {}): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
}

/** Press Enter in a box. With `mod`, Cmd+Enter on a Mac, Ctrl+Enter
 *  elsewhere. */
async function enter(el: HTMLElement, mod = false): Promise<void> {
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  await act(async () => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        metaKey: mod && mac,
        ctrlKey: mod && !mac,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

function mount(prefs: Prefs = {}): void {
  savePrefs({ ...prefs });
  act(() =>
    root.render(
      withSettings(
        createElement(CopyScreen, {
        onError: (m: string) => errors.push(m),
        onPage: () => {},
        onHome: () => {},
        fileTarget,
      }),
      ),
    ),
  );
}

/** Mount the page and open the recording, as a drop on the page does. */
async function open(prefs: Prefs = {}): Promise<void> {
  mount(prefs);
  await until("the page to settle", () => state() === "none");
  await act(async () => fileTarget.current!(recording()));
  await until("the recording to be read", () => state() === "ready");
}

/** Play to the end of the recording. */
async function playThrough(): Promise<void> {
  await click(button("copy-play"));
  await until("the recording to end", () => state() === "over");
}

/** Play until `n` lines show, then pause. */
async function playTo(n: number): Promise<void> {
  await click(button("copy-play"));
  await until(`line ${n}`, () => lines().length >= n);
  await click(button("copy-play"));
  expect(state()).toBe("paused");
}

/** What the player was asked to play: from, and to where it was given. */
let plays: [number, number | undefined][];

beforeEach(async () => {
  plays = [];
  (globalThis as { plays?: typeof plays }).plays = plays;
  localStorage.clear();
  await forgetCopyFile();
  errors = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  await forgetCopyFile();
  expect(errors, "errors the page reported").toEqual([]);
});

describe("opening a recording", () => {
  it("shows the guide and Open a recording until there is one", async () => {
    mount();
    await until("the page to settle", () => state() === "none");
    expect($('[data-testid="copy-guide"]')).not.toBeNull();
    // Open is in ⋯, in the toolbar, before and after there is a recording.
    await click(button("more"));
    expect($('[data-testid="copy-open"]')).not.toBeNull();
    expect(lines()).toHaveLength(0);
  });

  it("reads the file, and shows each line once the recording reaches it", async () => {
    await open();
    expect($('[data-testid="copy-guide"]')).toBeNull();
    expect(lines(), "nothing shows before it plays").toHaveLength(0);
    await playThrough();
    expect(lines()).toHaveLength(QSO.length);
    expect(lines().map((l) => l.dataset.sender)).toEqual(["0", "1", "0"]);
  });
});

describe("copying a line", () => {
  it("locks a line when the next one starts, and marks what you got right", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, QSO[0]!.text);
    await playTo(2);
    expect(boxes(), "only the second line's box").toHaveLength(1);
    expect($('[data-testid="mark-legend"]'), "what the marks mean").not.toBeNull();
    const first = lines()[0]!;
    expect(first.querySelector('[data-testid="copy-right-only"]')).not.toBeNull();
    expect(first.querySelectorAll(".cwrong")).toHaveLength(0);
    expect(first.querySelector('[data-testid="copy-line-score"]')!.textContent).toBe(`${keyed(QSO[0]!.text)}/${keyed(QSO[0]!.text)}`);
  });

  it("plays and pauses on Enter in its box, and leaves the line open", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await enter(boxes()[0]!);
    expect(state()).toBe("playing");
    await enter(boxes()[0]!);
    expect(state()).toBe("paused");
    expect(boxes()).toHaveLength(1);
    expect(lines()[0]!.querySelector('[data-testid="copy-line-score"]')).toBeNull();
  });

  it("plays and pauses on Enter in a slot, and leaves the line open", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    const slot = lines()[0]!.querySelector<HTMLInputElement>('[data-testid="copy-slot"]')!;
    await fill(slot, "C");
    await enter(slot);
    expect(state()).toBe("playing");
    await enter(slot);
    expect(state()).toBe("paused");
    expect(lines()[0]!.querySelectorAll('[data-testid="copy-slot"]')).toHaveLength(keyed(QSO[0]!.text));
  });

  it("locks a line on Cmd or Ctrl+Enter in its box", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await enter(boxes()[0]!, true);
    expect(boxes()).toHaveLength(0);
    expect(lines()[0]!.querySelector('[data-testid="copy-line-score"]')!.textContent).toBe(`4/${keyed(QSO[0]!.text)}`);
  });

  it("locks a line on Cmd or Ctrl+Enter in a slot", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    const slot = lines()[0]!.querySelector<HTMLInputElement>('[data-testid="copy-slot"]')!;
    await fill(slot, "C");
    await enter(slot, true);
    expect(lines()[0]!.querySelectorAll('[data-testid="copy-slot"]')).toHaveLength(0);
    expect(lines()[0]!.querySelector('[data-testid="copy-line-score"]')).not.toBeNull();
  });

  it("names a station Station 1 until you copy its call", async () => {
    await open();
    await playTo(1);
    const who = () => lines()[0]!.querySelector(".who")!.textContent;
    expect(who()).toBe("Station 1");
    await fill(boxes()[0]!, "CQ CQ DE W7YFR");
    expect(who()).toBe("W7YFR");
  });

  it("gives a slot for each character, with Slots", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    expect(boxes()).toHaveLength(0);
    expect(lines()[0]!.querySelectorAll('[data-testid="copy-slot"]')).toHaveLength(keyed(QSO[0]!.text));
  });

  /** Which slots of line 1 are highlighted as playing, each time that
   *  changes, until line 2 shows. */
  async function playingSlots(): Promise<number[][]> {
    const seen: number[][] = [];
    const look = () => {
      const line = lines()[0];
      if (!line) return;
      const slots = [...line.querySelectorAll(".slot")];
      seen.push(slots.flatMap((el, i) => (el.classList.contains("playing") ? [i] : [])));
    };
    const watch = new MutationObserver(look);
    watch.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    await click(button("copy-play"));
    await until("line 2", () => lines().length >= 2);
    watch.disconnect();
    return seen;
  }

  it("highlights the slot playing, with Highlight the active slot", async () => {
    await open({ copyInput: "slots", copyFollow: true });
    const seen = await playingSlots();
    expect(seen.every((s) => s.length <= 1), "one slot at a time").toBe(true);
    const order = seen.flat();
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBeGreaterThan(keyed(QSO[0]!.text) / 2);
    await click(button("copy-play"));
    expect(state()).toBe("paused");
    expect($$(".slot.playing")).toHaveLength(0);
  });

  it("highlights no slot without Highlight the active slot", async () => {
    await open({ copyInput: "slots" });
    const seen = await playingSlots();
    await click(button("copy-play"));
    expect(seen.flat()).toEqual([]);
  });
});

describe("a click on a locked line", () => {
  it("plays the word clicked in your copy, in a box", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await enter(boxes()[0]!, true);
    const chars = [...lines()[0]!.querySelectorAll('[data-testid="copy-right-only"] [data-t0]')];
    expect(chars.length).toBeGreaterThan(0);
    const before = plays.length;
    await act(async () => {
      chars.at(-1)!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    expect(plays.length).toBe(before + 1);
    const [from, to] = plays.at(-1)!;
    expect(to).toBeDefined();
    expect(to! - from).toBeLessThan(2);
  });

  it("plays the word clicked in your copy, in slots", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    const slot = lines()[0]!.querySelector<HTMLInputElement>('[data-testid="copy-slot"]')!;
    await fill(slot, "C");
    await enter(slot, true);
    const chars = [...lines()[0]!.querySelectorAll('[data-testid="copy-slots-locked"] .yourcopy [data-t0]')];
    expect(chars).toHaveLength(keyed(QSO[0]!.text));
    const before = plays.length;
    await act(async () => {
      chars.at(-1)!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    expect(plays.length).toBe(before + 1);
    const [from, to] = plays.at(-1)!;
    expect(to! - from).toBeLessThan(2);
  });
});

describe("going again", () => {
  it("starts a new attempt with Copy again, and shows the last one over each line", async () => {
    await open();
    expect(button("copy-again").disabled, "off until a line is locked").toBe(true);
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await playThrough();
    await click(button("copy-again"));
    expect($('[data-testid="copy-attempt"]')).not.toBeNull();
    await until("the first line again", () => lines().length >= 1);
    expect(lines()[0]!.querySelector('[data-testid="copy-past"]')).not.toBeNull();
  });

  it("keeps each line open with Lock off, and locks the attempt with Copy again", async () => {
    await open({ copyLock: false });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    expect(button("copy-again").disabled, "off before the end").toBe(true);
    await playThrough();
    expect(boxes()).toHaveLength(QSO.length);
    expect(button("copy-again").disabled, "on at the end").toBe(false);
    await click(button("copy-again"));
    await click(button("copy-play"));
    const saved = recallCopy() as { attempts: { lines: { locked: boolean }[] }[] };
    expect(saved.attempts).toHaveLength(2);
    expect(saved.attempts[0]!.lines.every((l) => l.locked)).toBe(true);
    expect(saved.attempts[1]!.lines.some((l) => l.locked)).toBe(false);
  });

  it("offers Copy again after a perfect copy, and starts the next attempt clean", async () => {
    await open();
    for (let n = 1; n <= QSO.length; n++) {
      await playTo(n);
      await fill(boxes().at(-1)!, QSO[n - 1]!.text);
    }
    await enter(boxes().at(-1)!, true);
    await playThrough();
    expect(button("copy-again").classList.contains("primary")).toBe(true);
    await click(button("copy-again"));
    await until("the first line again", () => boxes().length >= 1);
    await click(button("copy-play"));
    expect(boxes()[0]!.value).toBe("");
  });

  it("shows what was sent under each line with Show answers", async () => {
    await open();
    expect(button("copy-reveal").disabled, "off before there is a copy").toBe(true);
    await playTo(1);
    expect(button("copy-reveal").disabled).toBe(false);
    await click(button("copy-reveal"));
    expect(button("copy-reveal").getAttribute("aria-pressed")).toBe("true");
    expect(lines(), "every line shows").toHaveLength(QSO.length);
    expect($$('[data-testid="copy-answer"]')).toHaveLength(QSO.length);
    await click(button("copy-reveal"));
    expect($$('[data-testid="copy-answer"]')).toHaveLength(0);
  });

  it("clears every attempt with Start over, and keeps the recording", async () => {
    await open();
    expect(button("copy-restart").disabled, "off before there is a copy").toBe(true);
    await playTo(1);
    await fill(boxes()[0]!, "CQ");
    expect(button("copy-restart").disabled).toBe(false);
    await click(button("copy-restart"));
    expect(lines()).toHaveLength(0);
    expect(state()).toBe("ready");
    expect(button("copy-restart").disabled).toBe(true);
  });
});

describe("Clear", () => {
  it("is off with no recording and while one plays, and closes the recording", async () => {
    mount();
    await until("the page to settle", () => state() === "none");
    expect(button("copy-clear").disabled, "off with no recording").toBe(true);
    await act(async () => fileTarget.current!(recording()));
    await until("the recording to be read", () => state() === "ready");
    expect(button("copy-clear").disabled).toBe(false);
    await click(button("copy-play"));
    expect(button("copy-clear").disabled, "off while it plays").toBe(true);
    await click(button("copy-play"));

    await click(button("copy-clear"));
    expect(state()).toBe("none");
    expect($('[data-testid="copy-guide"]')).not.toBeNull();

    // A reload does not bring it back.
    act(() => root.unmount());
    root = createRoot(host);
    mount();
    await until("the page to settle", () => state() === "none");
    await wait(300);
    expect(state()).toBe("none");
  });
});

describe("copying in another way", () => {
  /** Pick Copy in from the settings: Box or Slots. */
  async function copyIn(label: "Box" | "Slots"): Promise<void> {
    await settingsTab("copy");
    const pick = $$<HTMLButtonElement>('[data-testid="copy-input"] button').find((b) => b.textContent === label);
    await click(pick ?? null);
  }
  const slots = () => $$('[data-testid="copy-slot"]');

  it("takes Copy in at once while nothing is copied", async () => {
    await open({});
    await copyIn("Slots");
    await playTo(1);
    expect(boxes()).toHaveLength(0);
    expect(slots().length).toBeGreaterThan(0);
  });

  it("keeps the attempt under way as it is, and copies the next attempt the new way", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    await fill(slots()[0] as HTMLInputElement, "C");
    await copyIn("Box");
    expect(boxes()).toHaveLength(0);
    expect(slots().length).toBeGreaterThan(0);
    await enter(slots()[0]!, true);
    await playThrough();
    await click(button("copy-again"));
    await until("the first line again", () => lines().length >= 1);
    await click(button("copy-play"));
    expect(boxes()).toHaveLength(1);
    // The attempt made in slots shows as text, as the box under it does.
    expect(lines()[0]!.querySelector('.pastcopy [data-testid="copy-past-slots-text"]')).not.toBeNull();
    expect(lines()[0]!.querySelector('.pastcopy .rowscore')!.textContent).toBe(`#1 · 1/${keyed(QSO[0]!.text)}`);
  });

  it("shows an attempt made in the box as slots over slots", async () => {
    await open({});
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await enter(boxes()[0]!, true);
    await copyIn("Slots");
    await playThrough();
    await click(button("copy-again"));
    await until("the first line again", () => lines().length >= 1);
    await click(button("copy-play"));
    const past = [...lines()[0]!.querySelectorAll('.pastcopy [data-testid="copy-past-slots"] .slot')];
    expect(past.map((el) => el.textContent?.trim()).join("")).toBe("CQCQ");
    expect(past.slice(0, 4).every((el) => el.classList.contains("cright"))).toBe(true);
  });

  it("brings back an attempt kept before attempts knew how they were copied, as it was copied", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    await fill(slots()[0] as HTMLInputElement, "C");
    await wait(300);
    act(() => root.unmount());
    const saved = JSON.parse(localStorage.getItem("cwt:copy")!) as { attempts: { input?: string }[] };
    for (const a of saved.attempts) delete a.input;
    localStorage.setItem("cwt:copy", JSON.stringify(saved));
    root = createRoot(host);
    mount({ copyInput: "text" });
    await until("the recording to come back", () => state() === "paused");
    expect(boxes()).toHaveLength(0);
    expect((slots()[0] as HTMLInputElement).value).toBe("C");
  });
});

describe("a reload", () => {
  it("brings back the recording and your copy", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ DE");
    // The recording is kept as the file opens, in the background.
    await wait(300);

    act(() => root.unmount());
    root = createRoot(host);
    mount();
    await until("the recording to come back", () => state() === "paused");
    expect(lines()).toHaveLength(1);
    expect(boxes()[0]!.value).toBe("CQ CQ DE");
  });
});

describe("a generated QSO", () => {
  /** The length shown in the clock, in seconds. */
  const length = () => {
    const [m, s] = $('[data-testid="copy-clock"]')!.textContent!.split("/")[1]!.trim().split(":");
    return Number(m) * 60 + Number(s);
  };

  /** Mount the page and generate a QSO, as Generate QSO does. */
  async function makeUp(prefs: Prefs = {}): Promise<void> {
    mount(prefs);
    await until("the page to settle", () => state() === "none");
    await click(button("copy-new"));
    await until("the QSO to be ready", () => state() === "ready");
  }

  it("is generated in the kind chosen, a line per over, the station that calls CQ first", async () => {
    await makeUp({ copyKind: "sst", copyRunQsos: 1, copyGap: "1", copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await playThrough();
    expect(lines().length).toBeGreaterThanOrEqual(5);
    expect(lines()[0]!.dataset.sender).toBe("0");
    expect(new Set(lines().map((l) => l.dataset.sender))).toEqual(new Set(["0", "1"]));
  });

  it("marks each line's speed with the key it was sent on", async () => {
    const keyOf = () => lines().map((l) => l.querySelector('[data-testid="copy-line-wpm"] [data-key]')?.getAttribute("data-key") ?? null);
    await makeUp({ copyKind: "sst", copyRunQsos: 1, copyGap: "1", copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40, keyStyle: "only", styleKeys: ["straight"] });
    await playTo(2);
    expect(keyOf()).toEqual(["straight", "straight"]);
  });

  describe("Paddle", () => {
    const keyOf = () => lines().map((l) => l.querySelector('[data-testid="copy-line-wpm"] [data-key]')?.getAttribute("data-key") ?? null);
    const cq: Prefs = { copyKind: "cq", copyGap: "1", copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 };

    it("sends every line on a keyer by default", async () => {
      await makeUp(cq);
      await playTo(2);
      expect(keyOf()).toEqual([null, null]);
    });

    it("lets a bug through at Mixed", async () => {
      await makeUp({ ...cq, keyStyle: "mixed" });
      await playTo(2);
      expect(keyOf()).toContain("bug");
    });
  });

  it("is sent again at a new speed, with your copy and the attempt kept", async () => {
    await makeUp({ copyKind: "cwt", copyRunQsos: 1, copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CWT");
    const before = length();
    await settingsTab("speed");
    await fill($<HTMLInputElement>("#wpm")!, "15");
    await until("the QSO to be sent again", () => length() > before);
    expect(boxes()[0]!.value).toBe("CQ CWT");
    expect(lines()).toHaveLength(1);
  });

  it("is sent again through QSB and the band, with your copy kept and its timing the same", async () => {
    await makeUp({ copyKind: "cwt", copyRunQsos: 1, copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CWT");
    const played = () => new Uint8Array((globalThis as { played?: ArrayBuffer }).played!);
    const clean = played();
    const before = length();
    await settingsTab("sound");
    for (const [id, value] of [["qsb", "12"], ["noise", "-20"], ["qrn", "2"], ["qrm", "-20"]] as const) {
      await fill($<HTMLInputElement>(`#${id}`)!, value);
    }
    expect(loadPrefs()).toMatchObject({ qsbDb: 12, noiseDb: -20, qrn: 2, qrmDb: -20 });
    // Sent again once Settings closes: what plays next is not the clean QSO.
    await closeSettings();
    await wait(400);
    expect(boxes()[0]!.value).toBe("CQ CWT");
    expect(length()).toBe(before);
    await playTo(2);
    const aired = played();
    expect(aired.length).toBe(clean.length);
    expect(aired.some((b, i) => b !== clean[i])).toBe(true);
  });

  it("is sent clean with the band switched off, and through it again when switched on, its settings kept", async () => {
    const band = { qsbDb: 12, noiseDb: -20, qrn: 2, qrmDb: -20 };
    await makeUp({ copyKind: "cwt", copyRunQsos: 1, copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40, ...band });
    /** The longest run of silent samples in what played last. */
    const silence = () => {
      const pcm = new Int16Array((globalThis as { played?: ArrayBuffer }).played!.slice(44));
      let run = 0;
      let most = 0;
      for (const v of pcm) most = Math.max(most, (run = v === 0 ? run + 1 : 0));
      return most;
    };
    await playTo(1);
    expect(silence()).toBeLessThan(100);
    await settingsTab("sound");
    const on = $<HTMLInputElement>("#band-on")!;
    expect(on.checked).toBe(true);
    await click(on);
    expect(loadPrefs()).toMatchObject({ bandOn: false, ...band });
    for (const id of ["qsb", "noise", "qrn", "qrm"]) expect($<HTMLInputElement>(`#${id}`)!.disabled, id).toBe(true);
    // Sent again once Settings closes.
    await closeSettings();
    await wait(100);
    await playTo(2);
    expect(silence()).toBeGreaterThan(1000);
    await settingsTab("sound");
    await click($<HTMLInputElement>("#band-on")!);
    expect(loadPrefs().bandOn).toBe(true);
    for (const id of ["qsb", "noise", "qrn", "qrm"]) expect($<HTMLInputElement>(`#${id}`)!.disabled, id).toBe(false);
    await closeSettings();
    await wait(100);
    await playTo(3);
    expect(silence()).toBeLessThan(100);
  });

  it("sends a station at the pitch set from ⋯, with your copy kept", async () => {
    await makeUp({ copyKind: "cwt", copyRunQsos: 1, copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CWT");
    const pitchOf = async (station: number): Promise<HTMLInputElement> => {
      await click(button("more"));
      await click($$<HTMLButtonElement>('[data-testid="copy-station-pitch"]')[station]!);
      return $<HTMLInputElement>("#station-pitch-hz")!;
    };
    const slider = await pitchOf(0);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(slider, "420");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("station-pitch-set"));
    expect($('[data-testid="station-pitch"]')).toBeNull();
    await wait(300);
    expect(boxes()[0]!.value).toBe("CQ CWT");
    expect((await pitchOf(0)).value).toBe("420");
  });

  it("shows the speed it is sent at, and follows the sliders", async () => {
    // On a keyer: a straight key would send no faster than 20 WPM.
    await makeUp({
      copyKind: "pota",
      copyRunQsos: 1,
      copySpeed: "mine",
      copyCharWpm: 30,
      copyFarnsworthWpm: 30,
      keyStyle: "only",
      styleKeys: ["keyer"],
    });
    const shown = () => $('[data-testid="copy-sent-speed"]')?.textContent;
    expect(shown()).toBe("30 wpm");
    await settingsTab("speed");
    await fill($<HTMLInputElement>("#farns")!, "20");
    expect(shown()).toBe("30/20 wpm");
  });

  it("shows the range of its stations' speeds at Format", async () => {
    await makeUp({ copyKind: "pota", copyRunQsos: 3, copySpeed: "format" });
    expect($('[data-testid="copy-sent-speed"]')!.textContent).toMatch(/^\d+(–\d+)? wpm$/);
  });

  it("chooses Mine when a slider moves", async () => {
    await makeUp({ copyKind: "pota", copyRunQsos: 1 });
    await settingsTab("speed");
    const pressed = () => $('[data-testid="copy-speed"] [aria-pressed="true"]')?.textContent;
    const was = pressed();
    await fill($<HTMLInputElement>("#farns")!, "8");
    expect(pressed()).not.toBe(was);
  });

  it("comes back after a reload, as it was sent", async () => {
    await makeUp({ copyKind: "mst", copyRunQsos: 3, copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await playTo(1);
    await fill(boxes()[0]!, "CQ MST");
    const was = length();
    await wait(300);

    act(() => root.unmount());
    root = createRoot(host);
    mount({ copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await until("the QSO to come back", () => state() === "paused");
    expect(length()).toBe(was);
    expect(boxes()[0]!.value).toBe("CQ MST");
  });
});

describe("an opened recording at my speeds", () => {
  /** The length shown in the clock, in seconds. */
  const length = () => {
    const [m, s] = $('[data-testid="copy-clock"]')!.textContent!.split("/")[1]!.trim().split(":");
    return Number(m) * 60 + Number(s);
  };
  const slow = { copyCharWpm: 10, copyFarnsworthWpm: 10 };
  const atMine = () => $<HTMLInputElement>("#copy-recording-at-mine")!;

  it("is sent again when the box is checked, with your copy kept, and as opened when it is cleared", async () => {
    await open(slow);
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    const opened = length();
    await settingsTab("speed");
    await click(atMine());
    expect(loadPrefs().copyRecordingAtMine).toBe(true);
    await until("the recording to be sent again", () => length() > opened);
    expect(boxes()[0]!.value).toBe("CQ CQ");
    expect(lines()).toHaveLength(1);
    await click(atMine());
    await until("the recording as opened", () => length() === opened);
    expect(boxes()[0]!.value).toBe("CQ CQ");
  });

  it("sends each line from its own station, at the sliders", async () => {
    await open({ ...slow, copyRecordingAtMine: true });
    await playThrough();
    expect(lines().map((l) => l.dataset.sender)).toEqual(["0", "1", "0"]);
    const shown = lines().map((l) => l.querySelector('[data-testid="copy-line-wpm"]')?.textContent ?? "");
    for (const text of shown) expect(Number(/^(\d+) wpm$/.exec(text)?.[1]), text).toBe(10);
  });

  it("follows the sliders", async () => {
    await open({ ...slow, copyRecordingAtMine: true });
    await wait(100);
    const before = length();
    await settingsTab("speed");
    await fill($<HTMLInputElement>("#wpm")!, "30");
    await until("the recording to be sent again", () => length() < before);
  });

  it("comes back after a reload, sent again, with your copy", async () => {
    await open({ ...slow, copyRecordingAtMine: true });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    const was = length();
    await wait(300);

    act(() => root.unmount());
    root = createRoot(host);
    mount({ ...slow, copyRecordingAtMine: true });
    await until("the recording to come back", () => state() === "paused");
    expect(length()).toBe(was);
    expect(boxes()[0]!.value).toBe("CQ CQ");
  });
});

describe("Wait between lines", () => {
  /** Mount the page and generate a QSO that stops after each line. */
  async function locked(prefs: Prefs = {}): Promise<void> {
    mount({ copyKind: "cwt", copyRunQsos: 1, copyStopAfter: "line", copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40, ...prefs });
    await until("the page to settle", () => state() === "none");
    await click(button("copy-new"));
    await until("the QSO to be ready", () => state() === "ready");
  }

  it("stops after a line, and goes on to the next when Cmd or Ctrl+Enter locks it", async () => {
    await locked();
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    expect(lines()).toHaveLength(1);
    await fill(boxes()[0]!, "CQ CWT");
    await enter(boxes()[0]!, true);
    expect(lines()[0]!.querySelector('[data-testid="copy-type"]'), "line 1 locked").toBeNull();
    await until("a stop after line 2", () => state() === "paused" && lines().length === 2);
    await wait(200);
    expect(state(), "it waits").toBe("paused");
  });

  it("locks the line and goes on, on Enter at the end of a box with every character copied", async () => {
    await locked();
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    // Right or not: a full line locks.
    await fill(boxes()[0]!, "E".repeat(80));
    await enter(boxes()[0]!);
    expect(lines()[0]!.querySelector('[data-testid="copy-type"]'), "line 1 locked").toBeNull();
    await until("a stop after line 2", () => state() === "paused" && lines().length === 2);
  });

  it("locks the line and goes on, on Enter with every slot filled", async () => {
    await locked({ copyInput: "slots" });
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    const slots = [...lines()[0]!.querySelectorAll<HTMLInputElement>('[data-testid="copy-slot"]')];
    for (const slot of slots) await fill(slot, "E");
    await enter(slots.at(-1)!);
    expect(lines()[0]!.querySelectorAll('[data-testid="copy-slot"]'), "line 1 locked").toHaveLength(0);
    await until("a stop after line 2", () => state() === "paused" && lines().length === 2);
  });

  it("goes on from the end of the line it locks, not from the slot you were in", async () => {
    await locked({ copyInput: "slots", copySeekSlot: true });
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    const slots = [...lines()[0]!.querySelectorAll<HTMLInputElement>('[data-testid="copy-slot"]')];
    for (const slot of slots) await fill(slot, "E");
    const before = plays.length;
    await enter(slots.at(-1)!);
    expect(plays.length).toBe(before + 1);
    const [from] = plays.at(-1)!;
    const ends = [...lines()[0]!.querySelectorAll<HTMLElement>("[data-t1]")].map((e) => Number(e.dataset.t1));
    expect(ends.length, "line 1's characters").toBeGreaterThan(0);
    expect(from, "nothing of line 1 again").toBeGreaterThanOrEqual(Math.max(...ends) - 0.001);
  });

  it("takes a Wait kept from before as Stop after each line, with 1s between lines", async () => {
    mount({ copyGap: "wait" });
    await until("the page to settle", () => state() === "none");
    await settingsTab("page");
    expect(stopChoice(), "Each line").toBe(1);
    expect($('[data-testid="copy-gap"] [aria-pressed="true"]')!.textContent).toBe("1s");
    await click(stopButtons()[0]!);
    expect(loadPrefs().copyStopAfter).toBe("nothing");
  });

  it("takes Stop after each line kept from before as Stop after, Each line", async () => {
    mount({ copyWait: true });
    await until("the page to settle", () => state() === "none");
    await settingsTab("page");
    expect(stopChoice(), "Each line").toBe(1);
    await click(stopButtons()[2]!);
    expect(loadPrefs().copyStopAfter).toBe("word");
  });

  it("stops after each line of an opened recording too, and goes on when Cmd or Ctrl+Enter locks it", async () => {
    await open({ copyStopAfter: "line" });
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    expect(lines()).toHaveLength(1);
    await fill(boxes()[0]!, "CQ");
    await enter(boxes()[0]!, true);
    await until("a stop after line 2", () => state() === "paused" && lines().length === 2);
    await wait(200);
    expect(state(), "it waits").toBe("paused");
  });

  it("goes on without locking the line on Enter", async () => {
    await locked();
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    await enter(boxes()[0]!);
    await until("line 2", () => lines().length === 2);
    await until("a stop", () => state() === "paused");
    expect(lines()).toHaveLength(2);
  });

  it("goes on without locking the line on Play", async () => {
    await locked();
    await click(button("copy-play"));
    await until("a stop after line 1", () => state() === "paused");
    await click(button("copy-play"));
    await until("line 2", () => lines().length === 2);
    await until("a stop", () => state() === "paused");
    expect(lines()).toHaveLength(2);
  });
});

describe("Stop after each word", () => {
  /** Mount the page and generate a QSO that stops after each word. */
  async function generate(prefs: Prefs = {}): Promise<void> {
    mount({
      copyKind: "cwt",
      copyRunQsos: 1,
      copyStopAfter: "word",
      copySpeed: "mine",
      copyCharWpm: 30,
      copyFarnsworthWpm: 30,
      keyStyle: "only",
      styleKeys: ["keyer"],
      ...prefs,
    });
    await until("the page to settle", () => state() === "none");
    await click(button("copy-new"));
    await until("the QSO to be ready", () => state() === "ready");
  }

  /** Play, and wait for the stop after the first word. Where it stopped. */
  async function firstWord(): Promise<number> {
    await click(button("copy-play"));
    await until("a stop after a word", () => held() === "word");
    return plays.at(-1)![1]!;
  }

  /** Whether it plays on: a new play that goes past `stop`. */
  const playsOn = (before: number, stop: number) => plays.length === before + 1 && plays.at(-1)![1]! > stop;
  /** The box of the line it stopped in: the last box. Found again for each key, as a generated line can be two words long,
   *  and its box goes when the line locks as the next line starts. */
  const box = () => boxes().at(-1)!;

  it("stops after the first word, and says it is stopped after a word", async () => {
    await generate();
    const stop = await firstWord();
    expect(state()).toBe("paused");
    expect(lines()).toHaveLength(1);
    expect(Math.abs(where() - stop)).toBeLessThanOrEqual(0.1);
    await wait(200);
    expect(held(), "it waits").toBe("word");
  });

  it("plays the next word on Play, from a little before it, and stops after it", async () => {
    await generate();
    const stop = await firstWord();
    // Where the next word starts, from the answers.
    await click(button("copy-reveal"));
    const starts = $$("[data-testid='copy-line'] [data-t0]").map((e) => Number(e.dataset.t0));
    const next = Math.min(...starts.filter((t) => t > stop));
    await click(button("copy-reveal"));
    await click(button("copy-play"));
    const [from, to] = plays.at(-1)!;
    expect(from, "nothing of the first word again").toBeGreaterThanOrEqual(stop - HOLD_PAD_SEC - 0.001);
    expect(from, "a lead-in before the next word").toBeLessThanOrEqual(next - 0.1);
    expect(to!).toBeGreaterThan(next);
    await until("a stop after the second word", () => held() === "word" && where() > stop + 0.1);
  });

  it("plays the next word on a space typed at the end of the box, on Enter and on Option or Alt+Space", async () => {
    await generate();
    let stop = await firstWord();
    await fill(box(), "CQ");
    let before = plays.length;
    await act(async () => box().setSelectionRange(0, 0));
    await key(box(), " ");
    expect(plays.length, "not from the middle of the box").toBe(before);
    await act(async () => box().setSelectionRange(2, 2));
    await key(box(), " ");
    expect(playsOn(before, stop), "a space at the end").toBe(true);
    await until("a stop after the second word", () => held() === "word" && where() > stop + 0.1);
    stop = plays.at(-1)![1]!;
    before = plays.length;
    await enter(box());
    expect(playsOn(before, stop), "Enter").toBe(true);
    await until("a stop after the third word", () => held() === "word" && where() > stop + 0.1);
    stop = plays.at(-1)![1]!;
    before = plays.length;
    await key(box(), "\u00a0", { code: "Space", altKey: true });
    expect(playsOn(before, stop), "Option or Alt+Space").toBe(true);
  });

  it("in slots, goes to the first slot of the word, lights it, and plays the next word on Space", async () => {
    await generate({ copyInput: "slots", copyFollow: true, copySeekSlot: true });
    const stop = await firstWord();
    const word = [...lines()[0]!.querySelector(".slotword")!.querySelectorAll<HTMLInputElement>("input")];
    await until("the word's first slot", () => document.activeElement === word[0]);
    expect(word[0]!.classList.contains("playing"), "lit").toBe(true);
    // Typing the word keeps the stop, with the recording following your slot.
    for (const slot of word) await fill(slot, "E");
    expect(held()).toBe("word");
    const before = plays.length;
    await key(document.activeElement!, " ");
    expect(playsOn(before, stop)).toBe(true);
  });

  it("goes back to the start of the word on ‹ Word, plays it again, and stops after it again", async () => {
    await generate();
    const stop = await firstWord();
    await click(button("copy-back-word"));
    expect(held()).toBe("");
    await click(button("copy-play"));
    const [from, to] = plays.at(-1)!;
    expect(from, "the word again").toBeLessThan(stop - HOLD_PAD_SEC - 0.05);
    expect(to).toBeCloseTo(stop, 3);
    await until("the stop again", () => held() === "word");
  });

  it("stops after each word of an opened recording too", async () => {
    await open({ copyStopAfter: "word" });
    const stop = await firstWord();
    expect(lines()).toHaveLength(1);
    const before = plays.length;
    await click(button("copy-play"));
    expect(playsOn(before, stop)).toBe(true);
  });
});

describe("the keys the pages share", () => {
  /** Option on a Mac, Alt elsewhere, with the key at `code`, on `el`. */
  async function alt(el: HTMLElement, code: string): Promise<void> {
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "x", code, altKey: true, bubbles: true, cancelable: true }));
    });
  }

  /** Where line `i` starts: its first character, once the answers show. */
  const start = (i: number) => Number(lines()[i]!.querySelector<HTMLElement>("[data-t0]")!.dataset.t0);
  /** Move the recording to `t`, paused. */
  const seekTo = (t: number) => fill($<HTMLInputElement>(".copyscrub")!, String(t));

  it("plays on from the start of the line where the recording is on Option or Alt+L, not the last line heard", async () => {
    await open();
    await playTo(3);
    await click(button("copy-reveal"));
    for (const i of [1, 0]) {
      await seekTo(start(i) + 1);
      const before = plays.length;
      await alt(document.body, "KeyL");
      expect(plays.length).toBe(before + 1);
      const [from, to] = plays.at(-1)!;
      // A little before the line, so its first character is heard whole.
      expect(from).toBeLessThanOrEqual(start(i));
      expect(from).toBeGreaterThan(i > 0 ? start(i - 1) : -1);
      expect(to, "on past the line").toBeUndefined();
      expect(state()).toBe("playing");
      await key(document.body, "Escape");
    }
  });

  it("plays on from the line before on Option or Alt+L near a line's start, and from the start on Option or Alt+R", async () => {
    await open();
    await playTo(2);
    await click(button("copy-reveal"));
    await seekTo(start(1) + 0.1);
    await alt(boxes()[0] ?? document.body, "KeyL");
    expect(plays.at(-1)![0]).toBeLessThanOrEqual(start(0));
    await key(document.body, "Escape");
    await seekTo(start(1) + 1);
    await alt(document.body, "KeyR");
    expect(plays.at(-1)![0]).toBe(0);
    expect(state()).toBe("playing");
  });

  it("stays in the slot on Option or Alt with an arrow", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    const slot = lines()[0]!.querySelectorAll<HTMLInputElement>('[data-testid="copy-slot"]')[2]!;
    await act(async () => {
      slot.focus();
      for (const shiftKey of [false, true]) {
        slot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, shiftKey, bubbles: true, cancelable: true }));
      }
      await wait(100);
    });
    expect(document.activeElement, "the same slot").toBe(slot);
  });

  /** Option+W, or Alt+W, on `el`: where it plays from. */
  async function altW(el: HTMLElement): Promise<number> {
    const before = plays.length;
    await alt(el, "KeyW");
    expect(plays.length).toBe(before + 1);
    await click(button("copy-play"));
    return plays.at(-1)![0];
  }

  it("plays on from the word of the selected slot on Option or Alt+W", async () => {
    await open({ copyInput: "slots" });
    await playTo(1);
    const firstOf = (w: number) => lines()[0]!.querySelectorAll(".slotword")[w]!.querySelector("input")!;
    await act(async () => firstOf(1).focus());
    const second = await altW(firstOf(1));
    await act(async () => firstOf(0).focus());
    const first = await altW(firstOf(0));
    expect(second, "the second word, after the first").toBeGreaterThan(first);
    expect(first).toBeGreaterThanOrEqual(0);
  });

  it("plays on from the word at the cursor in a box on Option or Alt+W", async () => {
    await open();
    await playTo(1);
    const box = boxes()[0]!;
    await fill(box, "CQ CQ");
    const second = await altW(box);
    await fill(box, "");
    const first = await altW(box);
    expect(second, "the second word, after the first").toBeGreaterThan(first);
    expect(box.value, "nothing typed").toBe("");
  });

  it("plays and pauses on Option or Alt+Space in a box, with nothing typed", async () => {
    await open();
    await playTo(1);
    const box = boxes()[0]!;
    box.focus();
    const space = () =>
      act(async () => {
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "\u00a0", code: "Space", altKey: true, bubbles: true, cancelable: true }));
      });
    const was = state();
    await space();
    await until("a change", () => state() !== was);
    await space();
    await until("back", () => state() !== "playing");
    expect(box.value, "nothing typed").toBe("");
  });



  it("pauses a line or a word that plays on Space, Enter and Play, and not the recording from where it was", async () => {
    await open({ copyInput: "slots" });
    await playTo(2);
    const was = where();
    // Line 1 is locked by now. Line 2 is open.
    const slot = lines()[1]!.querySelector<HTMLInputElement>('[data-testid="copy-slot"]')!;
    const starts = [
      () => click(lines()[0]!.querySelector('[data-testid="copy-line-play"]')),
      async () => {
        await act(async () => slot.focus());
        await key(slot, "ç", { code: "KeyC", altKey: true });
      },
    ];
    const stops = [() => key(document.body, " "), () => key(document.body, "Enter"), () => click(button("copy-play"))];
    for (const start of starts) {
      for (const stop of stops) {
        await start();
        expect(navigator.mediaSession.playbackState, "a part plays").toBe("playing");
        const before = plays.length;
        await stop();
        expect(plays.length, "nothing more plays").toBe(before);
        expect(navigator.mediaSession.playbackState).toBe("paused");
      }
    }
    expect(where()).toBe(was);
    await key(document.body, " ");
    expect(Math.abs(plays.at(-1)![0] - was)).toBeLessThanOrEqual(0.1);
  });

  it("plays on from where Esc paused it, on Space, Enter in a box and Play", async () => {
    await open();
    const resumes = [() => key(document.body, " "), () => enter(boxes()[0]!), () => click(button("copy-play"))];
    await click(button("copy-play"));
    await until("line 1", () => lines().length >= 1);
    for (const resume of resumes) {
      await wait(100);
      await key(document.body, "Escape");
      expect(state()).toBe("paused");
      const at = where();
      await resume();
      expect(state()).toBe("playing");
      expect(Math.abs(plays.at(-1)![0] - at)).toBeLessThanOrEqual(0.1);
    }
  });

  it("takes Space and Enter on the slider under Play, and leaves the slider its arrows", async () => {
    await open();
    await playTo(1);
    const scrub = $<HTMLInputElement>(".copyscrub")!;
    await act(async () => scrub.focus());
    const before = plays.length;
    await key(scrub, "ArrowRight");
    await key(scrub, "Home");
    expect(plays.length, "the arrows are the slider's").toBe(before);
    await key(scrub, " ");
    expect(state()).toBe("playing");
    await key(scrub, " ");
    expect(state()).toBe("paused");
    await key(scrub, "Enter");
    expect(state()).toBe("playing");
  });

  it("moves a word on the arrows from a button under Play, and leaves the button Space and Enter", async () => {
    await open();
    await playTo(2);
    const back5 = button("copy-back-5");
    await act(async () => back5.focus());
    const at = where();
    await key(back5, "ArrowLeft");
    expect(where()).toBeLessThan(at);
    await act(async () => back5.focus());
    const before = plays.length;
    await key(back5, " ");
    await key(back5, "Enter");
    expect(plays.length, "the button's own keys").toBe(before);
    expect(state()).toBe("paused");
  });
});

describe("Allow edits", () => {
  it("opens a locked line again, and locks it again on Cmd or Ctrl+Enter", async () => {
    await open({ copyAllowEdits: true });
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await enter(boxes()[0]!, true);
    expect(boxes()).toHaveLength(0);
    await click(lines()[0]!.querySelector<HTMLElement>('[data-testid="copy-line-edit"]'));
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]!.value, "your copy as you left it").toBe("CQ CQ");
    await fill(boxes()[0]!, "CQ CQ DE");
    await enter(boxes()[0]!, true);
    expect(boxes()).toHaveLength(0);
    expect(lines()[0]!.querySelector('[data-testid="copy-line-score"]')!.textContent).toBe(`6/${keyed(QSO[0]!.text)}`);
  });

  it("locks an edited line again when the recording plays on", async () => {
    await open({ copyAllowEdits: true });
    await playTo(2);
    expect(boxes()).toHaveLength(1);
    await click(lines()[0]!.querySelector<HTMLElement>('[data-testid="copy-line-edit"]'));
    expect(boxes()).toHaveLength(2);
    await click(button("copy-play"));
    await until("line 1 to lock again", () => !lines()[0]!.querySelector('[data-testid="copy-type"]'));
  });

  it("shows no Edit unless allowed", async () => {
    await open();
    await playTo(2);
    expect($('[data-testid="copy-line-edit"]')).toBeNull();
  });
});

describe("copying at the end", () => {
  const area = () => $<HTMLTextAreaElement>('[data-testid="copy-whole"]');
  const all = QSO.map((o) => o.text).join("\n");

  /** Type `text` into the text area, as typing would. */
  async function write(text: string): Promise<void> {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      area()!.focus();
      set.call(area()!, text);
      area()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  /** The attempts as kept. */
  const saved = () => recallCopy() as { attempts: { whole?: { typed: string }; lines: { typed: string; locked: boolean }[] }[] };

  it("shows the text area from the start, and no line while it plays", async () => {
    await open({ copyInput: "end" });
    expect(area()).not.toBeNull();
    await click(button("copy-play"));
    await wait(300);
    expect(state()).toBe("playing");
    expect(lines()).toHaveLength(0);
    expect(boxes()).toHaveLength(0);
    expect(document.activeElement, "in the text area as it plays").toBe(area());
    await until("the recording to end", () => state() === "over");
    expect(lines()).toHaveLength(0);
    expect(area()).not.toBeNull();
  });

  it("grades the text on Grade my copy, a graded line for each line sent, and keeps it with its score", async () => {
    await open({ copyInput: "end" });
    await playThrough();
    await write(all);
    await click(button("copy-whole-grade"));
    expect(area()).toBeNull();
    expect(lines()).toHaveLength(QSO.length);
    expect($$('[data-testid="copy-line-score"]').map((el) => el.textContent)).toEqual(
      QSO.map((o) => `${keyed(o.text)}/${keyed(o.text)}`),
    );
    expect($('[data-testid="copy-score"]')).not.toBeNull();
    expect($('[data-testid="copy-score"]')!.closest('[aria-live="polite"]'), "read out as it changes").not.toBeNull();
    const a = saved().attempts[0]!;
    expect(a.whole?.typed).toBe(all);
    expect(a.lines.map((l) => l.typed)).toEqual(QSO.map((o) => o.text));
    expect(a.lines.every((l) => l.locked)).toBe(true);
  });

  it("grades the text on Cmd or Ctrl+Enter, and starts a new line on Enter", async () => {
    await open({ copyInput: "end" });
    await playThrough();
    await write("CQ CQ");
    await enter(area()!);
    expect(area(), "Enter alone grades nothing").not.toBeNull();
    await enter(area()!, true);
    expect(area()).toBeNull();
    expect(lines()[0]!.querySelector('[data-testid="copy-line-score"]')!.textContent).toBe(`4/${keyed(QSO[0]!.text)}`);
  });

  it("plays and pauses on Option or Alt+Enter in the text area, which starts no new line", async () => {
    await open({ copyInput: "end" });
    await write("CQ");
    const altEnter = async () => {
      let typed = true;
      await act(async () => {
        typed = area()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true }));
      });
      expect(typed, "the key is the page's, not the text area's").toBe(false);
    };
    await altEnter();
    expect(state()).toBe("playing");
    await wait(300);
    await altEnter();
    expect(state()).toBe("paused");
    expect(area()!.value).toBe("CQ");
  });

  it("keeps the text typed as it plays, and as it plays again", async () => {
    await open({ copyInput: "end" });
    await click(button("copy-play"));
    await wait(100);
    await write("CQ CQ");
    expect(state()).toBe("playing");
    await until("the recording to end", () => state() === "over");
    expect(area()!.value).toBe("CQ CQ");
    // Playing it again keeps the text too.
    await click(button("copy-play"));
    await wait(100);
    expect(area()!.value).toBe("CQ CQ");
  });

  it("starts Copy again from the text before, with When I copy again, show at Last", async () => {
    await open({ copyInput: "end" });
    await playThrough();
    await write("CQ CQ DE W7YFR K");
    await click(button("copy-whole-grade"));
    await click(button("copy-again"));
    expect($('[data-testid="copy-attempt"]')).not.toBeNull();
    expect(lines(), "no line shows while it plays").toHaveLength(0);
    await until("the recording to end", () => state() === "over");
    expect(area()!.value).toBe("CQ CQ DE W7YFR K");
    await click(button("copy-whole-grade"));
    expect(lines()[0]!.querySelector('[data-testid="copy-past"]')).not.toBeNull();
    expect(saved().attempts).toHaveLength(2);
  });

  it("starts Copy again clean with When I copy again, show at None, and grades a text not yet graded", async () => {
    await open({ copyInput: "end", copyEarlier: "none" });
    await playThrough();
    await write("CQ CQ DE W7YFR K");
    await click(button("copy-again"));
    await until("the recording to end", () => state() === "over");
    expect(area()!.value).toBe("");
    // Kept once it stops playing.
    const first = saved().attempts[0]!;
    expect(first.lines.every((l) => l.locked)).toBe(true);
    expect(first.lines[0]!.typed).toBe("CQ CQ DE W7YFR K");
  });

  it("brings back the text after a reload", async () => {
    await open({ copyInput: "end" });
    await playThrough();
    await write("CQ CQ");
    await wait(300);
    act(() => root.unmount());
    root = createRoot(host);
    mount({ copyInput: "end" });
    await until("the recording to come back", () => state() === "over");
    expect(area()!.value).toBe("CQ CQ");
  });

  it("brings back a copy kept before At the end, line by line as it was copied", async () => {
    await open();
    await playTo(1);
    await fill(boxes()[0]!, "CQ CQ");
    await wait(300);
    act(() => root.unmount());
    const kept = JSON.parse(localStorage.getItem("cwt:copy")!) as { v: number; attempts: Record<string, unknown>[] };
    expect(kept.v).toBe(2);
    expect(kept.attempts[0]).not.toHaveProperty("whole");
    root = createRoot(host);
    mount({ copyInput: "end" });
    await until("the recording to come back", () => state() === "paused");
    expect(boxes()[0]!.value).toBe("CQ CQ");
    expect(area()).toBeNull();
  });
});

describe("Script", () => {
  const SLOW = { copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 } as const;
  const QSO = "CQ DE W1AW K\n\nW1AW DE K7ABC\n\nNAME BOB K\n\nR R";
  const textBox = () => $<HTMLTextAreaElement>('[data-testid="copy-text-box"]');
  /** The station of each row in the dialog. */
  const rows = () => $$('[data-testid="copy-text-lines"] li');

  async function write(text: string): Promise<void> {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(textBox()!, text);
      textBox()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  /** Mount the page and send `text` from Script. */
  async function own(text: string, prefs: Prefs = {}): Promise<void> {
    mount({ ...SLOW, ...prefs });
    await until("the page to settle", () => state() === "none");
    await click(button("copy-text-open"));
    await write(text);
    await click(button("copy-text-start"));
    await until("the text to be ready", () => state() === "ready");
  }

  /** Every line on the page, by its station. */
  async function senders(): Promise<number[]> {
    await playTo(1);
    await click(button("copy-reveal"));
    return lines().map((l) => Number(l.dataset.sender));
  }

  it("puts each line on the page, sent by the station the text says", async () => {
    await own(QSO);
    expect(textBox(), "the dialog closes").toBeNull();
    expect(await senders()).toEqual([0, 1, 1, 0]);
  });

  it("sends a line by the station you set", async () => {
    mount(SLOW);
    await until("the page to settle", () => state() === "none");
    await click(button("copy-text-open"));
    await write(QSO);
    await click(rows()[3]!.querySelectorAll("button")[1] as HTMLElement);
    await click(button("copy-text-start"));
    await until("the text to be ready", () => state() === "ready");
    expect(await senders()).toEqual([0, 1, 1, 1]);
  });

  it("opens the text on the page again, to edit", async () => {
    await own(QSO);
    await click(button("copy-text-open"));
    expect(textBox()!.value).toBe(QSO);
  });

  it("comes back after a reload, with the stations you set", async () => {
    mount(SLOW);
    await until("the page to settle", () => state() === "none");
    await click(button("copy-text-open"));
    await write(QSO);
    await click(rows()[3]!.querySelectorAll("button")[1] as HTMLElement);
    await click(button("copy-text-start"));
    await until("the text to be ready", () => state() === "ready");
    await wait(300);

    act(() => root.unmount());
    root = createRoot(host);
    mount(SLOW);
    await until("the text to come back", () => state() === "ready");
    await click(button("copy-text-open"));
    expect(textBox()!.value).toBe(QSO);
    expect(rows().map((r) => Number(r.dataset.station))).toEqual([0, 1, 1, 1]);
  });

  it("opens a .txt file in Script, named for the file", async () => {
    mount(SLOW);
    await until("the page to settle", () => state() === "none");
    await act(async () => fileTarget.current!(new File(["CQ DE W1AW K\n\nW1AW DE K7ABC K"], "homework.txt", { type: "text/plain" })));
    await until("the dialog", () => textBox() !== null);
    expect(textBox()!.value).toBe("CQ DE W1AW K\n\nW1AW DE K7ABC K");
    await click(button("copy-text-start"));
    await until("the text to be ready", () => state() === "ready");
    expect($(".copyname")!.textContent).toBe("homework.txt");
  });

  it("sends your text at the sliders, with Speed at Format too", async () => {
    await own(QSO, { copySpeed: "format", copyCharWpm: 33, copyFarnsworthWpm: 33 });
    await playTo(1);
    expect($('[data-testid="copy-line-wpm"]')!.textContent).toMatch(/\b33\b/);
  });
});

describe("back to your box", () => {
  const active = () => document.activeElement;

  it("goes into the first line's box once it starts, from Start", async () => {
    await open();
    await click(button("copy-play"));
    await until("the first box", () => boxes().length > 0 && active() === boxes()[0]);
    await click(button("copy-play"));
  });

  it("goes back to your box after a playback control", async () => {
    await open();
    await playTo(1);
    (active() as HTMLElement | null)?.blur();
    await click(button("copy-back-5"));
    await until("the box", () => active() === boxes()[0]);
  });

  it("goes back to your box after a playback key off the boxes", async () => {
    await open();
    await playTo(1);
    (active() as HTMLElement | null)?.blur();
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
    });
    await until("the box", () => active() === boxes()[0]);
  });

  it("takes a character typed off the boxes into your box", async () => {
    await open();
    await playTo(1);
    (active() as HTMLElement | null)?.blur();
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true, cancelable: true }));
    });
    expect(active()).toBe(boxes()[0]);
  });
});

describe("downloads", () => {
  afterEach(() => vi.restoreAllMocks());

  const SLOW = { copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40, copyKind: "sst", copyRunQsos: 1 } as const;
  const BAND = { noiseDb: -12, qsbDb: 10, qrn: 2, qrmDb: -14 } as const;

  /** Each file the page saves: its name and what is in it. */
  function saved(): { name: string; blob: Blob }[] {
    const files: { name: string; blob: Blob }[] = [];
    const blobs = new Map<string, Blob>();
    let n = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => {
      const url = `blob:test/${n++}`;
      blobs.set(url, b as Blob);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      files.push({ name: this.download, blob: blobs.get(this.href)! });
    });
    return files;
  }

  async function generate(prefs: Prefs = {}): Promise<void> {
    mount({ ...SLOW, ...prefs });
    await until("the page to settle", () => state() === "none");
    await click(button("copy-new"));
    await until("the QSO to be ready", () => state() === "ready");
  }

  /** Click an item in ⋯, opening it first: a click on an item closes it. */
  async function fromMore(id: string): Promise<void> {
    await click(button("more"));
    await click(button(id));
  }

  /** The share of samples near silence in a 16-bit WAV. */
  async function quiet(blob: Blob): Promise<number> {
    const pcm = new Int16Array((await blob.arrayBuffer()).slice(44));
    let n = 0;
    for (const v of pcm) if (Math.abs(v) < 300) n++;
    return n / pcm.length;
  }

  it("saves a generated QSO as audio and as text, with nothing added", async () => {
    const files = saved();
    await generate();
    await click(button("more"));
    expect($('[data-testid="copy-download-heard"]'), "nothing added to hear").toBeNull();
    await click(button("copy-download"));
    await fromMore("copy-download-text");
    expect(files.map((f) => f.name)).toEqual([expect.stringMatching(/\.wav$/), expect.stringMatching(/\.txt$/)]);
    const text = await files[1]!.blob.text();
    await playTo(1);
    await click(button("copy-reveal"));
    expect(text.trim().split("\n\n")).toHaveLength(lines().length);
  });

  it("saves a QSO with the band clean, and as heard", async () => {
    const files = saved();
    await generate(BAND);
    await fromMore("copy-download-clean");
    await fromMore("copy-download-heard");
    const [clean, heard] = files;
    expect(clean!.name).not.toMatch(/as-heard/);
    expect(heard!.name).toMatch(/-as-heard\.wav$/);
    expect(clean!.blob.size, "the same length").toBe(heard!.blob.size);
    expect(await quiet(clean!.blob)).toBeGreaterThan(2 * (await quiet(heard!.blob)));
  });

  it("saves a recording as it was opened", async () => {
    const files = saved();
    await open();
    await click(button("more"));
    expect($('[data-testid="copy-download-clean"]')).toBeNull();
    await click(button("copy-download"));
    expect(files[0]!.name).toBe("qso.wav");
  });
});

describe("a prosign graded", () => {
  it("shows a mark for each letter once locked, yellow for a spelling that keys the same", async () => {
    mount({ copyInput: "slots", copyLockedShows: "grade", copySpeed: "mine", copyCharWpm: 40, copyFarnsworthWpm: 40 });
    await until("the page to settle", () => state() === "none");
    await click(button("copy-text-open"));
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    const box = $<HTMLTextAreaElement>('[data-testid="copy-text-box"]')!;
    await act(async () => {
      set.call(box, "TU <KN> <KN>");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("copy-text-start"));
    await until("the text to be ready", () => state() === "ready");
    await playTo(1);
    const slots = [...lines()[0]!.querySelectorAll<HTMLInputElement>('[data-testid="copy-slot"]')];
    await fill(slots[2]!, "K");
    await fill(slots[3]!, "NG");
    await enter(slots[3]!, true);
    const dots = [...lines()[0]!.querySelectorAll('[data-testid="copy-slot-dots"]')].map((d) =>
      [...d.children].map((i) => i.className),
    );
    // K for <KN>: its N is missed, a ring, not a letter copied wrong.
    expect(dots).toEqual([
      ["cright", "cmissed"],
      ["cnear", "cnear"],
    ]);
  });
});

describe("a recording's speed", () => {
  it("shows each line's speed, measured from it", async () => {
    await open();
    await playTo(2);
    const shown = lines().map((l) => l.querySelector('[data-testid="copy-line-wpm"]')?.textContent ?? "");
    expect(shown).toHaveLength(2);
    for (const text of shown) {
      const wpm = Number(/^(\d+)(\/\d+)? wpm$/.exec(text)?.[1]);
      expect(Math.abs(wpm - WPM), text).toBeLessThanOrEqual(1);
    }
  });

  it("shows no line speeds with the setting off", async () => {
    await open({ copyShowSpeed: false });
    await playTo(1);
    expect($('[data-testid="copy-line-wpm"]')).toBeNull();
  });

  it("shows the speed it was sent at, measured, beside its name", async () => {
    await open();
    const shown = $('[data-testid="copy-sent-speed"]')!.textContent!;
    const wpm = Number(/^about (\d+) wpm$/.exec(shown)?.[1]);
    expect(Math.abs(wpm - WPM), shown).toBeLessThanOrEqual(1);
  });
});

describe("skipping by line", () => {
  /** Where the recording is, as the scrubber has it. */
  const at = () => Number($<HTMLInputElement>(".copyscrub")!.value);
  /** Where line `i` starts: its first character, once the answers show. */
  const start = (i: number) => Number(lines()[i]!.querySelector<HTMLElement>("[data-t0]")!.dataset.t0);

  it("goes back to the start of the line, then to the line before, in a recording", async () => {
    await open();
    await playTo(1);
    await click(button("copy-reveal"));
    // Well into line 2: just after a line starts, back goes to the one before.
    await fill($<HTMLInputElement>(".copyscrub")!, String(start(1) + 1));
    expect(at()).toBeGreaterThan(start(1) + RESTART_SEC);
    await click(button("copy-back-line"));
    // A little before the line, so its first character is heard whole, and
    // not back into the line before.
    expect(at()).toBeLessThanOrEqual(start(1));
    expect(at()).toBeGreaterThan(start(0));
    await click(button("copy-back-line"));
    expect(at()).toBeLessThanOrEqual(start(0));
  });

  it("goes on to the start of the next line, in a recording", async () => {
    await open();
    await playTo(1);
    await click(button("copy-reveal"));
    await click(button("copy-back-line"));
    expect(at()).toBeLessThanOrEqual(start(0));
    await click(button("copy-on-line"));
    expect(at()).toBeLessThanOrEqual(start(1));
    expect(at()).toBeGreaterThan(start(0));
  });
});

describe("settings from a link just used", () => {
  it("puts a generated QSO on the page, ready to play", async () => {
    sessionStorage.setItem("cwt:share-start", "generate");
    mount({ copyKind: "pota", copyRunQsos: 1 });
    await until("the QSO to be ready", () => state() === "ready");
    expect(sessionStorage.getItem("cwt:share-start")).toBeNull();
  });

  it("puts the link's script on the page, ready to play", async () => {
    sessionStorage.setItem("cwt:share-start", "script");
    mount({ copyText: "CQ DE K7ABC K\nK7ABC DE W1AW K" });
    await until("the script to be ready", () => state() === "ready");
    await playThrough();
    expect(lines()).toHaveLength(2);
  });
});
