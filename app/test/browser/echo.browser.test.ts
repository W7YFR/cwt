/* The Echo page, end to end, in real audio: the page sends a word, the mock
 * Vail adapter keys the word back, and the page answers. The word comes from
 * a list of one, so the test knows it. The pure tier tests the rules; this is
 * the test that the page runs them in the right order.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installMockVail } from "@/capture/mockVail";
import { connectAdapter, disconnectAdapter } from "@/capture/adapter";
import { rememberEcho, saveSpeed, savePrefs } from "@/io/storage";
import { EchoScreen } from "@/ui/EchoScreen";
import { withSettings } from "../settings-host";
import "@/ui/base.css";

const WPM = 30;
const WORD = "TEST";
const RUN_MS = 90_000;

const vail = installMockVail();

let host: HTMLDivElement;
let root: Root;
let errors: string[];

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function until(what: string, ok: () => boolean, ms = 30_000): Promise<void> {
  for (let t = 0; t < ms; t += 100) {
    if (ok()) return;
    await wait(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
/** Where the run is: idle, sending, listening, answer or shown. */
const phase = () => $('[data-testid="echo-state"]')?.dataset.state ?? "";
const rows = () => $$('[data-testid="echo-row"]');
/** The newest word's row, as the log shows it first. */
const newest = () => rows()[0];

async function click(el: HTMLElement | null): Promise<void> {
  expect(el, "a control to click").not.toBeNull();
  await act(async () => el!.click());
}

function mount(): void {
  act(() =>
    root.render(
      withSettings(
        createElement(EchoScreen, {
          deviceId: undefined,
          onDeviceChange: () => {},
          profiles: [],
          profileId: undefined,
          onProfileChange: () => {},
          onCalibrate: () => {},
          onError: (m: string) => errors.push(m),
          onPage: () => {},
          onHome: () => {},
        }),
      ),
    ),
  );
}

/** A run of `TEST` alone, with `tries` tries for it. */
function setUp(tries: number): void {
  saveSpeed(WPM, WPM);
  savePrefs({ charWpm: WPM, farnsworthWpm: WPM, echo: { practice: "list", listId: "t", tries, length: "words", words: 10, replay: "never" } });
  rememberEcho({ bests: {}, lists: [{ id: "t", name: "Test", words: [WORD], at: 0, file: false }] });
}

/** Wait for your turn, then key `text` back and wait for the page to answer. */
async function sendBack(text: string): Promise<void> {
  await until("your turn", () => phase() === "listening");
  await wait(300);
  await act(() => vail.key(text));
  await until(`an answer to ${text}`, () => phase() === "answer" || phase() === "shown");
}

async function start(button = "echo-start"): Promise<void> {
  await until("the Start button", () => {
    const b = $<HTMLButtonElement>(`[data-testid="${button}"]`);
    return !!b && !b.disabled;
  });
  await click($(`[data-testid="${button}"]`));
}

beforeEach(async () => {
  // A real click first: the browser holds audio until a gesture.
  const go = document.createElement("button");
  go.textContent = "go";
  document.body.append(go);
  await userEvent.click(go);
  go.remove();

  localStorage.clear();
  errors = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(() => connectAdapter());
});

afterEach(async () => {
  const stop = $<HTMLButtonElement>('[data-testid="echo-stop"]');
  if (stop && !stop.disabled) await click(stop);
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  expect(errors, "errors the page reported").toEqual([]);
});

afterAll(() => {
  act(() => disconnectAdapter());
  vail.remove();
});

describe("a word sent back", () => {
  it("scores the word right on the first try", async () => {
    setUp(2);
    mount();
    await start();
    await sendBack(WORD);
    await until("the word to show", () => newest()?.dataset.outcome === "right");
    expect(newest()!.querySelector('[data-testid="echo-tries"]')?.textContent).toBe("1");
    expect(Number($('[data-testid="echo-points"] b')?.textContent)).toBeGreaterThan(0);
    expect($('[data-testid="echo-streak"] b')?.textContent).toBe("1");
  }, RUN_MS);

  it("sends the word again after a wrong try, and misses it once the tries run out", async () => {
    setUp(2);
    mount();
    await start();
    await sendBack("TEXT");
    await until("the word again", () => phase() === "sending");
    expect(newest()?.dataset.outcome, "the word is still open").toBe("open");
    await sendBack("TENT");
    await until("the word to show", () => newest()?.dataset.outcome === "missed");
    expect(newest()!.querySelector('[data-testid="echo-tries"]')?.textContent).toBe("2");
    expect($('[data-testid="echo-streak"] b')?.textContent).toBe("0");
  }, RUN_MS);
});

describe("a run cut short", () => {
  it("keeps the words done, and goes on with Continue", async () => {
    setUp(2);
    mount();
    await start();
    await sendBack(WORD);
    await until("the next word", () => phase() === "sending");
    // As a reload does: the page goes, and comes back.
    act(() => root.unmount());
    root = createRoot(host);
    mount();
    expect(rows().map((r) => r.dataset.outcome)).toEqual(["right"]);
    await start("echo-continue");
    await sendBack(WORD);
    await until("the second word to show", () => rows().filter((r) => r.dataset.outcome === "right").length === 2);
    expect($('[data-testid="echo-streak"] b')?.textContent, "the streak goes on").toBe("2");
  }, RUN_MS);

  it("keeps the run on Pause, with the word under way, and sends that word again on Continue", async () => {
    setUp(3);
    mount();
    await start();
    await sendBack(WORD);
    await until("the next word", () => phase() === "sending");
    await click($('[data-testid="echo-pause"]'));
    await until("the Continue button", () => !!$('[data-testid="echo-continue"]'));
    expect(rows().map((r) => r.dataset.outcome), "newest first").toEqual(["open", "right"]);
    expect($('[data-testid="echo-done"]'), "no results while paused").toBeNull();
    await start("echo-continue");
    await sendBack(WORD);
    await until("the second word to show", () => rows().filter((r) => r.dataset.outcome === "right").length === 2);
    expect(rows().length, "no new word for the paused one").toBe(2);
    expect($('[data-testid="echo-streak"] b')?.textContent, "the streak goes on").toBe("2");
  }, RUN_MS);

  it("keeps the first word on Pause, before any try", async () => {
    setUp(3);
    mount();
    await start();
    await until("the first word", () => phase() === "sending");
    await click($('[data-testid="echo-pause"]'));
    await until("the Continue button", () => !!$('[data-testid="echo-continue"]'));
    expect(rows().map((r) => r.dataset.outcome)).toEqual(["open"]);
    await start("echo-continue");
    await sendBack(WORD);
    await until("the word to show", () => rows().some((r) => r.dataset.outcome === "right"));
    expect(rows().at(-1)?.dataset.outcome, "the first word is the one sent back").toBe("right");
  }, RUN_MS);
});

describe("the keys and a screen reader", () => {
  it("leaves Enter to a focused Skip: the word is skipped, and the run goes on", async () => {
    setUp(2);
    mount();
    await start();
    await until("your turn", () => phase() === "listening");
    const skip = $<HTMLButtonElement>('[data-testid="echo-skip"]')!;
    skip.focus();
    await act(async () => userEvent.keyboard("{Enter}"));
    await until("the word to show", () => newest()?.dataset.outcome === "skipped");
    expect($<HTMLButtonElement>('[data-testid="echo-stop"]')!.disabled, "the run goes on").toBe(false);
    const log = $('[data-testid="echo-log"]')!;
    expect(log.getAttribute("role"), "the log is a table to a screen reader").toBe("table");
    expect(log.querySelectorAll('[role="row"]').length).toBe(rows().length + 1);
  }, RUN_MS);

  it("says the word missed in the status line, and moves focus to the results as the run ends", async () => {
    setUp(1);
    mount();
    await start();
    await sendBack("TEXT");
    await until("the word to show", () => phase() === "shown");
    expect($('[data-testid="echo"] [role="status"]')!.textContent, "the word, read out").toContain(WORD);
    await click($('[data-testid="echo-stop"]'));
    await until("the results", () => !!$('[data-testid="echo-done"]'));
    expect(document.activeElement, "focus on the results").toBe($('[data-testid="echo-done"] h2'));
  }, RUN_MS);
});

describe("the end of a run", () => {
  it("shows the results on the page, with the missed words to run again", async () => {
    setUp(1);
    mount();
    await start();
    await sendBack("TEXT");
    await until("the word to show", () => newest()?.dataset.outcome === "missed");
    await click($('[data-testid="echo-stop"]'));
    await until("the results", () => !!$('[data-testid="echo-done"]'));
    expect($('[role="dialog"]'), "no dialog opens").toBeNull();
    expect($('[data-testid="echo-done"]')!.closest("main"), "the results are on the page").not.toBeNull();
    expect($('[data-testid="echo-missed"]')?.textContent).toContain(WORD);
    await click($('[data-testid="echo-run-missed"]'));
    await until("a new run", () => phase() === "sending");
    expect($('[data-testid="echo-done"]'), "the results go when the next run starts").toBeNull();
  }, RUN_MS);
});
