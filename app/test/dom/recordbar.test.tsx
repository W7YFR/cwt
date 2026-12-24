/* The bar above the chart.
 *
 * Narrow on purpose: what a session does lives in `session.test.tsx`, and what
 * the chart draws lives in the pure tier. What is left here is which controls
 * the bar itself carries — and, since Drop moved down to the scores, that the
 * two it keeps are the two that are about the whole session rather than about
 * one attempt in it.
 */

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DRILLS } from "@/drills";
import { saveOpenDrillGroups } from "@/io/storage";
import { ModeSwitch, RecordBar } from "@/ui/Record";
import { MoreMenu, OpenFileItem } from "@/ui/Toolbar";
import { OPEN_FILE_CLOSED } from "@/ui/copy";
import { modeOf, modePatch } from "@/ui/mode";
import type { RecorderHandle } from "@/ui/useRecorder";
import { keepLook, lastLook } from "@/ui/useMicAccess";

const IDLE: RecorderHandle = {
  devices: [],
  probing: false,
  needAccess: false,
  blocked: false,
  grantAccess: async () => {},
  recorder: null,
  elapsed: 0,
  level: 0,
  busy: false,
  keyed: false,
  start: async () => {},
  restart: () => {},
  finish: async () => {},
  discard: async () => {},
};

function bar(over: Partial<React.ComponentProps<typeof RecordBar>> = {}) {
  return render(
    <RecordBar
      rec={IDLE}
      appliesToTake
      leadLeft={null}
      onClear={() => {}}
      {...over}
    />,
  );
}

/* The one button on this bar that needs a microphone, and the three things it
   can mean. The split between asking and recording is in what the click does,
   and the landing screen no longer asks first — so this is where a first
   visit meets the question. */
describe("the record button and the state of the microphone", () => {
  it("records, once there is a microphone to record from", () => {
    const start = vi.fn();
    bar({ rec: { ...IDLE, start } });
    const button = screen.getByTestId("record-another");
    expect(button).toBeEnabled();
    button.click();
    expect(start).toHaveBeenCalled();
  });

  it("asks for access first rather than recording blind", () => {
    const start = vi.fn();
    const grantAccess = vi.fn();
    bar({ rec: { ...IDLE, needAccess: true, start, grantAccess } });
    const button = screen.getByTestId("record-another");
    // Live, because there is something useful behind it.
    expect(button).toBeEnabled();
    // No dot: a red dot promises a recording.
    expect(button.getAttribute("data-look")).toBe("ask");
    expect(button.querySelector(".recdot")).toBeNull();
    button.click();
    /* The whole point: a take started here would come from whatever the
       default input happens to be, chosen by nobody. */
    expect(grantAccess).toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("is barred, and says why, when the browser has blocked the microphone", () => {
    const start = vi.fn();
    const grantAccess = vi.fn();
    bar({ rec: { ...IDLE, blocked: true, start, grantAccess } });
    const button = screen.getByTestId("record-another");
    /* Nothing on the page can lift a block, so a live button would open a
       prompt the browser never shows and read as broken. */
    expect(button).toBeDisabled();
    expect(button.getAttribute("data-look")).toBe("barred");
    button.click();
    expect(start).not.toHaveBeenCalled();
    expect(grantAccess).not.toHaveBeenCalled();
  });

  it("shows its last look until the page knows, and ignores a click", () => {
    keepLook("go");
    const start = vi.fn();
    const grantAccess = vi.fn();
    const view = bar({ rec: { ...IDLE, probing: true, start, grantAccess } });
    const button = screen.getByTestId("record-another");
    // At full look, so a load does not flash a turned-off button.
    expect(button).toBeEnabled();
    expect(button.getAttribute("data-look")).toBe("go");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    button.click();
    expect(start).not.toHaveBeenCalled();
    expect(grantAccess).not.toHaveBeenCalled();
    // The page knows: the look it settles on is the next load's first look.
    view.rerender(<RecordBar rec={{ ...IDLE, needAccess: true }} appliesToTake leadLeft={null} onClear={() => {}} />);
    expect(button.getAttribute("data-look")).toBe("ask");
    expect(lastLook()).toBe("ask");
  });
});

describe("the record bar in a session", () => {
  it("offers a new session, which is a different act from clearing", () => {
    /* Clear keeps the message and the speeds and drops the recordings; a new
       session is where those change. Two buttons because they are two
       questions, and the one that throws more away says so in its dialog. */
    const onNewSession = vi.fn();
    bar({ onNewSession });
    screen.getByTestId("new-session-open").click();
    expect(onNewSession).toHaveBeenCalled();
  });

  it("starts a session at a picked drill", async () => {
    const user = userEvent.setup();
    const onDrill = vi.fn();
    saveOpenDrillGroups([DRILLS[2]!.path[0], DRILLS[2]!.path.join(" › ")]);
    bar({ onDrill });
    await user.click(screen.getByTestId("drill-picker"));
    await user.click(screen.getByTestId(`drill-option-${DRILLS[2]!.id}`));
    expect(onDrill).toHaveBeenCalledWith(DRILLS[2]);
    expect(screen.queryByRole("tree")).toBeNull();
  });

  it("keeps the list's keys from reaching the page's shortcuts", async () => {
    /* R records and T plays the target from anywhere on the page. Typed into
       the list, they are a search. */
    const user = userEvent.setup();
    const onKey = vi.fn();
    document.addEventListener("keydown", onKey);
    bar({ onDrill: () => {} });
    await user.click(screen.getByTestId("drill-picker"));
    await user.keyboard("rt ");
    document.removeEventListener("keydown", onKey);
    expect(onKey).not.toHaveBeenCalled();
  });

  it("keeps clearing the whole session on its own button", () => {
    const onClear = vi.fn();
    bar({ onClear });
    screen.getByTestId("clear-take").click();
    expect(onClear).toHaveBeenCalled();
  });

  it("leaves the setup to the settings panel", () => {
    /* Which microphone and what to correct it by are set once and left alone.
       They live in the panel's Audio group; the bar is for the session. */
    const devices = [
      { deviceId: "a", label: "one" },
      { deviceId: "b", label: "two" },
    ];
    bar({ rec: { ...IDLE, devices } });
    expect(screen.queryByLabelText(/input device|microphone/i)).toBeNull();
    expect(screen.queryByLabelText(/^calibration$/i)).toBeNull();
    expect(screen.queryByTestId("calibrate")).toBeNull();
  });

  it("still says a file is read exactly as recorded", () => {
    bar({ appliesToTake: false, source: "a.wav" });
    expect(screen.getByTestId("calchip")).toHaveTextContent(/read exactly as recorded/i);
  });
});

/* Opening a file, from ⋯ in the toolbar.
 *
 * The drop target is the whole window, but it says nothing about itself until
 * something is being dragged over it. So there is a way in that does not
 * require knowing about dropping.
 */
describe("opening a recording from ⋯", () => {
  const item = (over: Partial<React.ComponentProps<typeof OpenFileItem>> = {}) =>
    render(
      <OpenFileItem
        label="Open a recording…"
        accept=".wav"
        testId="open-file"
        onFile={() => {}}
        {...over}
      />,
    );

  it("offers a way in that does not require knowing about dropping", () => {
    item();
    expect(screen.getByTestId("open-file")).toBeEnabled();
    expect(screen.getByTestId("open-file")).toHaveAccessibleName(/open a recording/i);
  });

  it("closes once the session has something in it, and says why", () => {
    /* A recording carries its own speed and only the attempt that starts a
       session gets to set one, so a file can begin a session but never join
       one. */
    item({ disabled: true, title: OPEN_FILE_CLOSED });
    const open = screen.getByTestId("open-file");
    expect(open).toBeDisabled();
    expect(open.getAttribute("title")).toBe(OPEN_FILE_CLOSED);
  });

  /** Click the item, pick `file` in the dialog it opens. */
  async function pick(file: File) {
    let dialog: HTMLInputElement | null = null;
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
      dialog = this;
    });
    await userEvent.setup().click(screen.getByTestId("open-file"));
    click.mockRestore();
    expect(dialog).not.toBeNull();
    const input = dialog as unknown as HTMLInputElement;
    expect(input.type).toBe("file");
    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  it("hands the file on", async () => {
    const onFile = vi.fn();
    item({ onFile });
    const file = new File(["x"], "take.wav", { type: "audio/wav" });
    await pick(file);
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it("hands the file on after ⋯ closes", async () => {
    /* A click on an item closes ⋯ and unmounts the item. The file arrives
       after that, from the dialog. */
    const onFile = vi.fn();
    render(
      <MoreMenu>
        <OpenFileItem label="Open a recording…" accept=".wav" testId="open-file" onFile={onFile} />
      </MoreMenu>,
    );
    await userEvent.setup().click(screen.getByTestId("more"));
    const file = new File(["x"], "take.wav", { type: "audio/wav" });
    await pick(file);
    expect(screen.queryByTestId("open-file")).toBeNull();
    expect(onFile).toHaveBeenCalledWith(file);
  });
});

/* Record is the page's main action: first, and named. */
describe("the record button", () => {
  it("is the primary action, with its name on it", () => {
    bar();
    const record = screen.getByTestId("record-another");
    expect(record).toHaveClass("primary");
    expect(record.querySelector("[data-icon]")?.getAttribute("data-icon")).toBe("record");
    expect(record).toHaveAccessibleName(/record/i);
  });
});

/* Plain, Paced or Zen, in the Mode chip. One control for one
   choice: the cursor and Zen mode cannot run together, so picking one is the
   whole of the rule. */
describe("the recording mode", () => {
  it("shows the mode in force, and picks another", async () => {
    const user = userEvent.setup();
    const onMode = vi.fn();
    render(<ModeSwitch mode="paced" onMode={onMode} />);
    const group = screen.getByRole("group", { name: /recording mode/i });
    const pressed = [...group.querySelectorAll("button")].filter(
      (b) => b.getAttribute("aria-pressed") === "true",
    );
    expect(pressed.map((b) => b.textContent)).toEqual(["Paced"]);
    await user.click(screen.getByRole("button", { name: "Zen" }));
    expect(onMode).toHaveBeenCalledWith("zen");
  });

  it("is the two settings it has always been", () => {
    expect(modeOf({ zenMode: false, paceCursor: false })).toBe("plain");
    expect(modeOf({ zenMode: false, paceCursor: true })).toBe("paced");
    expect(modeOf({ zenMode: true, paceCursor: false })).toBe("zen");
    // Zen wins over a cursor saved from before the two were one choice.
    expect(modeOf({ zenMode: true, paceCursor: true })).toBe("zen");
    for (const m of ["plain", "paced", "zen"] as const) {
      expect(modeOf(modePatch(m))).toBe(m);
    }
    expect(modePatch("zen")).toEqual({ zenMode: true, paceCursor: false });
  });
});
