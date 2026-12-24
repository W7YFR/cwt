/* A run on the QSO page, and the guide's examples of each kind of QSO.
 * See qso-rig.tsx for how the page is driven.
 */

import { act } from "react";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { $, $$, callIn, click, ended, fill, key, mount, note, open, press, send, settingsTab, state, theirs, unmount, until, useQsoRig, wait, yourTurn } from "../qso-rig";
import { heard } from "../qso-fakes";
import { loadPrefs } from "@/io/storage";
import type { NextCall, NextCaller, NextWait } from "@/qso/caller";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));
vi.mock("@/audio/player", async (real) => (await import("../qso-fakes")).fakePlayer(await real()));

/** The waits for the next station: each setting asked for, and a draw to
 *  give in place of the real one, when set. */
const nextCalls = vi.hoisted(() => ({ asked: [] as NextCaller[], waits: [] as NextWait[], give: null as NextCall | null }));
vi.mock("@/qso/caller", async (real) => {
  const actual = await real<typeof import("@/qso/caller")>();
  return {
    ...actual,
    whenNext: (when: NextCaller, wait: NextWait, rand: () => number) => {
      nextCalls.asked.push(when);
      nextCalls.waits.push(wait);
      return nextCalls.give ?? actual.whenNext(when, wait, rand);
    },
  };
});

useQsoRig();

const tally = () => $('[data-testid="qso-tally"]');

describe("a run", () => {
  it("works one station after another, and the next one calls on its own", async () => {
    await open({ qsoTheirText: "before" });
    const call = callIn(await send("CQ CWT W7YFR"));
    expect(tally()?.dataset.format).toBe("cwt");
    expect(tally()?.dataset.made).toBe("0");

    await send(`${call} BOB 1234`);
    // Your TU ends the QSO. The station sends nothing back, the session goes
    // on, and the next station calls without being asked.
    const before = theirs().length;
    await key("TU W7YFR");
    await until("the next station", () => theirs().length > before);
    expect(ended(), "the session goes on").toBe(false);
    expect(tally()?.dataset.made).toBe("1");
    expect(callIn(theirs()[theirs().length - 1]!)).not.toBe(call);
  });

  it("answers your CQ between QSOs at once", async () => {
    await open({ qsoTheirText: "before" });
    const call = callIn(await send("CQ CWT W7YFR"));
    await send(`${call} BOB 1234`);
    // A CWT station sends nothing after your TU, so your CQ comes first.
    await key("TU W7YFR");
    const next = await send("CQ CWT W7YFR");
    expect(callIn(next)).not.toBe(call);
    expect(tally()?.dataset.made).toBe("1");
  });

  it("opens Help's guide on the run's format", async () => {
    await open({ qsoTheirText: "before" });
    await send("CQ POTA DE W7YFR");
    await until("your turn", () => yourTurn());
    await click($('[data-testid="help-open"]'));
    expect($('[data-testid="help"] [data-testid="qso-examples"]')?.dataset.shown).toBe("pota");
    await press("Escape");
  });
});

describe("a run after a reload", () => {
  it("comes back with its QSOs, their reports and its count, to go on with", async () => {
    await open({ qsoTheirText: "before" });
    const call = callIn(await send("CQ CWT W7YFR"));
    await send(`${call} BOB 1234`);
    const before = theirs().length;
    await key("TU W7YFR");
    await until("the next station", () => theirs().length > before);
    await until("your turn", () => yourTurn());

    // The page goes, without a Stop, and comes back.
    unmount();
    mount({ qsoTheirText: "before" });
    expect($('[data-testid="qso-report"]'), "the report of the QSO before").not.toBeNull();
    expect($('[data-testid="qso-tape"]'), "the QSO's buttons, before your overs come back").not.toBeNull();
    expect(tally()?.dataset.format).toBe("cwt");
    expect(tally()?.dataset.made).toBe("1");
    await until("the Continue button", () => {
      const b = $<HTMLButtonElement>('[data-testid="qso-continue"]');
      return !!b && !b.disabled;
    });
    await click($('[data-testid="qso-continue"]'));
    await until("your turn", () => yourTurn());

    // The run goes on: the station that called takes your exchange.
    const next = JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso as { format?: string; them: { call: string } };
    expect(next.format).toBe("cwt");
    const n = theirs().length;
    await send(`${next.them.call} BOB 1234`);
    expect(theirs().length).toBeGreaterThan(n);
    expect(JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso.stage).toBe("exchanged");
  });
});

describe("when the next station calls", () => {
  beforeEach(() => {
    nextCalls.asked = [];
    nextCalls.waits = [];
    nextCalls.give = null;
  });

  /** A CWT QSO worked to your TU. */
  async function workOne(): Promise<number> {
    const call = callIn(await send("CQ CWT W7YFR"));
    await send(`${call} BOB 1234`);
    const before = theirs().length;
    await key("TU W7YFR");
    return before;
  }

  it("is Consistent with no setting", async () => {
    await open({ qsoTheirText: "before" });
    const before = await workOne();
    await until("the next station", () => theirs().length > before);
    expect(nextCalls.asked).toEqual(["consistent"]);
  });

  it("takes the waits set in Settings", async () => {
    await open({ qsoTheirText: "before", qsoNextCall: "varied", qsoNextCallSec: 2, qsoNextCallRange: { lowSec: 0.5, highSec: 1.5 } });
    const before = await workOne();
    await until("the next station", () => theirs().length > before);
    expect(nextCalls.waits).toEqual([{ sec: 2, lowSec: 0.5, highSec: 1.5 }]);
  });

  it("Varied: the next station still calls on its own", async () => {
    await open({ qsoTheirText: "before", qsoNextCall: "varied" });
    const before = await workOne();
    await until("the next station", () => theirs().length > before);
    expect(nextCalls.asked).toEqual(["varied"]);
  });

  it("Uncertain: when nobody calls, your CQ brings the next station", async () => {
    await open({ qsoTheirText: "before", qsoNextCall: "uncertain" });
    nextCalls.give = { sec: 10, calls: false };
    const before = await workOne();
    // A second at a time, so the page renders between its timers.
    for (let s = 0; s < 20; s++) await wait(1000);
    expect(nextCalls.asked).toEqual(["uncertain"]);
    expect(theirs(), "nobody calls").toHaveLength(before);
    expect(note(), "the page says to call CQ again").not.toBe("");
    expect(ended(), "the session goes on").toBe(false);
    expect(tally()?.dataset.made).toBe("1");

    nextCalls.give = null;
    await send("CQ CWT W7YFR");
    expect(theirs()).toHaveLength(before + 1);
    expect(note()).toBe("");
    expect(JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso.stage).toBe("called");
  });

  it("keeps the log still through the wait: no suggested reply, and the speed line stays", async () => {
    // On a keyer, at a POTA speed: not yours, so the station's speed line
    // shows.
    await open({ qsoTheirText: "before", qsoNextCall: "uncertain", qsoHints: "always", keyStyle: "only", styleKeys: ["keyer"] });
    nextCalls.give = { sec: 10, calls: false };
    const speedLine = () => $('[data-testid="qso-their-speed"]');
    const hint = () => $('[data-testid="qso-hint"]');
    // POTA: the station sends its 73 after your TU, and then the wait.
    const call = callIn(await send("CQ POTA W7YFR"));
    await send(`${call} UR 5NN WA BK`);
    expect(speedLine(), "the station's speed shows").not.toBeNull();
    const before = theirs().length;
    await key("TU 73 W7YFR");
    await until("the station's 73", () => theirs().length > before);
    await until("the wait", () => nextCalls.asked.length > 0);
    await wait(1000);
    expect(nextCalls.asked).toEqual(["uncertain"]);
    expect(hint(), "no suggested reply while a station may call").toBeNull();
    expect(speedLine(), "the speed line keeps its place").not.toBeNull();
    for (let s = 0; s < 15; s++) await wait(1000);
    expect(note()).not.toBe("");
    expect(hint(), "the suggested CQ once nobody called").not.toBeNull();
  });

  it("is chosen in Settings, saved, and still chosen after a reload", async () => {
    mount({});
    await settingsTab("page");
    const buttons = () => $$<HTMLButtonElement>('[data-testid="qso-next-caller"] button');
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    await click(buttons()[2]!);
    expect(loadPrefs().qsoNextCall).toBe("uncertain");

    unmount();
    act(() => mount({ ...loadPrefs() }));
    await settingsTab("page");
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
  });

  it("shows one wait slider for Consistent, and one with two ends for Varied and Uncertain", async () => {
    mount({});
    await settingsTab("page");
    const buttons = () => $$<HTMLButtonElement>('[data-testid="qso-next-caller"] button');
    const one = () => document.getElementById("next-wait") as HTMLInputElement | null;
    const low = () => document.getElementById("next-wait-low") as HTMLInputElement | null;
    const high = () => document.getElementById("next-wait-high") as HTMLInputElement | null;
    expect(one()).not.toBeNull();
    expect(low()).toBeNull();
    act(() => fireEvent.change(one()!, { target: { value: "4.5" } }));
    expect(loadPrefs().qsoNextCallSec).toBe(4.5);

    await click(buttons()[1]!);
    expect(one()).toBeNull();
    expect(low()).not.toBeNull();
    act(() => fireEvent.change(high()!, { target: { value: "5" } }));
    act(() => fireEvent.change(low()!, { target: { value: "2" } }));
    expect(loadPrefs().qsoNextCallRange).toEqual({ lowSec: 2, highSec: 5 });
    // The high end stops at the low end.
    act(() => fireEvent.change(high()!, { target: { value: "1" } }));
    expect(loadPrefs().qsoNextCallRange).toEqual({ lowSec: 2, highSec: 2 });

    // Uncertain shares Varied's ends.
    await click(buttons()[2]!);
    expect(low()!.value).toBe("2");
    expect(high()!.value).toBe("2");
    expect(loadPrefs().qsoNextCallSec).toBe(4.5);
  });
});

describe("the report at the end of a QSO", () => {
  const rows = () => $$('[data-testid="qso-report"] tbody tr:not(.side)');

  it("shows each item both ways once the QSO is over", async () => {
    await open({ qsoTheirText: "before", user: { callsign: "W7YFR", name: "BOB" } });
    const call = callIn(await send("CQ CWT W7YFR"));
    expect($('[data-testid="qso-report"]'), "none while the QSO runs").toBeNull();
    await send(`${call} BOB 1234`);
    await key("TU W7YFR");
    await until("the report", () => $('[data-testid="qso-report"]') !== null);
    // Call, name and number from the station; call, name and number from you.
    expect(rows()).toHaveLength(6);
    expect(rows().some((r) => r.dataset.ok === "false"), "nothing wrong").toBe(false);
  });

  it("shows in a run with copy once the next station calls, under a divider", async () => {
    await open({ qsoTheirText: "copy", qsoLockCopy: false });
    await send("CQ CWT W7YFR");
    const call = JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso?.them?.call as string;
    await send(`${call} BOB 1234`);
    const before = theirs().length;
    await key("TU W7YFR");
    await act(async () => $$<HTMLInputElement>('[data-testid="qso-type"]').at(-1)!.focus());
    await press("Enter", true);
    await until("the next station", () => theirs().length > before);
    expect($('[data-testid="qso-report"]')).not.toBeNull();
    expect($$('[data-testid="qso-divider"]')).toHaveLength(1);
  });

  it("waits with copy for the station's last line to be locked, then the next station calls", async () => {
    await open({ qsoTheirText: "copy", qsoLockCopy: false });
    await send("CQ CWT W7YFR");
    const call = JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso?.them?.call as string;
    await send(`${call} BOB 1234`);
    const before = theirs().length;
    await key("TU W7YFR");
    // A second at a time, so the page renders between its timers.
    for (let s = 0; s < 20; s++) await wait(1000);
    expect(theirs(), "no one calls yet").toHaveLength(before);
    expect(ended(), "the session goes on").toBe(false);

    const boxes = $$<HTMLInputElement>('[data-testid="qso-type"]');
    await act(async () => boxes.at(-1)!.focus());
    await press("Enter", true);
    await until("the next station", () => theirs().length > before);
  });

  it("waits with copy until Grade my copy, then the next station calls", async () => {
    await open({ qsoTheirText: "copy", qsoLockCopy: false });
    await send("CQ CWT W7YFR");
    const call = JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso?.them?.call as string;
    await send(`${call} BOB 1234`);
    const before = theirs().length;
    await key("TU W7YFR");
    await until("the copy to finish", () => $('[data-testid="qso-grade"]') !== null);
    expect(theirs(), "no one calls yet").toHaveLength(before);
    await click($('[data-testid="qso-grade"]'));
    await until("the next station", () => theirs().length > before);
  });

  /** A CWT QSO worked to its end, then Stop as the next station calls.
   *  Returns how many of the station's lines the first QSO had. */
  async function stopAsNextCalls(prefs: Parameters<typeof open>[0], copy?: string): Promise<number> {
    await open({ qsoLockCopy: false, ...prefs });
    await send("CQ CWT W7YFR");
    const call = JSON.parse(localStorage.getItem("cwt:qso") ?? "{}").qso?.them?.call as string;
    await send(`${call} BOB 1234`);
    const first = theirs().length;
    await key("TU W7YFR");
    const box = () => $$<HTMLInputElement>('[data-testid="qso-type"]').at(-1)!;
    if (prefs.qsoTheirText === "copy") {
      await act(async () => box().focus());
      await press("Enter", true);
    }
    await until("the next station", () => theirs().length > first);
    if (copy) await fill(box(), copy);
    await click($('[data-testid="qso-stop"]'));
    await until("the session to stop", ended);
    return first;
  }

  it("drops a station that called as you stopped, with nothing copied", async () => {
    const first = await stopAsNextCalls({ qsoTheirText: "copy" });
    expect(theirs(), "the caller is gone").toHaveLength(first);
    expect($$('[data-testid="qso-report"]')).toHaveLength(1);
    expect($$('[data-testid="qso-divider"]')).toHaveLength(0);
  });

  it("drops it too with the station's lines shown", async () => {
    const first = await stopAsNextCalls({ qsoTheirText: "before" });
    expect(theirs()).toHaveLength(first);
  });

  it("keeps a station that called as you stopped, once you copied some of it", async () => {
    const first = await stopAsNextCalls({ qsoTheirText: "copy" }, "k");
    expect(theirs()).toHaveLength(first + 1);
    expect($$('[data-testid="qso-report"]')).toHaveLength(2);
  });

  it("marks your copy of an item wrong", async () => {
    await open({ qsoTheirText: "copy", qsoLockCopy: false });
    await send("CQ CWT W7YFR");
    const box = () => $$<HTMLInputElement>('[data-testid="qso-type"]');
    await fill(box()[0]!, "w1aw");
    await click($('[data-testid="qso-stop"]'));
    await until("the report", () => $('[data-testid="qso-report"]') !== null);
    const callRow = rows()[0]!;
    expect(callRow.dataset.ok).toBe("false");
  });
});

describe("playing a line again during a session", () => {
  it("plays on your turn, with the microphone not read, then your turn starts over", async () => {
    await open({ qsoTheirText: "before", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    const play = $$<HTMLButtonElement>('[data-testid="qso-line-play"]');
    const theirPlay = play[play.length - 1]!;
    expect(theirPlay.disabled).toBe(false);
    await click(theirPlay);
    expect(state(), "the microphone is not read while it plays").not.toBe("sending");
    await until("the line to end", () => yourTurn());
    expect(theirs()).toHaveLength(1);
  });
});

describe("playing the last line again with Option+L", () => {
  /** Option+L on `el`, or Alt+L off a Mac. */
  const altL = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "l", code: "KeyL", altKey: true, bubbles: true }));
    });

  it("plays on Option+L in the box, without locking it", async () => {
    await open({ qsoTheirText: "copy", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    const box = $<HTMLInputElement>('[data-testid="qso-type"]')!;
    box.focus();
    await altL(box);
    expect(state(), "the microphone is not read while it plays").not.toBe("sending");
    await until("the line to end", () => yourTurn());
    expect($('[data-testid="qso-type"]'), "the box is still open").not.toBeNull();
  });

  it("plays again from the start on Option+L while it plays, and does not stop", async () => {
    await open({ qsoTheirText: "before", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    const before = heard.replays.length;
    await altL(document.body);
    await altL(document.body);
    expect(heard.replays.length, "two plays, not a play and a stop").toBe(before + 2);
    expect(state(), "still playing").not.toBe("sending");
    await until("the line to end", () => yourTurn());
  });

  it("plays on Option+L anywhere on the page, not just in a box", async () => {
    await open({ qsoTheirText: "before", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    (document.activeElement as HTMLElement | null)?.blur();
    await altL(document.body);
    expect(state(), "the microphone is not read while it plays").not.toBe("sending");
    await until("the line to end", () => yourTurn());
  });

  it("stops on Pause, with the session", async () => {
    await open({ qsoTheirText: "before", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    await altL(document.body);
    expect(heard.replaying).toBe(true);
    await click($('[data-testid="qso-pause"]'));
    expect(heard.replaying, "the line stops").toBe(false);
  });

  it("does nothing without the play buttons on every line", async () => {
    await open({ qsoTheirText: "copy", qsoPlayback: "end" });
    await send("CQ CWT W7YFR");
    const box = $<HTMLInputElement>('[data-testid="qso-type"]')!;
    box.focus();
    await altL(box);
    expect(state()).toBe("sending");
  });

  it("locks the copy on Ctrl+Enter in the box, as on the Copy page", async () => {
    await open({ qsoTheirText: "copy", qsoPlayback: "always" });
    await send("CQ CWT W7YFR");
    const box = $<HTMLInputElement>('[data-testid="qso-type"]')!;
    box.focus();
    await act(async () => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
    });
    expect($('[data-testid="qso-type"]'), "the box is locked").toBeNull();
    expect(state()).toBe("sending");
  });
});

describe("the guide's examples", () => {
  const shown = () => $('[data-testid="qso-examples"]')?.dataset.shown;
  const kind = (id: string) => $(`[data-testid="qso-guide-kinds"] [data-kind="${id}"]`);
  const lines = () => $$('[data-testid="qso-example"] li');
  /** Mount, and let the page settle as it checks the microphone. */
  const ready = async (prefs: Parameters<typeof mount>[0]) => {
    mount(prefs);
    await until("the Start button", () => !$('[data-testid="qso-start"]')!.matches(":disabled, [aria-disabled='true']"));
  };

  it("shows one kind at a time, with your call, and remembers the last one", async () => {
    await ready({ user: { callsign: "W7YFR" } });
    expect(shown()).toBe("cq");
    expect($$('[data-testid="qso-example"]').length).toBe(1);
    expect($$('[data-testid="qso-guide-kinds"] button').map((b) => b.dataset.kind)).toEqual(["cq", "pota", "sst", "mst", "cwt"]);

    await click(kind("sst"));
    expect(shown()).toBe("sst");
    expect(kind("sst")!.getAttribute("aria-pressed")).toBe("true");
    expect(kind("cq")!.getAttribute("aria-pressed")).toBe("false");
    expect(lines()[0]!.textContent).toContain("W7YFR");
    expect(lines().filter((l) => l.classList.contains("them")).length).toBeGreaterThan(0);

    unmount();
    await ready({ user: { callsign: "W7YFR" }, qsoGuide: "sst" });
    expect(shown()).toBe("sst");
  });

  it("share the preferred mode with its chip in the settings row", async () => {
    await ready({ user: { callsign: "W7YFR" } });
    const chipKinds = () => $$<HTMLButtonElement>('[data-testid="qso-kind"] button');
    const pressed = () => chipKinds().findIndex((b) => b.getAttribute("aria-pressed") === "true");
    await click($('[data-testid="chip-kind"]'));
    expect(chipKinds()).toHaveLength(5);
    // In the order the Examples offer them: CQ, POTA, SST, MST, CWT.
    await click(chipKinds()[2]!);
    expect(shown(), "the chip sets the Examples").toBe("sst");
    const reminder = $('[data-testid="qso-kind-example"]')!;
    expect(reminder.dataset.shown, "its example QSO shows in the chip").toBe("sst");
    expect(reminder.querySelectorAll("li").length).toBeGreaterThan(2);
    await click(kind("cwt"));
    expect(pressed(), "the Examples set the chip").toBe(4);
    expect(JSON.parse(localStorage.getItem("cwt:prefs") ?? "{}").qsoGuide).toBe("cwt");
  });

  it("follow the kind of QSO your CQ starts", async () => {
    await open({ user: { callsign: "W7YFR" }, qsoGuide: "cq" });
    callIn(await send("CQ POTA W7YFR"));
    expect(JSON.parse(localStorage.getItem("cwt:prefs") ?? "{}").qsoGuide).toBe("pota");
  });
});
