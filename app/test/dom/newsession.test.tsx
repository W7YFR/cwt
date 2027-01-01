/* Starting a session on purpose.
 *
 * The alternative considered was a warning when the intended message changed
 * mid-session. This is better: a warning tells you that you might be doing the
 * wrong thing and then lets you do it anyway, whereas a way to say "new
 * session" is the right thing, named. So what matters here is that it collects
 * everything a session is — one message, one speed, one number of passes —
 * and hands it over in one act. Two acts, strictly: it also offers to open the
 * microphone on the way out, because the click after this dialog is almost
 * always the record button.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DRILLS } from "@/drills";
import { loadOpenDrillGroups, saveCustomDrills, saveOpenDrillGroups, saveUser, EMPTY_USER } from "@/io/storage";
import { normalizeMessage } from "@/morse";
import { NewSession } from "@/ui/NewSession";

function open(over: Partial<React.ComponentProps<typeof NewSession>> = {}) {
  const onStart = vi.fn();
  const onCancel = vi.fn();
  render(
    <NewSession
      expected="CQ DE W7YFR"
      charWpm={20}
      farnsworthWpm={20}
      onStart={onStart}
      onCancel={onCancel}
      {...over}
    />,
  );
  return { onStart, onCancel };
}

/** The message box, by its id: its label may be reworded. */
const text = () => document.getElementById("ns-text") as HTMLTextAreaElement;

describe("starting a new session", () => {
  it("opens on the message, which is why you came", () => {
    open();
    expect(document.activeElement).toBe(text());
  });

  it("hands over the message, both speeds and the pass count together", async () => {
    const user = userEvent.setup();
    const { onStart } = open();
    await user.clear(text());
    await user.type(text(), "paris paris");
    await user.click(screen.getByTestId("start-session"));
    expect(onStart).toHaveBeenCalledWith(
      { expected: "PARIS PARIS", charWpm: 20, farnsworthWpm: 20, times: 1 },
      false,
    );
  });

  it("offers to open the microphone on the same click", async () => {
    /* Saving and then reaching for the record button is two acts for one
       intention, and the second one is the same click every time. The dot
       collects the session and asks for the microphone together — same
       payload, so nothing about what the session IS can differ between the
       two ways out. */
    const user = userEvent.setup();
    const { onStart } = open({ expected: "CQ TEST" });
    await user.click(screen.getByTestId("start-session-recording"));
    expect(onStart).toHaveBeenCalledWith(
      { expected: "CQ TEST", charWpm: 20, farnsworthWpm: 20, times: 1 },
      true,
    );
  });

  it("says which of the two it is, out loud", () => {
    /* One is a dot with no text in it. Screen-reader users get the whole
       choice or they get one button and a mystery. */
    open();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save and record/i })).toBeTruthy();
  });

  it("takes Enter as saving, not as recording", async () => {
    /* Enter is how the speed boxes are left, and opening the microphone is
       not something to do by accident on the way out of a number field. */
    const user = userEvent.setup();
    const { onStart } = open();
    await user.click(screen.getByLabelText(/character speed/i));
    await user.keyboard("{Enter}");
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0]![1]).toBe(false);
  });

  it("leaves Enter on a button to the button: Cancel cancels", async () => {
    const user = userEvent.setup();
    const { onStart, onCancel } = open();
    await user.type(text(), " TEST");
    const cancel = document.querySelector<HTMLButtonElement>('[data-testid="new-session"] .confirm button')!;
    cancel.focus();
    await user.keyboard("{Enter}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("is a modal dialog named by its heading", () => {
    open();
    const dialog = screen.getByTestId("new-session").closest("dialog")!;
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAttribute("aria-labelledby", screen.getByTestId("new-session").querySelector("h2")!.id);
  });

  it("collects how many passes make up an attempt", async () => {
    /* Part of what a session is fixed at, like the speed: a stack whose rows
       are one pass and five passes is not comparable either. It opens at one
       pass, whatever the session before it ran. */
    const user = userEvent.setup();
    const { onStart } = open();
    const box = screen.getByLabelText(/times/i) as HTMLInputElement;
    expect(box.value).toBe("1");
    await user.clear(box);
    await user.type(box, "5");
    await user.click(screen.getByTestId("start-session"));
    expect(onStart.mock.calls[0]![0].times).toBe(5);
  });

  it("hands over a pass count the rest of the app can use as a length", async () => {
    /* Emptying the box leaves nothing under the caret to parse, and a NaN
       reaching the target builder is an empty sheet rather than a short one. */
    const user = userEvent.setup();
    const { onStart } = open();
    const box = screen.getByLabelText(/times/i);
    await user.clear(box);
    await user.type(box, "3");
    await user.clear(box);
    await user.click(screen.getByTestId("start-session"));
    expect(onStart.mock.calls[0]![0].times).toBe(3);
  });

  it("shows the message the way it will be sent", async () => {
    /* Morse has one case, and the message is upper-cased on the way out
       regardless. A box showing something other than what it is about to hand
       over is a small lie, and small lies about the target are the ones that
       cost you a session. */
    const user = userEvent.setup();
    open({ expected: "cq de w7yfr" });
    expect(text().value).toBe("CQ DE W7YFR");
    await user.clear(text());
    await user.type(text(), "paris");
    expect(text().value).toBe("PARIS");
  });

  it("keeps your place while it does it", async () => {
    /* Upper-casing a controlled field writes the value back, which drops the
       caret to the end, so typing anywhere but the end becomes impossible.
       Here because the box has to be wired to the field that handles that and
       not merely upper-case on its own — the two look identical until you
       correct a call sign you already typed. */
    const user = userEvent.setup();
    open({ expected: "CQ W7YFR" });
    await user.type(text(), "de ", {
      initialSelectionStart: 3,
      initialSelectionEnd: 3,
    });
    expect(text().value).toBe("CQ DE W7YFR");
  });

  it("makes one message, with each line break as a break", () => {
    expect(normalizeMessage("  cq  cq\n de   w7yfr \n")).toBe("CQ CQ | DE W7YFR");
    expect(normalizeMessage("cq\r\n\n|de")).toBe("CQ | DE");
    expect(normalizeMessage("")).toBe("");
  });

  it("shows each break in the message as a line, and sends it back as a break", async () => {
    const user = userEvent.setup();
    const { onStart } = open({ expected: "CQ DE K7ABC K | K7ABC DE W7YFR K" });
    expect(text().value).toBe("CQ DE K7ABC K\nK7ABC DE W7YFR K");
    await user.type(text(), "{Enter}tu", { initialSelectionStart: 99, initialSelectionEnd: 99 });
    await user.click(screen.getByTestId("start-session"));
    expect(onStart.mock.calls[0]![0].expected).toBe("CQ DE K7ABC K | K7ABC DE W7YFR K | TU");
  });

  it("keeps the overall speed from exceeding the character speed", async () => {
    /* Clamped rather than refused: a Farnsworth setting left over from the
       session before must not be able to block a start. */
    const user = userEvent.setup();
    const { onStart } = open({ charWpm: 13, farnsworthWpm: 20 });
    await user.click(screen.getByTestId("start-session"));
    expect(onStart.mock.calls[0]![0].farnsworthWpm).toBeLessThanOrEqual(13);
  });

  it("starts nothing when it is dismissed", async () => {
    const user = userEvent.setup();
    const { onStart, onCancel } = open();
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("takes Escape as dismissing it", async () => {
    const user = userEvent.setup();
    const { onStart, onCancel } = open();
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("says what starting one costs", () => {
    /* It throws recordings away, and somebody reaching for it to change the
       speed should find that out before they click rather than after. */
    open();
    const dialog = screen.getByTestId("new-session");
    expect(dialog.textContent).toMatch(/cleared/i);
  });

  it("is a dialog, and says so", () => {
    open();
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog).toHaveAccessibleName(/new session/i);
  });

  describe("inserting a slot", () => {
    const menu = () => screen.getByTestId("insert-slot") as HTMLSelectElement;

    it("adds the slot's value at the cursor", async () => {
      saveUser({ ...EMPTY_USER, callsign: "W7YFR" });
      const user = userEvent.setup();
      open({ expected: "CQ DE  K" });
      text().setSelectionRange(6, 6);
      await user.selectOptions(menu(), "callsign");
      expect(text().value).toBe("CQ DE W7YFR K");
      expect(text().selectionStart).toBe(11);
      expect(menu().value).toBe("");
    });

    it("reads Insert, since the message holds values rather than slots", () => {
      open();
      expect(screen.getByLabelText("Insert")).toBe(menu());
      expect(menu().options[0]!.textContent).toBe("Insert");
    });

    it("will not pick a slot with no value, and says so", () => {
      saveUser({ ...EMPTY_USER, callsign: "W7YFR" });
      open();
      const option = (slot: string) =>
        menu().querySelector(`option[value="${slot}"]`) as HTMLOptionElement;
      expect(option("callsign").disabled).toBe(false);
      expect(option("callsign").textContent).toBe("Callsign · W7YFR");
      expect(option("name").disabled).toBe(true);
      expect(option("name").textContent).toBe("Name · not set");
    });

    it("takes Enter on the menu as a pick, not a start", async () => {
      const user = userEvent.setup();
      const { onStart } = open();
      menu().focus();
      await user.keyboard("{Enter}");
      expect(onStart).not.toHaveBeenCalled();
    });
  });

  describe("picking a drill", () => {
    const drill = DRILLS[1]!;
    beforeEach(() => {
      localStorage.clear();
      saveOpenDrillGroups([
        ...new Set(DRILLS.flatMap((d) => [d.path[0], `${d.path[0]} › ${d.path[1]}`])),
        "Custom",
      ]);
    });

    it("fills the message and hands it over on Save", async () => {
      const user = userEvent.setup();
      const { onStart } = open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId(`drill-option-${drill.id}`));
      expect(text().value).toBe(drill.text);
      expect(document.activeElement).toBe(text());
      expect(screen.queryByRole("tree")).toBeNull();
      await user.click(screen.getByTestId("start-session"));
      expect(onStart.mock.calls[0]![0].expected).toBe(drill.text);
    });

    it("takes Enter in the list as a pick, not a start", async () => {
      const user = userEvent.setup();
      const { onStart } = open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.keyboard("{ArrowDown}{Enter}");
      expect(text().value).toBe(drill.text);
      expect(onStart).not.toHaveBeenCalled();
    });

    it("takes Enter on the button as opening the list, not a start", async () => {
      const user = userEvent.setup();
      const { onStart } = open();
      screen.getByTestId("drill-picker").focus();
      await user.keyboard("{Enter}");
      expect(screen.getByRole("tree")).toBeTruthy();
      expect(onStart).not.toHaveBeenCalled();
    });

    it("takes Escape in the list as closing the list only", async () => {
      const user = userEvent.setup();
      const { onCancel } = open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("tree")).toBeNull();
      expect(onCancel).not.toHaveBeenCalled();
      expect(text().value).toBe("CQ DE W7YFR");
    });

    it("jumps to a drill by its first letters", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.keyboard("be{Enter}");
      expect(text().value).toBe("BENS BEST BENT WIRE/5");
    });

    it("collapses and expands a group from its header", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      const header = screen.getByTestId("drill-group-daily-sending");
      await user.click(header);
      expect(screen.queryByTestId(`drill-option-${drill.id}`)).toBeNull();
      expect(screen.getByRole("treeitem", { name: "Daily Sending" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      await user.click(header);
      expect(screen.getByTestId(`drill-option-${drill.id}`)).toBeTruthy();
    });

    it("collapses with Left and expands with Right", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      // Left from a drill goes to its group; Left again collapses it.
      await user.keyboard("{ArrowLeft}{ArrowLeft}");
      expect(screen.queryByTestId(`drill-option-${drill.id}`)).toBeNull();
      // Enter on a group toggles it rather than starting anything.
      await user.keyboard("{Enter}");
      expect(screen.getByTestId(`drill-option-${drill.id}`)).toBeTruthy();
      await user.keyboard("{ArrowLeft}{ArrowRight}{ArrowRight}{ArrowDown}{Enter}");
      expect(text().value).toBe(drill.text);
    });

    it("moves the focus to the group when the group it is in collapses", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId("drill-group-daily-sending"));
      const tree = screen.getByRole("tree");
      const group = screen.getByRole("treeitem", { name: "Daily Sending" });
      expect(tree.getAttribute("aria-activedescendant")).toBe(group.id);
    });

    it("offers the user's own drills under Custom, filled like the rest", async () => {
      saveUser({ ...EMPTY_USER, callsign: "W7YFR" });
      saveCustomDrills([{ id: "custom/a", text: "CQ DE {callsign} K | {callsign} DE K7ABC" }]);
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      expect(screen.getByTestId("drill-group-custom").textContent).toBe("Custom");
      await user.click(screen.getByTestId("drill-option-custom/a"));
      expect(text().value).toBe("CQ DE W7YFR K\nW7YFR DE K7ABC");
    });

    it("fills a QSO drill from the saved details", async () => {
      saveUser({ ...EMPTY_USER, name: "ROB", qthRegionShort: "OR" });
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId("drill-option-qso/name-qth/1"));
      expect(text().value).toBe("NAME IS ROB ROB <BT> QTH HR OR OR");
    });

    it("shows markup in a saved detail as text, never as elements", async () => {
      const markup = '<IMG SRC=X ONERROR="ALERT(1)">';
      saveUser({ ...EMPTY_USER, name: markup, qthRegionShort: "OR" });
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      const row = screen.getByTestId("drill-option-qso/name-qth/1");
      expect(row.textContent).toContain(markup);
      expect(document.querySelector("img")).toBeNull();
      await user.click(row);
      expect(text().value).toContain(markup);
      expect(document.querySelector("img")).toBeNull();
    });

    it("will not pick a QSO drill whose details are missing, and says which", async () => {
      saveUser({ ...EMPTY_USER, name: "ROB" });
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      const row = screen.getByTestId("drill-option-qso/name-qth/1");
      expect(row).toHaveAttribute("aria-disabled", "true");
      expect(row.textContent).toBe("NAME IS ROB ROB <BT> QTH HR [REGION_SHORT] [REGION_SHORT]");
      expect(document.getElementById(row.getAttribute("aria-describedby")!)!.textContent).toMatch(/Region, short/);
      await user.click(row);
      expect(screen.getByRole("tree")).toBeTruthy();
      expect(text().value).toBe("CQ DE W7YFR");
    });

    it("starts with every group collapsed", async () => {
      localStorage.clear();
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      expect(screen.queryByTestId(`drill-option-${drill.id}`)).toBeNull();
      for (const group of screen.getAllByRole("treeitem", { expanded: false })) {
        expect(group).toHaveAttribute("aria-level", "1");
      }
      expect(screen.queryAllByRole("treeitem", { expanded: true })).toHaveLength(0);
    });

    it("keeps the groups the user opened open the next time", async () => {
      localStorage.clear();
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId("drill-group-pangrams"));
      await user.click(screen.getByTestId("drill-section-pangrams-short"));
      expect(loadOpenDrillGroups()).toEqual(["Pangrams", "Pangrams › Short"]);
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId("drill-picker"));
      expect(screen.getByTestId("drill-option-pangram/short/1")).toBeTruthy();
      expect(screen.getByTestId("drill-section-pangrams-medium")).toBeTruthy();
      expect(screen.queryByTestId("drill-option-pangram/medium/1")).toBeNull();
      expect(screen.queryByTestId(`drill-option-${drill.id}`)).toBeNull();
    });

    it("collapses a section from its header, and Left moves to it from a drill", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      await user.click(screen.getByTestId("drill-section-daily-sending-warm-up"));
      expect(screen.queryByTestId(`drill-option-${drill.id}`)).toBeNull();
      expect(screen.getByRole("treeitem", { name: "Daily Sending › Warm Up" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect(screen.getByTestId("drill-group-daily-sending")).toBeTruthy();
      await user.keyboard("{Enter}");
      expect(screen.getByTestId(`drill-option-${drill.id}`)).toBeTruthy();
      await user.keyboard("{ArrowDown}{ArrowLeft}");
      const section = screen.getByRole("treeitem", { name: "Daily Sending › Warm Up" });
      expect(screen.getByRole("tree").getAttribute("aria-activedescendant")).toBe(section.id);
    });

    describe("at random", () => {
      const pangrams = DRILLS.filter((d) => d.path[0] === "Pangrams");
      afterEach(() => vi.restoreAllMocks());

      it("picks from every drill on Random drill, but none that is missing details", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0.999);
        const user = userEvent.setup();
        open();
        await user.click(screen.getByTestId("drill-picker"));
        await user.click(screen.getByTestId("drill-random"));
        expect(text().value).toBe(pangrams.at(-1)!.text);
      });

      it("picks from one section with its die, and leaves the section as it was", async () => {
        vi.spyOn(Math, "random").mockReturnValue(0);
        const user = userEvent.setup();
        open();
        await user.click(screen.getByTestId("drill-picker"));
        await user.click(screen.getByTestId("drill-random-pangrams-medium"));
        expect(text().value).toBe(pangrams[12]!.text);
        expect(loadOpenDrillGroups()).toContain("Pangrams › Medium");
      });

      it("picks from a group with Shift+Enter on its row", async () => {
        localStorage.clear();
        vi.spyOn(Math, "random").mockReturnValue(0);
        const user = userEvent.setup();
        open();
        await user.click(screen.getByTestId("drill-picker"));
        await user.keyboard("{Shift>}{Enter}{/Shift}");
        expect(text().value).toBe(DRILLS[0]!.text);
      });

      it("turns a die off when no drill under it can be picked", async () => {
        const user = userEvent.setup();
        open();
        await user.click(screen.getByTestId("drill-picker"));
        expect(screen.getByTestId("drill-random-qso")).toBeDisabled();
        expect(screen.getByTestId("drill-random-pangrams")).toBeEnabled();
      });
    });

    it("groups the options under their section", async () => {
      const user = userEvent.setup();
      open();
      await user.click(screen.getByTestId("drill-picker"));
      const warm = screen.getByRole("treeitem", { name: "Daily Sending › Warm Up" });
      const inSection = DRILLS.filter((d) => d.path[0] === "Daily Sending" && d.path[1] === "Warm Up");
      expect(warm.querySelectorAll('[role="treeitem"]').length).toBe(inSection.length);
    });
  });
});
