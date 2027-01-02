/* The Copy mode options: when your copy locks, and how it is graded. See qso-
 * page-harness.ts for how the page is driven.
 */

import { describe, expect, it, vi } from "vitest";
import { type Prefs } from "@/io/storage";
import {
  EXCHANGE,
  $,
  $$,
  fill,
  key,
  lastSent,
  open,
  press,
  row,
  send,
  showTheirs,
  state,
  theirs,
  until,
  useQsoRig,
  wait,
  yourTurn,
} from "../qso-rig";

vi.mock("@/capture/mic", async (real) => (await import("../qso-fakes")).fakeMic(await real()));
vi.mock("@/audio/player", async (real) => (await import("../qso-fakes")).fakePlayer(await real()));

useQsoRig();

describe("copy mode options", () => {
  /** A QSO in Copy mode, with the station's answer to the CQ in a box. */
  async function copyAnswer(prefs: Prefs): Promise<HTMLInputElement> {
    await open({ qsoTheirText: "copy", ...prefs });
    await send("CQ CQ DE W7YFR W7YFR K");
    const box = $<HTMLInputElement>('[data-testid="qso-type"]');
    expect(box).not.toBeNull();
    await fill(box!, "w7yfr de");
    return box!;
  }

  it("locks your copy when you start sending", async () => {
    await copyAnswer({});
    await key("QRS K");
    await until("the copy to lock", () => $('[data-testid="qso-locked"]') !== null);
    expect($('[data-testid="qso-locked"]')!.textContent).toBe("W7YFR DE");
    expect($$('[data-testid="qso-type"]')).toHaveLength(0);
    await until("the turn to come back", () => yourTurn());
  });

  it("does not lock it for a single stray character", async () => {
    await copyAnswer({});
    // One dit: a click, or the key bumped. Not you sending.
    await key("E");
    await wait(600);
    expect($$('[data-testid="qso-type"]'), "still open").toHaveLength(1);
    expect($('[data-testid="qso-locked"]')).toBeNull();
  });

  it("locks it on the first character of more than one element", async () => {
    await copyAnswer({});
    await key("K");
    await until("the copy to lock", () => $('[data-testid="qso-locked"]') !== null);
    expect($$('[data-testid="qso-type"]')).toHaveLength(0);
  });

  it("pauses on Enter with the line not all copied, and keeps the box open", async () => {
    const box = await copyAnswer({});
    // One character: the answer can be as short as a call, which "w7yfr de"
    // would copy in full.
    await fill(box, lastSent().slice(0, 1).toLowerCase());
    box.focus();
    await press("Enter");
    expect($$('[data-testid="qso-type"]'), "still open").toHaveLength(1);
    await until("the pause", () => state() === "paused");
    // Enter again goes on, as on the page.
    $<HTMLInputElement>('[data-testid="qso-type"]')!.focus();
    await press("Enter");
    await until("going on", () => state() !== "paused");
  });

  it("locks it on Enter once every character is copied", async () => {
    const box = await copyAnswer({});
    await fill(box, lastSent().toLowerCase());
    box.focus();
    await press("Enter");
    expect($$('[data-testid="qso-type"]')).toHaveLength(0);
    expect(state(), "not paused").not.toBe("paused");
  });

  it("locks it on Cmd or Ctrl+Enter, and grades it at once when asked", async () => {
    const box = await copyAnswer({ qsoLockedShows: "grade" });
    box.focus();
    await press("Enter", true);
    expect($$('[data-testid="qso-type"]')).toHaveLength(0);
    // Spaces aside: lined up with the station's answer, which varies, your
    // copy can take a column's space between its characters.
    expect(row($(".qsolog .graded")!, "yourcopy").replace(/ /g, "")).toBe("W7YFRDE");
    expect($('[data-testid="qso-stop"]:not(:disabled)'), "Enter did not stop the session").not.toBeNull();

  });

  it("shows only your copy marked, when asked, with a blank for each character left out", async () => {
    await open({ qsoTheirText: "before", qsoLockedShows: "right" });
    await send("CQ CQ DE W7YFR W7YFR K");
    await showTheirs("Copy");
    await send(EXCHANGE);
    // The first two words of the station's line, as it sent them.
    const typed = lastSent().split(" ").slice(0, 2).join(" ");
    const box = $<HTMLInputElement>('[data-testid="qso-type"]')!;
    expect($('[data-testid="mark-legend"]'), "no marks yet").toBeNull();
    await fill(box, typed.toLowerCase());
    box.focus();
    await press("Enter", true);
    const shown = $('[data-testid="qso-right-only"]');
    expect(shown).not.toBeNull();
    expect($('[data-testid="mark-legend"]'), "what the marks mean").not.toBeNull();
    // Your copy as typed: each character right. The rest of the station's
    // line is blanks, each marked missed, so the copy does not look whole.
    // Nothing of the station's characters or the count shows.
    // What shows: the hidden line a screen reader reads is left out.
    const seen = shown!.cloneNode(true) as HTMLElement;
    seen.querySelector('[data-testid="grade-words"]')?.remove();
    expect(seen.textContent!.trimEnd()).toBe(typed);
    expect(shown!.querySelector('[data-testid="grade-words"]')).not.toBeNull();
    expect(shown!.querySelectorAll(".cright")).toHaveLength(typed.replace(/ /g, "").length);
    const missed = [...shown!.querySelectorAll(".cwrong")];
    expect(missed.length).toBeGreaterThan(0);
    expect(missed.every((m) => m.textContent === " "), "missed as blanks").toBe(true);
    expect($(".qsolog .sentcopy"), "the station's line kept back").toBeNull();
    expect($(".qsolog .copied"), "no count").toBeNull();
  });

  it("lets go of your copy once you are sending, so R redoes it, and the station's next line has the cursor", async () => {
    const box = await copyAnswer({ qsoLockCopy: false });
    box.focus();
    const before = theirs().length;
    await key("QRS K");
    await until("the box to let go", () => document.activeElement !== box);
    // The cursor waits just before the box, on its own line, so Tab goes
    // back into it.
    const stop = document.activeElement as HTMLElement;
    expect(stop.dataset.testid).toBe("qso-focus-stop");
    expect(stop.closest("li")).toBe(box.closest("li"));
    expect(stop.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stop.tabIndex).toBe(-1);
    await until("the answer", () => theirs().length > before);
    const now = document.activeElement as HTMLElement;
    expect(now.closest(".qsolog"), "a box in the log has the cursor").not.toBeNull();
    expect(now.tagName).toBe("INPUT");
    await until("the turn to come back", () => yourTurn());
  });

  it("keeps the cursor in a box you went back to yourself, when the station sends", async () => {
    const box = await copyAnswer({ qsoLockCopy: false });
    box.focus();
    const before = theirs().length;
    await key("QRS K");
    await until("the box to let go", () => document.activeElement !== box);
    // Back in, as Tab from where the cursor waits would put you.
    box.focus();
    await until("the answer", () => theirs().length > before);
    await wait(50);
    expect(document.activeElement).toBe(box);
    await until("the turn to come back", () => yourTurn());
  });

  it("leaves your copy open while you send, with Lock off", async () => {
    await copyAnswer({ qsoLockCopy: false });
    const before = theirs().length;
    await key("QRS K");
    await until("the answer", () => theirs().length > before);
    expect($$('[data-testid="qso-type"]').length).toBeGreaterThan(0);
    expect($('[data-testid="qso-locked"]')).toBeNull();
    await until("the turn to come back", () => yourTurn());
  });
});
