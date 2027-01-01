/* The accessibility guard: axe-core on each page and each dialog, and the
 * keys of the app's one modal. See docs/accessibility.md.
 *
 * axe fails a test on a serious or critical violation, contrast included.
 */

import { page, userEvent } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import axe from "axe-core";
import { App } from "@/ui/App";
import { ShareConfirm } from "@/ui/Share";
import { decodeShared, encodeShared } from "@/io/share";
import { loadPrefs, savePrefs } from "@/io/storage";
import { applyLook } from "@/ui/look";
import "@/ui/base.css";

let container: HTMLDivElement;
let root: Root | null = null;

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const wait = (ms: number) => act(async () => new Promise((r) => setTimeout(r, ms)));
/** A real key press, as the browser has it: Esc on a modal is the browser's. */
const key = (keys: string) => act(async () => userEvent.keyboard(keys));

async function click(el: HTMLElement | null): Promise<void> {
  expect(el, "a control to click").not.toBeNull();
  await act(async () => el!.click());
  await wait(60);
}

async function mount(): Promise<void> {
  root = createRoot(container);
  const r = root;
  await act(async () => r.render(createElement(App)));
  await wait(60);
}

/** The serious and critical violations in `where`, as `rule: target`. */
async function violations(where: Element | Document = document): Promise<string[]> {
  // Inside act: a timer of the page's can fire while axe reads it.
  let result!: axe.AxeResults;
  await act(async () => {
    result = await axe.run(where as Element, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    });
  });
  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) =>
      v.nodes
        .filter((n) => !(v.id === "color-contrast" && inactive(n.target.join(" "))))
        .map((n) => `${v.id}: ${n.target.join(" ")}`),
    );
}

/** The name of a group of settings that all do nothing now, dimmed with
 *  them. WCAG leaves the text of what is inactive out of contrast, and axe
 *  cannot tell that a group's name is part of it. */
function inactive(target: string): boolean {
  const el = document.querySelector(target);
  return el !== null && el.matches(".subgroup > .subhead") && getComputedStyle(el).opacity !== "1";
}

/** The dialog open on top. */
const top = () => [...document.querySelectorAll<HTMLDialogElement>("dialog.modal[open]")].at(-1) ?? null;

async function toPage(name: string): Promise<void> {
  if ($('[data-testid="practice"]')) await click($('[data-testid="practice"]'));
  const button = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="page"] button')].find((b) => b.textContent === name);
  await click(button ?? null);
  await wait(200);
}

beforeEach(async () => {
  await page.viewport(1280, 900);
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
  await new Promise((r) => setTimeout(r, 30));
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.contrast;
});

describe("axe", () => {
  // Each look a person can pick, on each page, contrast included.
  for (const look of [
    { theme: "dark", contrast: "standard" },
    { theme: "light", contrast: "standard" },
    { theme: "dark", contrast: "high" },
    { theme: "light", contrast: "high" },
  ] as const) {
    it(`finds nothing serious on any page, ${look.theme} with ${look.contrast} contrast`, async () => {
      savePrefs({ ...loadPrefs(), ...look });
      applyLook();
      await mount();
      for (const name of ["Send", "Copy", "QSO", "Echo"]) {
        await toPage(name);
        expect(await violations(), name).toEqual([]);
      }
    });
  }

  it("finds nothing serious on the landing screen or in Need help?", async () => {
    await mount();
    expect(await violations()).toEqual([]);
    await click($('[data-testid="sound-path-open"]'));
    expect(top()).not.toBeNull();
    expect(await violations(top()!)).toEqual([]);
  });

  for (const name of ["Send", "Copy", "QSO", "Echo"]) {
    it(`finds nothing serious on the ${name} page, in its Settings tabs or in Help`, async () => {
      await mount();
      await toPage(name);
      expect(await violations(), "the page").toEqual([]);
      expect(document.querySelectorAll("main"), "one main").toHaveLength(1);
      expect($("main h2"), "a heading in it").not.toBeNull();
      expect(document.title, "the window's title names the page").toContain(name);
      await click($('[data-testid="panel-toggle"]'));
      for (const tab of [...document.querySelectorAll<HTMLButtonElement>('[data-testid="settings-tab"] [role="tab"]')]) {
        await click(tab);
        // A tab can look something up once it shows, as the rag chew's models.
        await wait(300);
        expect(await violations(top()!), `Settings, ${tab.textContent}`).toEqual([]);
        const bare = [...top()!.querySelectorAll<HTMLInputElement>('input[type="range"]:not([aria-valuetext])')].map((r) => r.id);
        expect(bare, `Settings, ${tab.textContent}: a slider says its value with its unit`).toEqual([]);
      }
      await click($('[data-testid="settings"] .drawerclose'));
      await wait(200);
      await click($('[data-testid="help-open"]'));
      for (const tab of [...document.querySelectorAll<HTMLButtonElement>('[data-testid="help-tab"] [role="tab"]')]) {
        await click(tab);
        expect(await violations(top()!), `Help, ${tab.textContent}`).toEqual([]);
      }
    });
  }

  it("finds nothing serious in the dialogs", async () => {
    await mount();
    await toPage("Send");
    const check = async (what: string, open: () => Promise<void>, close: () => Promise<void>) => {
      await open();
      expect(top(), `${what} opens`).not.toBeNull();
      expect(await violations(top()!), what).toEqual([]);
      await close();
      await wait(150);
    };
    const escape = async () => {
      await key("{Escape}");
      await wait(60);
    };
    await check("New session", () => click($('[data-testid="new-session-open"]') ?? buttonNamed("New session")), escape);
    await check(
      "Share settings",
      async () => {
        await click($('[data-testid="more"]'));
        await click($('[data-testid="share-settings"]'));
      },
      escape,
    );
    await click($('[data-testid="panel-toggle"]'));
    await click($('[data-testid="settings-tab"] [data-tab="system"]'));
    await check("Reset settings", () => click($('[data-testid="reset-settings"]')), escape);
    await check("Clear all data", () => click($('[data-testid="clear-data"]')), escape);
    await escape();
    await toPage("Copy");
    await check("Script", () => click($('[data-testid="copy-text-open"]')), escape);
  });

  it("finds nothing serious in the sheet a link opens", async () => {
    const link = decodeShared(encodeShared({ page: "practice", prefs: { ...loadPrefs(), expected: "CQ TEST" } }))!;
    root = createRoot(container);
    const r = root;
    await act(async () => r.render(createElement(ShareConfirm, { link, onClose: () => {} })));
    await wait(60);
    expect(top()).not.toBeNull();
    expect(await violations(top()!)).toEqual([]);
  });
});

function buttonNamed(name: string): HTMLButtonElement | null {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === name) ?? null;
}

describe("the app's modal", () => {
  /** Tab `n` times, and where focus was each time: in the dialog or not. */
  async function tabs(n: number, dialog: Element): Promise<boolean[]> {
    const inside: boolean[] = [];
    for (let i = 0; i < n; i++) {
      await key("{Tab}");
      const at = document.activeElement;
      // Past the last control, focus can leave for the browser's own bar and
      // come back. It never lands on the page behind.
      inside.push(at === document.body || at === null || dialog.contains(at));
    }
    return inside;
  }

  it("takes focus, keeps Tab inside, closes on Esc and gives focus back", async () => {
    await mount();
    await toPage("Send");
    const opener = buttonNamed("New session")!;
    act(() => opener.focus());
    await key("{Enter}");
    await wait(100);
    const dialog = top()!;
    expect(dialog, "open").not.toBeNull();
    expect(dialog.contains(document.activeElement), "focus is in it").toBe(true);
    expect(await tabs(25, dialog), "Tab stays in it").not.toContain(false);
    await key("{Escape}");
    await wait(100);
    expect(top(), "closed").toBeNull();
    expect(document.activeElement, "focus is back on its button").toBe(opener);
  });

  it("does the same for a drawer, and for a dialog over it", async () => {
    await mount();
    await toPage("Send");
    const cog = $<HTMLButtonElement>('[data-testid="panel-toggle"]')!;
    act(() => cog.focus());
    await key("{Enter}");
    await wait(300);
    const drawer = top()!;
    expect(drawer.contains(document.activeElement), "focus is in the drawer").toBe(true);
    expect(cog.getAttribute("aria-expanded")).toBe("true");
    expect(await tabs(20, drawer), "Tab stays in the drawer").not.toContain(false);

    await click($('[data-testid="settings-tab"] [data-tab="system"]'));
    const reset = $<HTMLButtonElement>('[data-testid="reset-settings"]')!;
    act(() => reset.focus());
    await key("{Enter}");
    await wait(100);
    const over = top()!;
    expect(over).not.toBe(drawer);
    await key("{Escape}");
    await wait(100);
    expect(top(), "Esc closes the dialog on top, and the drawer stays").toBe(drawer);
    expect(document.activeElement).toBe(reset);

    await key("{Escape}");
    await wait(300);
    expect(top(), "and then the drawer").toBeNull();
    expect(document.activeElement, "focus is back on ⚙").toBe(cog);
    expect(cog.getAttribute("aria-expanded")).toBe("false");
  });
});
