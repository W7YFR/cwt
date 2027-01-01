/* The whole app, mounted in a real browser.
 *
 * The one test that exercises every layer at once: a session comes back out of
 * storage, React mounts, the canvas rasterizes, the grading runs, and the
 * report comes out. Everything below has a sharper test somewhere else — this
 * is the one that would catch them being wired together wrong.
 */

import { page } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App, BOOT_MESSAGE_DELAY_MS } from "@/ui/App";
import { LANDING_VERSION } from "@/ui/Landing";
import { clearAllData, loadPrefs, recallTake, rememberTake, watchUpgradeBlocked } from "@/io/storage";
import { encodeWavBuffer } from "@/audio/wav";
import { synthesize } from "@/audio/synth";
import { targetTiming } from "@/timing";
import { APP_VERSION } from "@/build-info";
import { caseNamed, takeFrom, SLOPPY } from "../fixture";
/* The real stylesheet. Layout is part of what this file checks — which row the
   filename lands on, whether the drop veil swallows the drop it advertises —
   and without it those assertions pass on the unstyled defaults instead. */
import "@/ui/base.css";

const TAKE = takeFrom(caseNamed(SLOPPY));

/** Leave a recording where the app looks for one.
 *
 * The same place a previous visit would have left it, which is the only way in
 * there now — so the delivery under test is the delivery that exists. */
/** Wait until the database holds the take the next mount is meant to restore. */
async function storedSourceIs(source: string) {
  for (let i = 0; i < 100; i++) {
    if ((await recallTake())?.take.source === source) return;
    await new Promise((res) => setTimeout(res, 20));
  }
  throw new Error(`the stored take never became ${source}`);
}

async function served(take = TAKE) {
  const audio = encodeWavBuffer(
    synthesize("CQ DE W7YFR", targetTiming(25, 25), { rate: 8000 }).samples,
    8000,
  );
  await rememberTake({ take, audio: new Blob([audio]) });
}

/** Hold the boot open, and let it go on demand.
 *
 * The boot's async work is one database read, so stalling the database is what
 * stops it finishing. Two wrinkles make that less direct than it sounds: the
 * open is cached behind a module-level promise, and a failed open is the only
 * thing that clears it — so this deliberately fails one open first to empty
 * that cache, and only then installs the handle that never answers.
 *
 * Released as a failure too: what is under test is the gate in front of the
 * page, not what comes through it. */
async function heldStorage(): Promise<() => void> {
  const real = globalThis.indexedDB;
  const put = (value: unknown) =>
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, value });

  put({
    open: () => {
      const r: { onerror?: (() => void) | null } = {};
      setTimeout(() => r.onerror?.(), 0);
      return r;
    },
  });
  await recallTake();

  const held: { onerror?: (() => void) | null } = {};
  put({ open: () => held });
  return () => {
    put(real);
    held.onerror?.();
  };
}

/** Answer the microphone permission query with a state we control.
 *
 * Real Chromium answers "prompt" here, and the case worth testing is the one
 * that cannot be reached by asking nicely: permission refused in the browser's
 * own settings, before this page ever opened. */
function permission(state: string) {
  const target = new EventTarget() as EventTarget & { state: string };
  target.state = state;
  const real = Object.getOwnPropertyDescriptor(navigator, "permissions");
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: async () => target },
  });
  return {
    /** The browser changing its mind while the page stays open, which is what
     *  happens when you go and fix it in site settings and come back. */
    becomes: async (next: string) => {
      target.state = next;
      await act(async () => {
        target.dispatchEvent(new Event("change"));
      });
    },
    restore: () => {
      if (real) Object.defineProperty(navigator, "permissions", real);
      else delete (navigator as { permissions?: unknown }).permissions;
    },
  };
}

/** Drive a range input the way React's synthetic onChange expects. */
function setRange(el: HTMLInputElement, value: number) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(el, String(value));
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The result of an IndexedDB request, once it succeeds. */
function settled<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let container: HTMLDivElement;
let root: Root | null = null;

/* A desktop window: these are the Send page's desktop layout. Below 560px
   the page's actions move to a bar at the foot of the screen, and the
   phone's own tests are in header-narrow. */
const DESKTOP: [number, number] = [1280, 900];

beforeEach(async () => {
  await page.viewport(...DESKTOP);
  /* Mounted through react-dom directly rather than through Testing Library:
     under the browser runner the library is pre-bundled with its own copy of
     React, and hooks called against a second copy fail with a null internals
     object. The DOM tier uses the library and is the right place for anything
     that wants its queries; this one only needs a root. */
  container = document.createElement("div");
  document.body.appendChild(container);
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  if (root) {
    const r = root;
    act(() => r.unmount());
    root = null;
  }
  container.remove();
  /* Remembering a take is fire-and-forget: it awaits IndexedDB and only then
     notes the id in the preferences. Clearing straight away leaves that write
     in flight, and it lands in the middle of the next test — which then opens
     on a recording it never loaded. */
  await new Promise((res) => setTimeout(res, 30));
  localStorage.clear();
});

/** A drag carrying files, the way a browser reports one. */
function drag(type: string) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { types: ["Files"], files: [], dropEffect: "" },
  });
  window.dispatchEvent(event);
  return event;
}

/** Drop a real, decodable recording on the window. */
async function drop(name: string) {
  const wav = encodeWavBuffer(
    synthesize("TEST", targetTiming(20, 20), { rate: 8000 }).samples,
    8000,
  );
  const file = new File([wav], name, { type: "audio/wav" });
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { types: ["Files"], files: [file], dropEffect: "" },
  });
  await act(async () => {
    window.dispatchEvent(event);
    await new Promise((res) => setTimeout(res, 300));
  });
}

/** The landing screen is on the page. */
const onLanding = () => container.querySelector("[data-testid='practice']") !== null;

async function mount() {
  root = createRoot(container);
  const r = root;
  await act(async () => {
    r.render(createElement(App));
  });
  // Let the database read and the effects that follow it settle.
  await act(async () => {
    await new Promise((res) => setTimeout(res, 40));
  });
}

describe("the app", () => {
  it("shows the landing screen when nothing was handed to it", async () => {
    await mount();
    expect(onLanding()).toBe(true);
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("says so when the browser will not let it near a microphone", async () => {
    /* The symptom is silence. Every picker that offers a choice correctly
       declines to offer one when there is nothing to pick, so the page ends up
       with no controls and nothing saying why — which reads as the app being
       broken rather than as a permission to change.

       And it clears itself: the fix happens in the browser's settings, off
       this page, and coming back to a page still claiming to be blocked would
       be the same lie in the other direction. */
    const perm = permission("denied");
    try {
      await mount();
      const banner = container.querySelector("[data-testid='mic-blocked']");
      expect(banner).not.toBeNull();
      expect(banner!.textContent).toMatch(/microphone/i);

      await perm.becomes("granted");
      expect(container.querySelector("[data-testid='mic-blocked']")).toBeNull();
    } finally {
      perm.restore();
    }
  });

  it("says nothing about permission it has not been refused", async () => {
    const perm = permission("prompt");
    try {
      await mount();
      expect(container.querySelector("[data-testid='mic-blocked']")).toBeNull();
    } finally {
      perm.restore();
    }
  });

  it("says nothing at all while a quick boot happens", async () => {
    /* The boot has to hold the page — otherwise the landing screen paints and
       is immediately replaced by a remembered review. But the work is a 404
       and one database read, and a word on screen for forty milliseconds is
       not information, it is the flicker you see on every reload.

       Held open by hand rather than raced against: `act` flushes the whole
       boot, so rendering and then looking is looking at the finished page. The
       only way to see the gate is to stop it from finishing. */
    localStorage.setItem("cwt:prefs", JSON.stringify({ currentId: "held" }));
    const release = await heldStorage();

    root = createRoot(container);
    const r = root;
    await act(async () => {
      r.render(createElement(App));
    });

    // Mid-boot: the gate is up, and it is saying nothing.
    expect(container.querySelector(".busy")).not.toBeNull();
    expect(container.textContent).not.toMatch(/loading|looking/i);
    expect(onLanding()).toBe(false);

    // Finish well inside the delay, the way a real boot does.
    await act(async () => {
      release();
      await new Promise((res) => setTimeout(res, 80));
    });
    // The gate is down.
    expect(onLanding()).toBe(true);
    expect(container.textContent).not.toMatch(/loading|looking/i);
  });

  it("does explain itself when the boot is genuinely slow", async () => {
    // The message still has a job: a long recording coming back off disk.
    // Several seconds of silence would look broken.
    localStorage.setItem("cwt:prefs", JSON.stringify({ currentId: "held" }));
    const release = await heldStorage();

    root = createRoot(container);
    const r = root;
    await act(async () => {
      r.render(createElement(App));
    });
    expect(container.textContent).not.toMatch(/looking/i);

    await act(async () => {
      await new Promise((res) => setTimeout(res, BOOT_MESSAGE_DELAY_MS + 150));
    });
    expect(container.textContent).toMatch(/looking for your last session/i);
    // And it is still a gate: the landing screen has not been let through.
    expect(onLanding()).toBe(false);
    await act(async () => {
      release();
      await new Promise((res) => setTimeout(res, 20));
    });
  });

  it("asks for the other tab to close when it holds an older version", async () => {
    /* A tab still on an older release holds the database open, and knows
       nothing about letting go. The upgrade waits for it, and so does the
       boot. The page has to say why it waits, and go on once the tab closes. */
    await settled(indexedDB.deleteDatabase("cwt"));
    const older = indexedDB.open("cwt", 2);
    older.onupgradeneeded = () => {
      older.result.createObjectStore("takes", { keyPath: "id" });
    };
    const held = await settled(older);
    localStorage.setItem("cwt:prefs", JSON.stringify({ currentId: "held" }));

    try {
      root = createRoot(container);
      const r = root;
      await act(async () => {
        r.render(createElement(App));
      });
      // Chromium says the open is blocked only once the render has settled.
      await act(async () => {
        await new Promise((res) => {
          const stop = watchUpgradeBlocked((blocked) => blocked && res(null));
          setTimeout(() => {
            stop();
            res(null);
          }, 2000);
        });
      });
      expect(container.querySelector("[data-testid='upgrade-blocked']")).not.toBeNull();
      expect(onLanding()).toBe(false);
    } finally {
      // Open, it would block every test after this one.
      await act(async () => {
        held.close();
        await new Promise((res) => setTimeout(res, 200));
      });
    }
    expect(container.querySelector("[data-testid='upgrade-blocked']")).toBeNull();
    expect(onLanding()).toBe(true);
  });

  it("lets a newer version in another tab upgrade", async () => {
    /* This tab holds the database open from the boot. A newer release in
       another tab must not wait on it, or that tab is the one stuck. */
    localStorage.setItem("cwt:prefs", JSON.stringify({ currentId: "held" }));
    await recallTake();
    const newer = indexedDB.open("cwt", 99);
    const blocked = new Promise<"blocked">((res) => {
      newer.onblocked = () => res("blocked");
    });
    const opened = settled(newer).then((db) => {
      db.close();
      return "opened" as const;
    });
    expect(await Promise.race([opened, blocked])).toBe("opened");

    // Back to the version this build opens, for the tests after this one.
    await settled(indexedDB.deleteDatabase("cwt"));
    expect(await recallTake()).toBeNull();
  });

  it("clears all data: the database, the caches and every key", async () => {
    /* This tab holds the database open from the save. The delete must not
       wait on it, or Clear all data reloads with the takes still there. */
    await served();
    await storedSourceIs(TAKE.source);
    const models = await caches.open("webllm/model");
    await models.put("https://example.com/model.bin", new Response("weights"));
    localStorage.setItem("cwt:qso", "{}");
    sessionStorage.setItem("cwt:landing", "1");

    await clearAllData();

    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("cwt");
    expect(await caches.keys()).toEqual([]);
    expect(Object.keys(localStorage).filter((k) => k.startsWith("cwt:"))).toEqual([]);
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith("cwt:"))).toEqual([]);
  });

  it("opens on the recording it was left with", async () => {
    await served();
    await mount();

    // The header, the grade and the chart — the three things that together
    // mean the whole pipeline ran. Not the grading tables: those are behind
    // Advanced grading and off unless asked for, so their absence says
    // nothing about whether the recording came back.
    expect(container.querySelector(".brandmark")).not.toBeNull();
    expect(container.querySelector("[data-testid='score-consistent']")).not.toBeNull();
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank"))
      .toBe("false");
  });

/** Anything on the page, Settings and Help included: they draw on the body,
 *  over the page. */
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);

/** Open Settings, if it is not, at one of its tabs. Only if: ⚙ is a toggle,
 *  so pressing it while open closes it. */
async function settingsTab(tab: string): Promise<void> {
  const cog = $<HTMLElement>("[data-testid='panel-toggle']")!;
  if (cog.getAttribute("aria-expanded") !== "true") await act(async () => cog.click());
  await act(async () => $<HTMLElement>(`[data-testid='settings-tab'] [data-tab='${tab}']`)!.click());
}

/** Tick a box on the Send tab of Settings. */
async function tickSetting(id: string): Promise<void> {
  await settingsTab("page");
  await act(async () => $<HTMLInputElement>(`#${id}`)!.click());
}

/** Open ⋯ in the toolbar. */
const openMore = () => act(async () => $<HTMLElement>("[data-testid='more']")!.click());

/** Open a quick setting's chip. */
const openChip = (id: string) => act(async () => $<HTMLElement>(`[data-testid='chip-${id}']`)!.click());

  it("slides Settings in over the page, and leaves the page where it was", async () => {
    /* Over the page rather than in it: opening it moves nothing, so the chart
       is where you left it when it closes. It slides in from the right. */
    await served();
    await mount();
    const chart = () => container.querySelector("canvas")!.getBoundingClientRect().top;
    const before = chart();
    expect($("[data-testid='settings']"), "not in the page while closed").toBeNull();

    await act(async () => $<HTMLElement>("[data-testid='panel-toggle']")!.click());
    const drawer = $<HTMLElement>("[data-testid='settings']")!;
    expect(drawer).not.toBeNull();
    expect(getComputedStyle(drawer).animationName).toBe("drawer-in");
    expect(chart(), "the page did not move").toBe(before);

    await act(async () => {
      $<HTMLElement>("[data-testid='settings'] .drawerclose")!.click();
      await new Promise((res) => setTimeout(res, 300));
    });
    expect($("[data-testid='settings']"), "gone once it has slid out").toBeNull();
  });

  it("shows the grading tables only when they are asked for", async () => {
    /* They are the deepest thing on the page and the slowest to read, and the
       scores band answers "how did that go" without them. Driven through the
       real control rather than through a settings object, because what is
       being checked is that the switch reaches the tables. */
    await served();
    await mount();
    const report = () => container.querySelector("[data-testid='report']");
    // On to begin with: they are the answer to "why", which is the next
    // question after a score you did not like.
    expect(report()).not.toBeNull();
    expect(report()!.textContent).toContain("Element & spacing");

    await tickSetting("advanced-grading");
    expect(report()).toBeNull();

    await tickSetting("advanced-grading");
    expect(report()).not.toBeNull();
  });

  it("takes the hints away without taking the key with them", async () => {
    /* The color key is a legend and is read every time; the two notes under it
       are instructions, and an instruction is furniture once you know it. */
    await served();
    await mount();
    /* Every note the switch covers, wherever it sits on the page. The one over
       the deviations is down in the report rather than under the chart, and
       being somewhere else is no reason for it to be the one instruction that
       stays after you have turned instructions off. */
    const notes = {
      howto: () => container.querySelector(".legend.howto"),
      deviations: () => container.querySelector("[data-testid='deviation-hint']"),
    };
    for (const [what, at] of Object.entries(notes)) {
      expect(at(), `${what} is shown`).not.toBeNull();
    }

    await tickSetting("show-hints");
    for (const [what, at] of Object.entries(notes)) {
      expect(at(), `${what} goes with them`).toBeNull();
    }
    // The swatches stay: that is what the colors on the chart mean.
    expect(container.querySelector(".legend .sw")).not.toBeNull();
  });

  it("says which keys work, in Help, since a key is otherwise found by pressing it", async () => {
    /* R above all: it is what you press to go again. Space, T, Home and End
       were on no screen before Help had a Keys tab. */
    await served();
    await mount();
    await act(async () => $<HTMLElement>("[data-testid='help-open']")!.click());
    await act(async () => $<HTMLElement>("[data-testid='help-tab'] [data-tab='keys']")!.click());
    const keys = [...document.querySelectorAll("[data-testid='help-keys'] kbd")].map((k) => k.textContent);
    for (const k of ["R", "Enter", "Esc", "Space", "T", "N", "P", "L", "Home", "End"]) {
      expect(keys, k).toContain(k);
    }
  });

  it("offers the downloads in ⋯, out of the way", async () => {
    /* Getting a file out is an occasional act, so it is in ⋯ rather than four
       buttons across the page. */
    await served();
    await mount();
    expect(container.querySelector(".downloads"), "no row of buttons").toBeNull();
    await openMore();
    const items = [...document.querySelectorAll<HTMLButtonElement>(".quickpop.menu button")].map((b) =>
      b.textContent!.trim(),
    );
    for (const name of ["Your audio", "Target audio", "Chart PNG", "JSON report"]) {
      expect(items, name).toContain(name);
    }
  });

  it("actually rasterizes the chart, rather than leaving a blank canvas", async () => {
    await served();
    await mount();
    const canvas = container.querySelector("canvas")!;
    expect(canvas.width).toBeGreaterThan(0);
    const ctx = canvas.getContext("2d")!;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) lit++;
    expect(lit).toBeGreaterThan(1000);
  });

  it("grades the handed-over recording rather than re-deriving it", async () => {
    await served();
    await mount();
    // The decoded text on screen comes from the segments in the bundle. If the
    // app had re-run its own DSP on the audio (which is a synthesized
    // placeholder here, not the real recording) it would say something else.
    expect(container.textContent).toContain(TAKE.source);
  });

  it("asks before a drill clears the runs, by opening New session with it", async () => {
    /* A drill picked in the header used to start a new session at once,
       runs and all. With runs to lose it opens New session, which says they
       go, with the drill's text in it. */
    await served();
    await mount();
    expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank")).toBe("false");
    await act(async () => $<HTMLElement>("[data-testid='drill-picker']")!.click());
    const tree = $<HTMLElement>("[role='tree']")!;
    // The first group and its first section open, and Enter picks its first drill.
    for (const key of ["ArrowRight", "ArrowDown", "ArrowRight", "ArrowDown", "Enter"]) {
      await act(async () => {
        tree.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    }
    const dialog = $<HTMLElement>("[data-testid='new-session']")!;
    expect(dialog, "New session, not a cleared page").not.toBeNull();
    expect((dialog.querySelector("#ns-text") as HTMLTextAreaElement).value).not.toBe("");
    expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank"), "the runs are still there").toBe("false");
  });

  it("gets you home from the name in the header", async () => {
    // The wordmark is the whole of the way back: without it the review is a
    // dead end, and a second control for the same job is one too many.
    await served();
    await mount();
    expect(container.textContent).not.toMatch(/start over/i);
    const brand = container.querySelector<HTMLButtonElement>(".brandmark")!;
    expect(brand.tagName).toBe("BUTTON"); // reachable from a keyboard, not just a mouse
    // The header draws the name rather than spelling it, and at 26 pixels tall
    // some of the drawings are not readable as letters at all — so the button
    // has to carry the name itself or it is an unlabeled control.
    expect(brand.getAttribute("aria-label")).toBe("CWT");
    expect(brand.querySelector(".art")).not.toBeNull();
    await act(async () => {
      brand.click();
    });
    expect(onLanding()).toBe(true);
  });

  it.each(["copy", "qso"])("gets you home from the name on the %s page", async (page) => {
    await served();
    await mount();
    await act(async () => {
      container.querySelector<HTMLButtonElement>(`[data-testid='page'] [data-page='${page}']`)!.click();
    });
    const brand = container.querySelector<HTMLButtonElement>(".brandmark")!;
    expect(brand.tagName).toBe("BUTTON");
    expect(brand.disabled).toBe(false);
    await act(async () => {
      brand.click();
    });
    expect(onLanding()).toBe(true);
  });

  /* Two tests rather than one with an unmount in the middle of it.
   *
   * They are two halves of one claim — a name earns header room and the word
   * "microphone" does not — so they were written as one, which meant tearing
   * the app down and seeding the database again inside a single test body.
   * Remembering a take is fire-and-forget, and the write the first app left in
   * flight would land on top of the second seed and hand the second mount the
   * recording the first one was showing. Between tests that hazard is already
   * handled, by the `afterEach` above and the comment in it; in the middle of
   * one, nothing was covering it. */
  it("does not waste header room saying the recording came from a microphone", async () => {
    // "microphone" is the same word every time and is already implied by the
    // fact that you just recorded.
    await served({ ...TAKE, source: "microphone" });
    await mount();
    expect(container.querySelector("header")!.textContent).not.toMatch(/microphone/i);
    // Still a review, and still able to name the take for a download.
    expect(container.querySelector("[data-testid='score-consistent']")).not.toBeNull();
  });

  it("keeps a filename in the header, which is what the room is for", async () => {
    await served();
    // Seeded, and then checked rather than assumed: if a write from the
    // previous test ever did leak past the teardown, this says so in one line
    // instead of failing later as a header with the wrong name in it.
    await storedSourceIs(TAKE.source);
    await mount();
    expect(container.querySelector("header")!.textContent).toContain(TAKE.source);
  });

  it("takes a dropped recording on the review page, not just the landing one", async () => {
    // Having looked at one take, dragging the next one on is the obvious move
    // — and it should not mean clicking back to the landing screen first.
    await served();
    await mount();
    expect(container.querySelector("canvas")).not.toBeNull();

    await act(async () => {
      drag("dragenter");
    });
    // The whole page invites it, rather than a rectangle to aim at.
    const veil = document.querySelector<HTMLElement>(".dropveil");
    expect(veil).not.toBeNull();
    // And the invitation must not swallow the drop it is advertising.
    expect(getComputedStyle(veil!).pointerEvents).toBe("none");

    expect(drag("dragover").defaultPrevented).toBe(true);

    await act(async () => {
      drag("dragleave");
    });
    expect(document.querySelector(".dropveil")).toBeNull();
  });

  it("ignores a file dropped onto a session that already has attempts", async () => {
    /* A recording carries its own speed, and only the attempt that starts a
       session gets to set one — so a file can begin a session but never join
       one. The drag itself is left alone: the page still invites the drop,
       because turning the invitation off would be a second rule to notice for
       a gesture that costs nothing to repeat after clearing. */
    await served();
    await mount();
    const before = container.textContent ?? "";
    expect(before).toContain(TAKE.source);

    /* And the invitation says so while the file is still in the air. Promising
       to open it and then quietly doing nothing is the worse half of both
       options — it looks broken rather than closed. */
    await act(async () => {
      drag("dragenter");
    });
    const veil = document.querySelector<HTMLElement>(".dropveil")!;
    expect(veil.dataset.accepts).toBe("false");
    expect(veil.textContent).toMatch(/speed|clear|new session/i);
    await act(async () => {
      drag("dragleave");
    });

    await drop("dropped.wav");
    expect(container.textContent).toContain(TAKE.source);
    expect(container.textContent).not.toContain("dropped.wav");
    // Ignored, not failed: no error banner for a gesture that simply does not
    // apply here.
    expect(container.querySelector(".banner.error")).toBeNull();

    // And accepted once there is no session for it to contradict — the
    // invitation goes back to inviting.
    await act(async () =>
      container.querySelector<HTMLButtonElement>("[data-testid='clear-take']")!.click(),
    );
    await act(async () => {
      drag("dragenter");
    });
    expect(document.querySelector<HTMLElement>(".dropveil")!.dataset.accepts).toBe("true");
    await act(async () => {
      drag("dragleave");
    });

    await drop("dropped.wav");
    expect(container.textContent).toContain("dropped.wav");
  });

  it("puts a long filename on a row of its own", async () => {
    /* Beside the brand, a name pushed the record controls along by however
       long it happened to be. Nothing above it can move now, whatever it is
       called. */
    const long = "cq-de-w7-long-filename-what-do-you-do-oh-dear-oh-dear.wav";
    await served({ ...TAKE, source: long });
    await mount();

    const src = container.querySelector<HTMLElement>(".src")!;
    expect(src.textContent).toBe(long);

    const brand = container.querySelector<HTMLElement>(".brand")!.getBoundingClientRect();
    const bar = container.querySelector<HTMLElement>(".recordbar")!.getBoundingClientRect();
    // Below everything, not beside anything.
    expect(src.getBoundingClientRect().top).toBeGreaterThanOrEqual(brand.bottom - 1);
    expect(src.getBoundingClientRect().top).toBeGreaterThanOrEqual(bar.bottom - 1);

    /* Below the brand in the document too, not merely pushed under it. After
       the record controls rather than last in the header: the corner button is
       out of flow and sits after everything, which says nothing about where
       the name is laid out. */
    const bars = container.querySelector<HTMLElement>(".recordbar")!;
    expect(bars.compareDocumentPosition(src) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // And the record controls sit where they would with no name at all.
    const withName = bar.left;

    act(() => root!.unmount());
    root = null;
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);

    await served({ ...TAKE, source: "a.wav" });
    await mount();
    const short = container.querySelector<HTMLElement>(".recordbar")!.getBoundingClientRect();
    expect(short.left).toBeCloseTo(withName, 1);
  });

  it("keeps the grades and the run's actions in the head", async () => {
    /* The band holds two grades and five measurements. Left to reflow, which
       line a figure landed on was a fact about the window rather than about
       the figure — and on a narrow one the single button among them ended up
       alone on a line of nothing else.

       Measured at a width that cannot hold the lot, because that is the only
       width where the claim means anything. */
    await served();
    await mount();
    container.style.width = "620px";
    await act(async () => {
      await new Promise((res) => setTimeout(res, 50));
    });

    const head = container.querySelector<HTMLElement>(".scorehead")!;
    const detail = container.querySelector<HTMLElement>(".scoredetail")!;
    const drop = container.querySelector<HTMLElement>("[data-testid='drop-run']");
    const consistent = head.querySelector<HTMLElement>("[data-testid='score-consistent']")!;

    /* Two rows with boxes of their own, which is the whole mechanism: wrappers
       that lay their children out into the band around them would put every
       assertion below against a zero-sized rectangle and pass on nothing. */
    for (const [what, row] of [["head", head], ["rest", detail]] as const) {
      expect(getComputedStyle(row).display, `the ${what} is a row`).toBe("flex");
      expect(row.getBoundingClientRect().height, `the ${what} is a row`).toBeGreaterThan(0);
    }
    expect(detail.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      head.getBoundingClientRect().bottom - 1,
    );
    // And the window really is too narrow to have held the lot on one line.
    expect(head.scrollWidth + detail.scrollWidth).toBeGreaterThan(
      container.getBoundingClientRect().width,
    );

    /* The run's actions stay one group in the head: drop one run, then clear
       all, at the end. Too narrow for one line, the group wraps as a whole. */
    const line = consistent.getBoundingClientRect();
    if (drop) {
      const box = drop.getBoundingClientRect();
      const all = container.querySelector<HTMLElement>("[data-testid='clear-runs']")!.getBoundingClientRect();
      expect(head.contains(drop)).toBe(true);
      expect(all.top).toBeCloseTo(box.top, 0);
      expect(box.right).toBeLessThan(all.left);
      expect(all.right).toBeCloseTo(head.getBoundingClientRect().right, 0);
    }
    // And nothing from underneath crept up onto it.
    for (const el of detail.querySelectorAll<HTMLElement>(".score")) {
      expect(el.getBoundingClientRect().top).toBeGreaterThanOrEqual(line.bottom - 1);
    }
  });

  it("puts the scores on a row of their own, left-aligned", async () => {
    /* They used to be pushed to the right of the top row, which worked when
       that row held a brand and a record button. It now also holds a device
       picker, a calibration picker and a cog, and the numbers landed wherever
       those left room — a different place on every screen, which is the one
       thing a row of figures read at a glance must not do. */
    await served();
    await mount();

    const band = container.querySelector<HTMLElement>(".scoresrow")!;
    const scores = container.querySelector<HTMLElement>(".scores")!;
    const bar = container.querySelector<HTMLElement>(".recordbar")!;

    // Below the controls, not beside them.
    expect(band.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      bar.getBoundingClientRect().bottom - 1,
    );
    // And starting at the same left edge as everything else above it.
    const brand = container.querySelector<HTMLElement>(".brand")!.getBoundingClientRect();
    expect(scores.getBoundingClientRect().left).toBeCloseTo(brand.left, 0);

    /* Centered in its own band. In the header they were not: the line above
       set the padding and the figures took whatever was left, which put them
       a few pixels high. */
    const outer = band.getBoundingClientRect();
    const inner = scores.getBoundingClientRect();
    // Against the interior: the band's borders are part of its border box and
    // would count as space that is not space.
    const style = getComputedStyle(band);
    const top = parseFloat(style.borderTopWidth) || 0;
    const bottom = parseFloat(style.borderBottomWidth) || 0;
    expect(inner.top - outer.top - top).toBeCloseTo(outer.bottom - bottom - inner.bottom, 0);
  });

  it("reaches the header's first line in order, then its actions", async () => {
    /* Document order is the order Tab walks: no control on the page carries
       a positive tabindex. The way home first, then the page switch and the
       corner, ⚙ last of them, then the page's actions on the line below. */
    await served();
    await mount();
    const reachable = (root: ParentNode) =>
      [...root.querySelectorAll<HTMLElement>("button, select, input, a[href], [tabindex]")]
        .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);

    const header = reachable(container.querySelector<HTMLElement>("header")!);
    const cog = $<HTMLElement>("[data-testid='panel-toggle']")!;
    const record = $<HTMLElement>("[data-testid='record-another']")!;
    expect(header.indexOf(cog), "⚙ comes before the actions").toBeLessThan(header.indexOf(record));
    expect(header[header.indexOf(cog) + 1], "and the actions follow it").toBe(record);
    expect(reachable(container)[0]).toBe(container.querySelector(".brandmark"));
  });

  it("ends the corner button on the page's own right margin", async () => {
    /* It is out of flow, so nothing lays it out against the things it sits
       among — and a few pixels inside or outside the margin every other row
       keeps reads as a mistake rather than as a difference. Checked against
       the drop button in the band below it, which is the nearest thing to it
       on screen and is laid out by the ordinary rules. */
    await served();
    await mount();
    const corner = container
      .querySelector<HTMLElement>("[data-testid='panel-toggle']")!
      .getBoundingClientRect();
    /* Against the scores' own content box rather than the band around it: the
       band's edge is the window, and what the corner has to line up with is
       where the content inside it ends. */
    const content = container
      .querySelector<HTMLElement>(".scoresrow .scores")!
      .getBoundingClientRect();
    expect(corner.right).toBeCloseTo(content.right, 0);
  });

  it("keeps ? beside ⚙, and the header still while Settings is open", async () => {
    /* Help and Settings sit together at the end of the header's first line,
       and opening Settings lays it over the page: nothing in the header
       moves. */
    await served();
    await mount();
    const help = $<HTMLElement>("[data-testid='help-open']")!;
    const cog = $<HTMLElement>("[data-testid='panel-toggle']")!;
    const a = help.getBoundingClientRect();
    const c = cog.getBoundingClientRect();
    expect(c.left - a.right, "just left of ⚙").toBeCloseTo(8, 0);
    expect(a.top + a.height / 2, "on its center line").toBeCloseTo(c.top + c.height / 2, 0);

    const record = () => $<HTMLElement>("[data-testid='record-another']")!.getBoundingClientRect();
    const before = record();
    await act(async () => cog.click());
    expect(record().top, "the actions stay where they were").toBeCloseTo(before.top, 0);
    expect(record().left).toBeCloseTo(before.left, 0);
  });

  it("opens Settings over the page wherever it is scrolled, and leaves it there", async () => {
    /* A drawer over the page needs no scrolling to be seen: the page stays
       where you were reading it, open or closed. A short window, so the review
       has room to scroll. */
    const [w, h] = [window.innerWidth, window.innerHeight];
    await page.viewport(1400, 420);
    const scroller = document.scrollingElement ?? document.documentElement;
    try {
      await served();
      await mount();
      scroller.scrollTop = scroller.scrollHeight;
      await act(async () => {
        await new Promise((res) => setTimeout(res, 50));
      });
      const down = scroller.scrollTop;
      expect(down, "the review scrolls").toBeGreaterThan(100);

      await act(async () => $<HTMLElement>("[data-testid='panel-toggle']")!.click());
      const drawer = $<HTMLElement>("[data-testid='settings']")!.getBoundingClientRect();
      expect(drawer.top, "from the top of the window").toBe(0);
      expect(scroller.scrollTop, "the page stays put").toBe(down);
    } finally {
      await act(async () => {
        await page.viewport(w, h);
      });
    }
  });

  it("keeps the way out of the help in sight however long the help is", async () => {
    /* The first version let the whole sheet scroll, which put Close below the
       fold — reachable only by reading to the end of something you opened
       because you did not know what you were looking for.

       Asked structurally rather than by measuring the copy: whether this page
       happens to overflow today is a fact about how much is written on it, and
       a layout test that fails when somebody shortens a paragraph is a test
       about the paragraph. */
    await mount();
    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-testid='sound-path-open']")!.click();
    });

    // In the app's modal, on the body.
    const sheet = document.querySelector<HTMLElement>("[data-testid='sound-path']")!;
    const prose = sheet.querySelector<HTMLElement>(".prose")!;
    const close = document.querySelector<HTMLElement>("[data-testid='sound-path-close']")!;
    const title = sheet.querySelector<HTMLElement>("h2")!;

    // The reading scrolls, and it is the only thing that does.
    expect(getComputedStyle(prose).overflowY, "the reading scrolls").toBe("auto");
    expect(getComputedStyle(sheet).overflowY, "the sheet does not").not.toBe("auto");

    // The title and the way out are outside it, so neither can scroll away.
    for (const [what, el] of [["title", title], ["way out", close]] as const) {
      expect(prose.contains(el), `the ${what} is out of the scroll`).toBe(false);
      const at = el.getBoundingClientRect();
      const box = sheet.getBoundingClientRect();
      expect(at.height, `the ${what} is drawn`).toBeGreaterThan(0);
      expect(at.top, `the ${what} is inside the sheet`).toBeGreaterThanOrEqual(box.top - 1);
      expect(at.bottom, `the ${what} is inside the sheet`).toBeLessThanOrEqual(box.bottom + 1);
    }
  });

  it("remembers zen mode across visits, like the other aids", async () => {
    await served();
    await mount();

    /** Mode's chip, open, and one of its choices. */
    const zen = () =>
      [...document.querySelectorAll<HTMLButtonElement>("[data-testid='mode'] button")].find(
        (b) => b.textContent === "Zen",
      )!;

    await openChip("mode");
    await act(async () => {
      zen().click();
    });
    expect(zen().getAttribute("aria-pressed")).toBe("true");
    expect($("[data-testid='chip-mode']")!.textContent).toContain("Zen");

    // Past the settings debounce, so the setting has been written.
    await act(async () => {
      await new Promise((res) => setTimeout(res, 600));
    });
    expect(loadPrefs().zenMode, "it is saved").toBe(true);

    // And the next visit opens with it.
    act(() => root!.unmount());
    root = null;
    container.innerHTML = "";
    await mount();
    expect($("[data-testid='chip-mode']")!.textContent, "the next visit starts on").toContain("Zen");
  });

  it("opens a first visit at the chosen defaults", async () => {
    await mount();
    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-testid='practice']")!.click();
    });
    const box = (id: string) => $<HTMLInputElement>(`#${id}`)!;
    expect(Number(box("times").value), "times").toBe(1);
    expect($("[data-testid='loop']")!.getAttribute("aria-pressed"), "loop").toBe("false");
    expect($("[data-testid='chip-mode']")!.textContent, "mode").toContain("Plain");

    await settingsTab("speed");
    expect(Number(box("wpm").value), "character speed").toBe(25);
    expect(Number(box("farns").value), "overall speed").toBe(25);
    await settingsTab("sound");
    expect(Number(box("gain").value), "listening level").toBe(0);
    await settingsTab("page");
    expect(Number(box("tol").value), "tolerance").toBe(30);
    expect(Number(box("break-sec").value), "break length").toBe(3);
    expect(Number(box("pace-lead").value), "delay start").toBe(3);
    const on = {
      "ignore-construction": true,
      "collapse-rests": true,
      "char-markers": false,
      "run-scores": true,
      "caption-all": false,
      "show-chart-controls": true,
      "show-hints": true,
      "advanced-grading": true,
      "plain-follow": true,
      "plain-grading": true,
      "zen-progress": true,
      "zen-grading": false,
      "pace-absolute": true,
    };
    for (const [id, want] of Object.entries(on)) expect(box(id).checked, id).toBe(want);
  });

  it("holds the settings still as the window is resized", async () => {
    /* Settings is a drawer of one width, as wide as the window allows: the
       calibration on a row under the microphone, their selects lined up in
       the control column, at every width. */
    const [w, h] = [window.innerWidth, window.innerHeight];
    try {
      await served();
      await mount();
      await settingsTab("microphone");
      const measure = () => {
        const mic = $("#input-device")!.getBoundingClientRect();
        const cal = $("#calibration")!.getBoundingClientRect();
        const drawer = $("[data-testid='settings']")!.getBoundingClientRect();
        return { width: Math.round(drawer.width), below: cal.top >= mic.bottom, offset: Math.abs(cal.left - mic.left) };
      };
      const seen = [];
      for (const width of [1400, 1000, 700]) {
        await act(async () => {
          await page.viewport(width, 900);
        });
        seen.push(measure());
      }
      for (const m of seen) {
        expect(m.width, "the drawer the same width").toBe(seen[0]!.width);
        expect(m.below, "the calibration on a row under the microphone").toBe(true);
        expect(m.offset, "their selects lined up").toBeLessThan(2);
      }
    } finally {
      await act(async () => {
        await page.viewport(w, h);
      });
    }
  });

  it("comes back to Settings after a reload, at the tab it was on, and not when it was closed", async () => {
    /* A reload comes back to where you were, Settings included. */
    const reload = async () => {
      act(() => root!.unmount());
      root = null;
      container.innerHTML = "";
      await mount();
    };
    await served();
    await mount();
    await settingsTab("you");
    expect($("[data-testid='settings']")).not.toBeNull();
    await reload();
    expect($("[data-testid='settings']")).not.toBeNull();
    expect($("[data-testid='settings-tab'] [aria-selected='true']")!.getAttribute("data-tab")).toBe("you");
    await act(async () => $<HTMLElement>("[data-testid='panel-toggle']")!.click());
    await reload();
    expect($("[data-testid='settings']")).toBeNull();
  });

  it("keeps the zoom it was left at across a reload", async () => {
    const zoom = () => container.querySelector<HTMLInputElement>("#zoom")!;
    const setZoom = async (v: number) => {
      await act(async () => {
        const input = zoom();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(v));
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      // Past the settings debounce, so it has been written.
      await act(async () => {
        await new Promise((res) => setTimeout(res, 600));
      });
    };
    const reload = async () => {
      act(() => root!.unmount());
      root = null;
      container.innerHTML = "";
      await mount();
    };

    // A recorded session.
    await served();
    await mount();
    const fittedTo = Number(zoom().value);
    const chosen = fittedTo > 30 ? 20 : 40;
    await setZoom(chosen);
    expect(Number(zoom().value)).toBe(chosen);
    await reload();
    expect(Number(zoom().value), "the session's zoom").toBe(chosen);

    // And the practice screen with nothing recorded in it.
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".brandmark")!.click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-testid='practice']")!.click();
    });
    const other = chosen === 20 ? 35 : 25;
    await setZoom(other);
    await reload();
    expect(Number(zoom().value), "the practice screen's zoom").toBe(other);
  });

  it("comes back to practice after a reload, with nothing recorded yet", async () => {
    /* A reload is not a decision to leave. With nothing recorded there is no
       session to restore, but the screen you were on still is. */
    localStorage.setItem("cwt:prefs", JSON.stringify({ expected: "CQ DE W7YFR" }));
    await mount();
    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-testid='practice']")!.click();
    });
    expect(container.querySelector("[data-testid='scores']")).not.toBeNull();

    const reload = async () => {
      act(() => root!.unmount());
      root = null;
      container.innerHTML = "";
      await mount();
    };
    await reload();
    expect(container.querySelector("[data-testid='practice']"), "not the landing screen").toBeNull();
    expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank")).toBe("true");
    expect(container.querySelector<HTMLInputElement>("#expected")!.value).toBe("CQ DE W7YFR");

    // Leaving for the landing screen is a decision, and a reload keeps it.
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".brandmark")!.click();
    });
    await reload();
    expect(container.querySelector("[data-testid='practice']")).not.toBeNull();
  });

  describe("the landing screen on a returning visit", () => {
    const reload = async () => {
      act(() => root!.unmount());
      root = null;
      container.innerHTML = "";
      await mount();
    };
    /* A new visit rather than a reload: a new tab starts with an empty
       session storage, and the visitor's preferences are still there. */
    const revisit = async () => {
      sessionStorage.clear();
      await reload();
    };

    it("is passed once it has been passed", async () => {
      await mount();
      expect(onLanding(), "a first visit").toBe(true);
      await act(async () => {
        container.querySelector<HTMLButtonElement>("[data-testid='practice']")!.click();
      });
      expect(loadPrefs().landingSeen).toBe(LANDING_VERSION);

      // Left on the landing screen, so only the pass can explain a skip.
      await act(async () => {
        container.querySelector<HTMLButtonElement>(".brandmark")!.click();
      });
      await revisit();
      expect(onLanding(), "a returning visit").toBe(false);
      expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank")).toBe("true");
    });

    it("comes back once its version is raised", async () => {
      localStorage.setItem("cwt:prefs", JSON.stringify({ landingSeen: LANDING_VERSION - 1 }));
      await mount();
      expect(onLanding()).toBe(true);
    });

    it("stays for a reload once it has been asked for", async () => {
      localStorage.setItem("cwt:prefs", JSON.stringify({ landingSeen: LANDING_VERSION }));
      await mount();
      expect(onLanding(), "passed").toBe(false);
      await act(async () => {
        container.querySelector<HTMLButtonElement>(".brandmark")!.click();
      });
      await reload();
      expect(onLanding(), "the reload").toBe(true);
      await revisit();
      expect(onLanding(), "the next visit").toBe(false);
    });
  });

  it("puts the repeat count beside the message, not under it", async () => {
    /* The message group claims a whole row by itself — it is the only control
       here whose useful width has no upper bound — so a small field after it
       spends a whole band of the page on one number. Sharing the line, it also
       has to stop where every other row stops: held to the groups' 130px
       floor, the label stretched and left a hand's width of nothing between
       the number and the edge. */
    await served();
    await mount();

    const box = container.querySelector<HTMLElement>("#expected")!.getBoundingClientRect();
    const times = container.querySelector<HTMLElement>("#times")!.getBoundingClientRect();
    const row = container.querySelector<HTMLElement>(".msgrow")!.getBoundingClientRect();

    // Beside it, on the same line.
    expect(times.left, "to the right of the message").toBeGreaterThan(box.right);
    expect(times.top).toBeLessThan(box.bottom);
    expect(times.bottom).toBeGreaterThan(box.top);

    // And nothing after it but its question mark, then the margin every
    // other row keeps.
    const help = container.querySelector<HTMLElement>(".msgrow .group:has(#times) .helptip")!.getBoundingClientRect();
    expect(help.left, "its ? after it").toBeGreaterThanOrEqual(times.right);
    expect(help.right).toBeCloseTo(row.right, 0);
  });

  it("lets the pointer reach the reason a barred field is barred", async () => {
    /* The title was already on the label and already said why. What it was not
       was reachable: the disabled input is the hit target, and whether a
       browser walks up from a disabled control to find an ancestor's tooltip is
       not a thing to depend on. A control barred for a reason has to be able to
       give the reason. */
    await served();
    await mount();

    const times = container.querySelector<HTMLInputElement>("#times")!;
    const label = times.closest("label")!;
    const at = () => {
      const box = times.getBoundingClientRect();
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    };

    /* This session was opened from a recording, which is the case the field is
       barred for. The label is what the pointer lands on, and the label is
       where the tooltip is. */
    expect(times.disabled, "an opened recording bars it").toBe(true);
    expect(at(), "the label takes the pointer").toBe(label);
    // The reason is behind the ? beside it, which a keyboard reaches too.
    const dot = times.closest(".group")!.querySelector<HTMLElement>(".helpdot")!;
    expect(document.getElementById(dot.getAttribute("aria-describedby")!)?.textContent, "and carries the reason").toBeTruthy();

    // Offered, the box itself is what you point at — it is a control again.
    times.disabled = false;
    label.setAttribute("data-disabled", "false");
    expect(at(), "the box takes the pointer").toBe(times);
  });

  it("puts the callsign in the corner, clear of the name under it", async () => {
    /* Out of flow, in the page's own top-left, with the landing screen's top
       padding derived from its box so there is room for it and a gap besides.
       Geometry, because that is the whole claim. */
    await mount();
    const mark = container.querySelector<HTMLElement>(".callsign")!;

    const box = mark.getBoundingClientRect();
    expect(Math.round(box.top)).toBe(14);
    /* From the page's own edge, not the window's: the scrollbar gutter is kept
       on both sides, so where scrollbars take room the page starts inside it. */
    const page = container.querySelector<HTMLElement>(".app")!.getBoundingClientRect();
    expect(Math.round(box.left - page.left)).toBe(20);
    // Fitted to a row height, like the drawing in the review header.
    expect(Math.round(box.height)).toBe(26);

    /* A gap, not a shared edge. The padding used to be a flat 40 — which is
       exactly 14 + 26, so the two were touching by arithmetic rather than
       sitting apart on purpose, and on a narrow screen they read as one block
       of overlapping text. Asserted as a real distance so that neither number
       can be changed back into a coincidence. */
    const wordmark = container.querySelector<HTMLElement>(".wordmark")!;
    expect(wordmark.getBoundingClientRect().top - box.bottom).toBeGreaterThanOrEqual(12);

    /* It is the review header's mark in every respect but which name it
       draws, hover included — two small drawings of two names, and a second
       treatment for one of them would be a difference that means nothing. */
    expect(getComputedStyle(mark).color).toBe(
      getComputedStyle(container.querySelector<HTMLElement>(".landing .wordmark .art")!).color,
    );
  });

  it("keeps its distance from the name at a phone's width", async () => {
    /* The report was a phone: the wordmark grows to 90vw as the viewport
       narrows, and the first row of the art rode up against a padding that had
       no slack in it. The gap has to survive that, which is a different claim
       from the one above and only visible at this width. */
    await mount();
    const narrow = 390;
    const page = container.querySelector<HTMLElement>(".app")!;
    page.style.width = `${narrow}px`;
    try {
      const mark = container.querySelector<HTMLElement>(".callsign")!;
      const art = container.querySelector<HTMLElement>(".landing .wordmark .art")!;
      expect(art.getBoundingClientRect().top - mark.getBoundingClientRect().bottom)
        .toBeGreaterThan(0);
    } finally {
      page.style.width = "";
    }
  });

  it("does not offer to navigate away while it is being developed", async () => {
    /* The corner a thumb reaches for, on the screen being worked on. Following
       it from a phone on the LAN means the public site, and the way back is an
       address with a port in it. The tiers all run as the dev server, so this
       is what they see; `landing.test.tsx` asks for the built page and holds
       the link. */
    await mount();
    expect(container.querySelector("a.callsign")).toBeNull();
    const mark = container.querySelector<HTMLElement>(".callsign")!;
    expect(mark.getAttribute("aria-label")).toMatch(/W7YFR/);
  });

  it("signs every screen", async () => {
    // Read at render, not baked in at build time, so a page left open over
    // New Year does not claim last year's copyright.
    await served();
    await mount();
    const foot = container.querySelector<HTMLElement>(".colophon")!;
    expect(foot.textContent).toContain(String(new Date().getFullYear()));
    expect(foot.textContent).toContain("W7YFR");

    // And the call sign goes where a call sign goes, in a tab of its own so a
    // session in progress is not navigated away from.
    const sign = foot.querySelector<HTMLAnchorElement>("a")!;
    expect(sign.href).toBe("https://www.qrz.com/db/W7YFR");
    expect(sign.target).toBe("_blank");

    /* And which build it is, so a bug report can name one. Fixed at build
       time rather than read at render — unlike the year above — because it is
       a fact about this bundle. Asserted against the pattern as well as
       against the constant: `v"0.1.0"`, quotes and all, is what this tier
       showed when the version arrived through vite's `define`. */
    expect(foot.textContent).toContain(`v${APP_VERSION}`);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);

    /* The number is a way in to the source, because that is what somebody who
       stops to read a version in a footer is after — the code, or somewhere to
       say what just went wrong. The repository's front page, not the tag that
       matches: a tag answers "what changed in this one", which is a question
       nobody arrives here holding. */
    const repo = [...foot.querySelectorAll("a")].find((a) =>
      a.textContent?.includes(APP_VERSION),
    )!;
    expect(repo, "the version is a link").toBeTruthy();
    expect(repo.href).toBe("https://github.com/W7YFR/cwt");
    expect(repo.target).toBe("_blank");
  });

  it("lines up every control in the settings rows", async () => {
    /* A select, a slider, a checkbox, a text box and a row of buttons all have
       different natural heights, and a row that mixes them ends up with
       everything at a slightly different level and nothing to blame it on.
       Two bands per group — caption above, control below — is what puts them
       on one center line.

       Checked per wrapped line rather than across the whole row: these rows
       wrap, and two groups that have wrapped onto different lines are supposed
       to be at different heights. */
    await served();
    await mount();

    /** The middle of a group's control band — its last child but the ?,
     *  which is the control itself, or the label when the label IS the
     *  control. */
    const controlMid = (group: HTMLElement) => {
      const el = (group.querySelector<HTMLElement>(":scope > label.check, :scope > label.field") ??
        [...group.children].filter((c) => !c.matches(".helptip")).at(-1)) as HTMLElement;
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };

    // The message row (the message and Times), and the chart's own.
    for (const row of [".controls .msgrow", ".viewcontrols"]) {
      const groups = [...container.querySelectorAll<HTMLElement>(`${row} > .group`)];
      // Two is a row: with one attempt and no stack, the chart's row is the
      // axis and the zoom and nothing else.
      expect(groups.length, row).toBeGreaterThanOrEqual(2);

      const lines = new Map<number, number[]>();
      for (const g of groups) {
        const line = Math.round(g.getBoundingClientRect().top);
        const mids = lines.get(line) ?? [];
        mids.push(controlMid(g));
        lines.set(line, mids);
      }
      for (const [line, mids] of lines) {
        const spread = Math.max(...mids) - Math.min(...mids);
        expect(spread, `${row} line ${line} spread ${spread.toFixed(1)}px`).toBeLessThanOrEqual(1);
      }
    }

    // The header's own row, where the controls are smaller but the rule is the
    // same one. Per wrapped line, as above: the bar wraps on a narrow window.
    // Not the visually hidden status text: it has no line to sit on.
    const bar = [...container.querySelectorAll<HTMLElement>(".recordbar > :not(.visually-hidden)")];
    expect(bar.length).toBeGreaterThan(1);
    const barLines = new Map<number, number[]>();
    for (const el of bar) {
      const r = el.getBoundingClientRect();
      const mids = barLines.get(Math.round(r.top / 20)) ?? [];
      mids.push(r.top + r.height / 2);
      barLines.set(Math.round(r.top / 20), mids);
    }
    for (const [line, mids] of barLines) {
      const spread = Math.max(...mids) - Math.min(...mids);
      expect(spread, `record bar line ${line} spread ${spread.toFixed(1)}px`).toBeLessThanOrEqual(1);
    }
  });

  it("gives a banner a band of its own height, not of its words", async () => {
    /* A strip that arrives without warning over a page somebody is already
       reading. Sized to its own words it is a different height every time, so
       the page jumps by some unpredictable amount as it lands — and by a
       different amount for a short message than for a long one. It is the same
       band the header is built from. */
    await served();
    await mount();

    const band = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--band-h"),
    );
    expect(band).toBeGreaterThan(0);

    const heights = ["ok", "I could not hear any CW in this recording."].map((text) => {
      const el = document.createElement("p");
      el.className = "banner error";
      el.textContent = text;
      container.prepend(el);
      const h = el.getBoundingClientRect().height;
      el.remove();
      return h;
    });
    expect(heights[0]).toBeCloseTo(band, 0);
    expect(heights[1]).toBeCloseTo(band, 0);
  });

  it("says how long the target runs at the speeds now set", async () => {
    /* The same fact as the speed readings, in the form somebody can feel. It
       has to follow the sliders, because the target is rendered from them. */
    await served();
    await mount();

    const shown = () =>
      container.querySelector<HTMLElement>("[data-testid='target-duration']")!.textContent;
    const before = shown();
    expect(before).toMatch(/^\d+\.\d+s$/);

    await openChip("speed");
    const wpm = $<HTMLInputElement>("#wpm")!;
    await act(async () => {
      setRange(wpm, Number(wpm.value) - 5);
    });
    // Slower sending, a longer target.
    expect(parseFloat(shown()!)).toBeGreaterThan(parseFloat(before!));
  });

  it("carries a corrected intended message into the next recording", async () => {
    /* It is not a property of the take on screen — it is what you are
       practicing, and it outlives every attempt at it. Edited on the review it
       used to change only that review, so the next recording was graded
       against whatever the page had loaded with and the correction you had
       just made was thrown away. */
    await served();
    await mount();

    const box = container.querySelector<HTMLInputElement>("#expected")!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    await act(async () => {
      setter.call(box, "CQ TEST DE W7YFR");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(box.value).toBe("CQ TEST DE W7YFR");
    // Kept where the next recording reads it from, not only in this view.
    await new Promise((res) => setTimeout(res, 20));
    expect(loadPrefs().expected).toBe("CQ TEST DE W7YFR");
  });

  it("sits the clear adornment on the field's center line", async () => {
    /* Real layout, because that is the only place this can go wrong: the
       button is out of flow inside the box, so nothing in the markup says
       where it lands. Measured rather than eyeballed — riding a few pixels
       high is exactly the kind of thing that survives a screenshot. */
    await served();
    await mount();

    const box = container.querySelector<HTMLInputElement>("#expected")!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    await act(async () => {
      setter.call(box, "CQ TEST DE W7YFR");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const button = container.querySelector<HTMLElement>("[data-testid='clear-expected']")!;
    const field = box.getBoundingClientRect();
    const glyph = button.querySelector("svg")!.getBoundingClientRect();
    const mid = (r: DOMRect) => r.top + r.height / 2;
    expect(Math.abs(mid(glyph) - mid(field))).toBeLessThanOrEqual(1);
    // And inside the box's right edge rather than over or past it.
    expect(glyph.right).toBeLessThan(field.right);
    expect(glyph.left).toBeGreaterThan(field.left);
  });

  describe("clearing the recording", () => {
    /* The loop this is for: set the message and the speeds, hear the target,
       send it, look at how it went, wipe it, send it again. Clear all, by the
       run, keeps the session — what you are practicing — and drops only what
       was recorded into it. Clear, in the header, also clears the message and
       sends it once. */
    const clear = () =>
      container.querySelector<HTMLElement>("[data-testid='clear-take']")!;
    const clearRuns = () =>
      container.querySelector<HTMLElement>("[data-testid='clear-runs']")!;

    it("keeps the target and drops the grading", async () => {
      await served();
      await mount();
      const before = container.querySelector<HTMLInputElement>("#expected")!.value;
      expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank"))
        .toBe("false");

      await act(async () => clearRuns().click());

      // Still here, still set up, with nothing recorded in it.
      expect(container.querySelector("header")).not.toBeNull();
      expect(container.querySelector<HTMLInputElement>("#expected")!.value).toBe(before);
      expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank"))
        .toBe("true");
      expect(container.querySelector("[data-testid='report-blank']")).not.toBeNull();
    });

    it("clears the message and the times from the header", async () => {
      await served();
      await mount();
      // An opened recording bars Times, so drop it to set one.
      await act(async () => clearRuns().click());
      const times = container.querySelector<HTMLInputElement>("#times")!;
      await act(async () => {
        times.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(times, "3");
        times.dispatchEvent(new Event("input", { bubbles: true }));
        times.dispatchEvent(new Event("change", { bubbles: true }));
        times.blur();
      });
      expect(container.querySelector<HTMLInputElement>("#times")!.value).toBe("3");
      expect(container.querySelector<HTMLInputElement>("#expected")!.value).not.toBe("");
      expect(clear().hasAttribute("disabled")).toBe(false);

      await act(async () => clear().click());

      expect(container.querySelector("header")).not.toBeNull();
      expect(container.querySelector<HTMLInputElement>("#expected")!.value).toBe("");
      expect(container.querySelector<HTMLInputElement>("#times")!.value).toBe("1");
      expect(loadPrefs().expected).toBe("");
    });

    it("still draws the target, which is the point of staying", async () => {
      /* The target half needs no recording — a message and a pair of speeds
         are enough to render what you are about to send. If it went blank too
         there would be nothing to practice against. */
      await served();
      await mount();
      await act(async () => clearRuns().click());

      const canvas = container.querySelector<HTMLCanvasElement>("canvas")!;
      const ctx = canvas.getContext("2d")!;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let lit = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) lit++;
      expect(lit).toBeGreaterThan(100);
    });

    it("offers nothing that would act on a recording that is not there", async () => {
      await served();
      await mount();
      await act(async () => clear().click());
      // The downloads and Open are in ⋯.
      await openMore();

      // Matched on the accessible name as well as the text, since some of
      // these are icons.
      const named = (re: RegExp) =>
        [...document.querySelectorAll("button")].find((b) =>
          re.test(`${b.getAttribute("aria-label") ?? ""} ${b.textContent ?? ""}`),
        )!;
      expect(named(/your audio/i).disabled, "download yours").toBe(true);
      expect(named(/json report/i).disabled, "json").toBe(true);
      // And nothing left to clear.
      expect(container.querySelector<HTMLButtonElement>("[data-testid='clear-take']")!.disabled).toBe(true);

      // What still works is recording again.
      expect($<HTMLButtonElement>("[data-testid='record-another']")!.disabled, "record").toBe(false);
      // And opening a file, which is exactly when it is allowed: a cleared
      // session has no speed of its own for a recording to contradict.
      expect(named(/open a recording/i).disabled, "open a file").toBe(false);
    });
  });

  it("arrives at the top of the review, not wherever the last screen was", async () => {
    /* There is no router here and no page load: one screen is swapped for
       another inside a page the browser never replaces. So the scroll position
       of the screen being left is still in force on the one arriving, and
       recording from halfway down the landing screen opened the review halfway
       down the review — on a screen whose first rows are the chart everything
       else refers to.

       Only this tier can see it: jsdom has no layout, so nothing scrolls there
       and `scrollTop` reads zero however the code behaves. */
    localStorage.setItem("cwt:prefs", JSON.stringify({ expected: "CQ DE W7YFR" }));
    await mount();

    // Something to scroll. The landing screen is a viewport tall by design, so
    // without this there is nowhere to be but the top.
    const spacer = document.createElement("div");
    spacer.style.height = "3000px";
    document.body.appendChild(spacer);
    try {
      const scroller = document.scrollingElement!;
      scroller.scrollTop = 800;
      expect(scroller.scrollTop, "the page did not scroll — the test is not testing").toBe(800);

      const go = container.querySelector<HTMLButtonElement>("[data-testid='practice']")!;
      await act(async () => go.click());

      expect(container.querySelector("header"), "did not reach the review").not.toBeNull();
      expect(scroller.scrollTop).toBe(0);
    } finally {
      spacer.remove();
    }
  });

  it("starts a practice from a cold start, with the message it was given", async () => {
    /* The loop begins before there is any recording: say what you are going to
       send, hear the target, set the pace, then key it. Reachable only through
       Clear, that first step would have required recording something blind in
       order to get to the screen that stops you recording blind. */
    localStorage.setItem(
      "cwt:prefs",
      JSON.stringify({ expected: "CQ DE W7YFR" }),
    );
    await mount();

    const go = container.querySelector<HTMLButtonElement>("[data-testid='practice']")!;
    expect(go.disabled).toBe(false);
    await act(async () => go.click());

    // On the review, set up, with nothing recorded in it.
    expect(container.querySelector("header")).not.toBeNull();
    expect(container.querySelector("[data-testid='scores']")!.getAttribute("data-blank"))
      .toBe("true");
    expect(container.querySelector<HTMLInputElement>("#expected")!.value).toBe(
      "CQ DE W7YFR",
    );
    // And a real target to practice against, not an empty one.
    expect(
      parseFloat(
        container.querySelector("[data-testid='target-duration']")!.textContent!,
      ),
    ).toBeGreaterThan(0);
  });

  it("offers a recording control on the review itself", async () => {
    // Having just seen where the spacing drifted, the next thing you want is
    // another go, without losing the speeds and tolerance you just set.
    await served();
    await mount();
    const record = $<HTMLButtonElement>("[data-testid='record-another']")!;
    expect(record.textContent).toMatch(/record/i);
    // And a way to open a recording, in ⋯, so the two ways in are not
    // asymmetric: dropping a file says nothing about itself.
    await openMore();
    expect($("[data-testid='open-file']")).not.toBeNull();
  });

  it("comes back to the same recording after a reload", async () => {
    // A refresh must not drop a take you just spent thirty seconds keying. The
    // Storage is only how it gets *in* here; what is under test is that it
    // was kept.
    await served();
    await mount();

    // The write is fire-and-forget, so wait for it rather than assuming it
    // beat the assertion.
    for (let i = 0; i < 100 && !(await recallTake()); i++) {
      await new Promise((res) => setTimeout(res, 20));
    }
    expect(await recallTake()).not.toBeNull();

    act(() => root!.unmount());
    root = null;
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);

    // Second visit: no bundle this time, the way an ordinary reload of the
    // deployed app would find it.
    globalThis.fetch = vi.fn(
      async () => new Response("", { status: 404 }),
    ) as unknown as typeof fetch;
    await mount();

    expect(container.textContent).toContain(TAKE.source);
    expect(container.querySelector("canvas")).not.toBeNull();
    expect(onLanding()).toBe(false);
  });

  it("stays on the landing screen after you deliberately start over", async () => {
    // Leaving the review is a decision, and a reload should not undo it.
    await served();
    await mount();
    for (let i = 0; i < 100 && !(await recallTake()); i++) {
      await new Promise((res) => setTimeout(res, 20));
    }
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".brandmark")!.click();
    });

    act(() => root!.unmount());
    root = null;
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    globalThis.fetch = vi.fn(
      async () => new Response("", { status: 404 }),
    ) as unknown as typeof fetch;
    await mount();
    expect(onLanding()).toBe(true);
  });

  it("never lands the keyboard on the file dialog itself", async () => {
    /* Both ways in are a visible button that opens a file dialog. The landing
       screen keeps a hidden <input type=file> for it, clipped to a 1px box, so
       in the tab order it is a stop on nothing: no visible focus ring, nothing
       to read, and Enter opens a file dialog you did not ask for. The item in
       ⋯ makes its input on each click and never puts one on the page.

       Both halves are the claim. Taking it out of the tab order would be easy
       to do by hiding the whole feature from the keyboard, which is worse than
       the problem. */
    for (const [screen, opener] of [
      ["landing", ".landing .openfile"],
      ["review", "[data-testid='open-file']"],
    ] as const) {
      if (screen === "review") await served();
      await mount();
      /* Opening a file is barred once a session has attempts in it, and a
         barred button cannot take focus — so clear first and ask about the
         control when it is actually on offer. */
      if (screen === "review") {
        await act(async () =>
          container.querySelector<HTMLButtonElement>("[data-testid='clear-take']")!.click(),
        );
        // In ⋯ on the review.
        await openMore();
      }

      const inputs = [...document.querySelectorAll<HTMLInputElement>("input[type=file]")];
      if (screen === "landing") expect(inputs.length, "the landing screen opens files").toBeGreaterThan(0);
      for (const input of inputs) {
        expect(input.tabIndex, `the ${screen} dialog is skipped`).toBeLessThan(0);
      }

      const button = document.querySelector<HTMLButtonElement>(opener)!;
      expect(button.tabIndex, `the ${screen} button is reachable`).toBeGreaterThanOrEqual(0);
      button.focus();
      expect(document.activeElement, `the ${screen} button takes focus`).toBe(button);

      /* Through act, like the afterEach does: unmounting runs effect cleanups,
         and those are state updates like any other. Bare, it is six "update
         was not wrapped in act" lines and a test that stopped meaning what it
         says. */
      const mounted = root;
      if (mounted) act(() => mounted.unmount());
      root = null;
      container.innerHTML = "";
    }
  });

  it("makes a closed upload look closed, not merely quiet", async () => {
    /* In ⋯, a closed item is drawn faint, and the pointer says so before the
       tooltip has to. */
    await served();
    await mount();
    await openMore();
    const look = (el: Element) => {
      const c = getComputedStyle(el);
      return { ink: c.color, cursor: c.cursor };
    };
    const open = () => $<HTMLButtonElement>("[data-testid='open-file']")!;
    expect(open().disabled).toBe(true);
    const off = look(open());

    // Against the same item when it is on offer.
    await act(async () => $<HTMLButtonElement>("[data-testid='clear-take']")!.click());
    if (!$(".quickpop.menu")) await openMore();
    expect(open().disabled).toBe(false);
    const on = look(open());

    expect(off.ink).not.toBe(on.ink);
    expect(off.cursor).toBe("not-allowed");
  });
});
