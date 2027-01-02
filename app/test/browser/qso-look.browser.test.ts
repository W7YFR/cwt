/* How the QSO page looks, where jsdom cannot tell: colors from the style
 * sheet, and where things sit. The QSO runs on the fake clock, as in the dom
 * tier. See qso-rig.tsx for how the page is driven.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { page as browser } from "vitest/browser";
import {
  EXCHANGE,
  $,
  $$,
  click,
  fill,
  key,
  open,
  page,
  press,
  send,
  showTheirs,
  until,
  mount,
  useQsoRig,
  wait,
  yourTurn,
} from "../qso-rig";
import "@/ui/base.css";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));
vi.mock("@/audio/player", async (real) => (await import("../qso-fakes")).fakePlayer(await real()));

useQsoRig();

describe("a copy shown right only", () => {
  it("marks each right character with a blue dot, in grey as the station's side is", async () => {
    await open({ qsoTheirText: "before", qsoLockedShows: "right" });
    await send("CQ CQ DE W7YFR W7YFR K");
    await showTheirs("Copy");
    await send(EXCHANGE);
    const box = $<HTMLInputElement>('[data-testid="qso-type"]')!;
    await fill(box, "W7YFR DE");
    box.focus();
    // Part of the line: Cmd or Ctrl+Enter locks it, where Enter would pause.
    await press("Enter", true);

    const right = $('[data-testid="qso-right-only"] .cright')!;
    const probe = document.createElement("span");
    probe.style.color = "var(--you)";
    page().append(probe);
    const blue = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(right, "::after").backgroundColor).toBe(blue);
    expect(getComputedStyle(right).color).not.toBe(blue);
  });
});

describe("the ? for Help", () => {
  it("sits just left of ⚙, on its center line, in the session too", async () => {
    mount({});
    await until("the Start button", () => !$('[data-testid="qso-start"]')!.matches(":disabled, [aria-disabled='true']"));
    await click($('[data-testid="qso-start"]'));
    await until("the session to start", () => yourTurn());
    const help = $('[data-testid="help-open"]')!.getBoundingClientRect();
    const cog = $('[data-testid="panel-toggle"]')!.getBoundingClientRect();
    expect(help.width, "laid out").toBeGreaterThan(0);
    expect(cog.left - help.right).toBeCloseTo(8, 0);
    expect(help.top + help.height / 2).toBeCloseTo(cog.top + cog.height / 2, 0);
  });
});

describe("an Exchange row's open button", () => {
  /** The session as kept: its lines and the station. */
  const kept = () =>
    JSON.parse(localStorage.getItem("cwt:qso") ?? "null") as {
      lines: { you: boolean }[];
      qso: { them: { call: string; name: string } };
      finished: number | null;
    };
  /** Key `text`, then wait for the station's next line and your turn. */
  const sendKept = async (text: string) => {
    const theirs = () => (kept()?.lines ?? []).filter((l) => !l.you).length;
    const before = theirs();
    await key(text);
    await until(`an answer to ${text}`, () => theirs() > before);
    await until("the turn to come back", () => yourTurn());
  };
  /** How far the icon's center is from the button's, in px, each way. */
  const offCenter = () => {
    const button = $('[data-testid="qso-book-toggle"]')!.getBoundingClientRect();
    const icon = $('[data-testid="qso-book-toggle"] svg')!.getBoundingClientRect();
    return [
      Math.abs(icon.left + icon.width / 2 - (button.left + button.width / 2)),
      Math.abs(icon.top + icon.height / 2 - (button.top + button.height / 2)),
    ];
  };

  it("is a chevron, centered closed and open", async () => {
    await open({ qsoTheirText: "exchange", user: { callsign: "W7YFR", name: "ROB", qthRegionShort: "OR" } });
    await sendKept("CQ CWT W7YFR");
    const { call } = kept().qso.them;
    await sendKept(`${call} ROB OR`);
    await key("TU W7YFR");
    await until("the QSO's end", () => kept().finished !== null);
    // Every box filled once the QSO is over grades it, and its row shows.
    for (const box of $$<HTMLInputElement>('[data-testid="qso-item"]')) await fill(box, "X");
    await until("the row", () => $('[data-testid="qso-book-toggle"]') !== null);

    expect($('[data-testid="qso-book-toggle"]')!.textContent).toBe("");
    const [x0, y0] = offCenter();
    expect(x0, "closed").toBeLessThan(1);
    expect(y0, "closed").toBeLessThan(1);
    await click($('[data-testid="qso-book-toggle"]'));
    // Past the turn's animation.
    await wait(400);
    const [x, y] = offCenter();
    expect(x, "open").toBeLessThan(1);
    expect(y, "open").toBeLessThan(1);
  });
});

describe("the key on the station's speed", () => {
  it("sits before the speed, on its line, in the speed's own color", async () => {
    await open({ qsoTheirText: "before", qsoShowTheirSpeed: true, keyStyle: "only", styleKeys: ["straight"] });
    await send("CQ CQ DE W7YFR W7YFR K");
    const speed = $('.qsolog li.them [data-testid="qso-line-wpm"]')!;
    const mark = speed.querySelector<HTMLElement>('[data-key="straight"]')!;
    const icon = mark.querySelector("svg")!.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(speed.lastChild!);
    const words = text.getBoundingClientRect();
    expect(icon.right, "before the speed").toBeLessThanOrEqual(words.left);
    expect(Math.abs((icon.top + icon.bottom) / 2 - (words.top + words.bottom) / 2), "on its line").toBeLessThan(3);
    expect(getComputedStyle(mark).color).toBe(getComputedStyle(speed).color);
  });
});

describe("the log in a short window", () => {
  const was = { width: window.innerWidth, height: window.innerHeight };
  afterEach(() => browser.viewport(was.width, was.height));

  it("fills the window, and stays put as the suggested reply comes and goes", async () => {
    await browser.viewport(1175, 726);
    await open({ qsoTheirText: "exchange", qsoHints: "always" });
    // The page's height rules are written against the app's own box.
    const panel = $('[data-testid="qso"]')!;
    panel.parentElement!.classList.add("app");
    await key("CQ CWT W7YFR");
    // Exchange shows boxes, not the station's lines.
    await until("the boxes, on your turn", () => $(".bookbox") !== null && yourTurn());
    const hint = () => $('[data-testid="qso-hint"]');
    expect(hint(), "a suggested reply on your turn").not.toBeNull();
    expect(window.innerHeight - panel.getBoundingClientRect().bottom, "the panel reaches the bottom").toBeLessThan(60);
    const log = $(".qsomain")!;
    // Short enough to scroll, where a change of height moves the rows.
    log.style.maxHeight = "60px";
    const tall = log.scrollHeight;
    await key("W1AW BOB 1234");
    await until("the suggested reply to go", () => hint() === null);
    expect(log.scrollHeight, "the log keeps its height").toBe(tall);
  });
});
