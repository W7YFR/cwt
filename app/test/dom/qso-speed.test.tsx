/* Speeds: yours on the sliders, and the speed shown on each line. See qso-
 * page-harness.ts for how the page is driven.
 */

import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { loadSpeed } from "@/io/storage";
import { TIP_OPEN_MS } from "@/ui/Controls";
import {
  WPM,
  $,
  $$,
  click,
  mount,
  open,
  send,
  slide,
  until,
  settingsTab,
  useQsoRig,
  wait,
  yourTurn,
} from "../qso-rig";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));
vi.mock("@/audio/player", async (real) => (await import("../qso-fakes")).fakePlayer(await real()));

useQsoRig();

describe("your speed", () => {
  it("is the practice page's speed, on its sliders in the settings, and locks while a session runs", async () => {
    mount({ charWpm: 20, farnsworthWpm: 15 });
    const field = (id: string) => $<HTMLInputElement>(`#${id}`)!;
    // In Settings, on the Speed tab.
    expect($("#wpm"), "not there with Settings closed").toBeNull();
    await settingsTab("speed");
    expect(field("wpm").closest('[data-panel="speed"]')).not.toBeNull();
    expect(field("wpm").closest("[inert]"), "open to change").toBeNull();
    expect(field("wpm").value).toBe("20");
    expect(field("farns").value).toBe("15");
    expect($("#wpm-out")?.textContent).toContain("20");
    expect($('[data-testid="qso-their-speed"]'), "no speed line until QRS or QRQ").toBeNull();

    await slide("wpm", 30);
    expect(loadSpeed()).toEqual({ charWpm: 30, farnsworthWpm: 15 });
    // Overall cannot pass character speed: its slider stops there.
    expect(field("farns").max).toBe("30");
    await slide("wpm", 12);
    expect(loadSpeed()).toEqual({ charWpm: 12, farnsworthWpm: 12 });

    await until("the Start button", () => !$('[data-testid="qso-start"]')!.matches(":disabled, [aria-disabled='true']"));
    await click($('[data-testid="qso-start"]'));
    await until("the session to start", () => yourTurn());
    await settingsTab("speed");
    expect(field("wpm").closest("[inert]"), "locked while it runs").not.toBeNull();
    expect($<HTMLButtonElement>('[data-testid="chip-speed"]')!.disabled, "its chip too").toBe(true);
    await settingsTab("microphone");
    expect(field("input-device").closest("[inert]"), "the microphone too").not.toBeNull();
    expect(field("calibration").closest("[inert]"), "and its calibration").not.toBeNull();
    await settingsTab("page");
    expect($('[data-testid="qso-length"]')!.closest("[inert]"), "the rest can still change").toBeNull();
    expect($('[data-testid="qso-their-text"]')!.closest("[inert]"), "and what shows").toBeNull();
  });
});

describe("the station's speed on its lines", () => {
  it("shows the speed the station sent each line at, and follows QRS", async () => {
    await open({ qsoTheirText: "before", qsoShowTheirSpeed: true });
    await send("CQ CQ DE W7YFR W7YFR K");
    const speeds = () => $$('.qsolog li.them [data-testid="qso-line-wpm"]').map((e) => e.textContent);
    expect(speeds()).toEqual([`${WPM} wpm`]);
    expect($('.qsolog li.you [data-testid="qso-line-wpm"]'), "yours stays off").toBeNull();
    await send("QRS K");
    expect(speeds()).toEqual([`${WPM} wpm`, `${WPM}/24 wpm`]);
  });
});

describe("the key on the station's lines", () => {
  it("marks the station's speed with the key it sent on, and only a key worked by hand", async () => {
    await open({ qsoTheirText: "before", qsoShowTheirSpeed: true, keyStyle: "only", styleKeys: ["bug"] });
    await send("CQ CQ DE W7YFR W7YFR K");
    const mark = $('.qsolog li.them [data-testid="qso-line-wpm"] [data-key]');
    expect(mark?.getAttribute("data-key")).toBe("bug");
    // Hovered, its themed tooltip shows: never the browser's own.
    expect(mark?.getAttribute("title")).toBeNull();
    const tip = () => $$<HTMLElement>('[role="tooltip"]').find((t) => !t.hidden);
    expect(tip(), "hidden at first").toBeUndefined();
    fireEvent.mouseEnter(mark!);
    await wait(TIP_OPEN_MS + 50);
    expect(tip(), "shown on hover").toBeDefined();
    // It waits a moment, so the pointer can cross onto it.
    fireEvent.mouseLeave(mark!);
    expect(tip(), "kept while the pointer crosses").toBeDefined();
    await wait(200);
    expect(tip(), "gone after").toBeUndefined();
    expect($('.qsolog li.them [data-testid="qso-line-wpm"]')!.textContent).toBe(`${WPM} wpm`);
  });

  it("shows no mark for a keyer", async () => {
    await open({ qsoTheirText: "before", qsoShowTheirSpeed: true, keyStyle: "only", styleKeys: ["keyer"] });
    await send("CQ CQ DE W7YFR W7YFR K");
    expect($('.qsolog li.them [data-testid="qso-line-wpm"]')).not.toBeNull();
    expect($('.qsolog [data-key]')).toBeNull();
  });
});

describe("your speed on each line", () => {
  it("shows the speed you sent each over at", async () => {
    await open({ qsoTheirText: "before", qsoShowSpeed: true });
    await send("CQ CQ DE W7YFR W7YFR K");
    const shown = $('[data-testid="qso-line-wpm"]')?.textContent ?? "";
    const wpm = Number(/^(\d+)/.exec(shown)?.[1]);
    expect(shown).toMatch(/ wpm$/);
    expect(Math.abs(wpm - WPM), `measured ${shown} for ${WPM}`).toBeLessThanOrEqual(3);
  });
});
