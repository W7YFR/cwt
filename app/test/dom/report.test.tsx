/* The report tables and the header scores. */

import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Report } from "@/ui/Report";
import { blankTake } from "@/io/take";
import { defaultSettings, reviewTake } from "@/timing";
import { Scores } from "@/ui/Scores";
import { CLASS_LABEL } from "@/ui/copy";
import { slotIndexAtTime } from "@/render/focus";
import { caseNamed, reviewFrom, CLEAN, SLOPPY } from "../fixture";

/** The cells that play your side and the target side of each deviation. */
const yours = () => [...document.querySelectorAll<HTMLElement>(".play[data-side='you']")];
const target = () => [...document.querySelectorAll<HTMLElement>(".play[data-side='tgt']")];

describe("the report", () => {
  // The full grade, so the classes inside a character are in the table.
  const { review, settings } = reviewFrom(caseNamed(SLOPPY), { ignoreConstruction: false });

  it("lists every graded class with its measured and target figures", () => {
    render(
      <Report
        review={review}
        tolerance={settings.tolerance}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    for (const stat of review.analysis.stats) {
      const cell = screen.getAllByText(CLASS_LABEL[stat.name])[0]!;
      const row = cell.closest("tr")!;
      expect(within(row).getByText(`${stat.meanUnits.toFixed(2)}u`)).toBeInTheDocument();
      expect(within(row).getByText(`${stat.targetUnits.toFixed(2)}u`)).toBeInTheDocument();
      expect(within(row).getByText(String(stat.n))).toBeInTheDocument();
    }
  });

  it("explains what each class means, on the class name itself", () => {
    render(
      <Report
        review={review}
        tolerance={settings.tolerance}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    // The names are only obvious once you know the model: "intra-char gap"
    // reads as the gap BETWEEN characters, which is a different class with a
    // target three times the size.
    const cell = screen.getAllByText(CLASS_LABEL["element-gap"])[0]!;
    const title = document.getElementById(cell.getAttribute("aria-describedby")!)!.textContent!;
    expect(title).toContain("INSIDE");
    expect(title.length).toBeGreaterThan(60);
    expect(cell).toHaveClass("why");
  });

  it("makes both sides of a deviation playable, scoped to its own class", async () => {
    const user = userEvent.setup();
    const played: Array<[string, number, string]> = [];
    render(
      <Report
        review={review}
        tolerance={settings.tolerance}
        showHints
        onPlayDeviation={(side, idx, kind) => played.push([side, idx, kind])}
        onFocus={() => {}}
      />,
    );
    const dev = review.analysis.deviations[0]!;
    const expectedIdx = slotIndexAtTime(review.slots, dev.timeSec);

    await user.click(yours()[0]!);
    await user.click(target()[0]!);

    expect(played).toEqual([
      ["you", expectedIdx, dev.kind],
      ["tgt", expectedIdx, dev.kind],
    ]);
  });

  it("focuses the same row on hover as the one it would play", async () => {
    const user = userEvent.setup();
    const onFocus = vi.fn();
    render(
      <Report
        review={review}
        tolerance={settings.tolerance}
        showHints
        onPlayDeviation={() => {}}
        onFocus={onFocus}
      />,
    );
    const dev = review.analysis.deviations[0]!;
    const idx = slotIndexAtTime(review.slots, dev.timeSec);

    await user.hover(yours()[0]!);
    expect(onFocus).toHaveBeenLastCalledWith({ side: "you", idx, kind: dev.kind });
    await user.unhover(yours()[0]!);
    expect(onFocus).toHaveBeenLastCalledWith(null);

    // Hovering the target cell lights the OTHER track, which is the whole
    // point of having two separate cells.
    await user.hover(target()[0]!);
    expect(onFocus).toHaveBeenLastCalledWith({ side: "tgt", idx, kind: dev.kind });
  });

  it("gives credit, and a next step, when there is nothing to fix", () => {
    const { review: clean, settings: cleanSettings } = reviewFrom(caseNamed(CLEAN), {
      tolerance: 0.6,
    });
    render(
      <Report
        review={clean}
        tolerance={cleanSettings.tolerance}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    // Not just "no deviations": an empty table is the best result the tool can
    // report, and it should read like one and say what to try next.
    expect(screen.getByText(/clean sending/i)).toBeInTheDocument();
    expect(screen.getByText(/tighter tolerance|higher speed/i)).toBeInTheDocument();
  });

  it("shows the accuracy diff only when there is an intended message", () => {
    const { review: withText } = reviewFrom(caseNamed(SLOPPY));
    const { rerender } = render(
      <Report
        review={withText}
        tolerance={0.3}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    expect(screen.getByText(/Accuracy vs intended text/)).toBeInTheDocument();

    const { review: noText } = reviewFrom(caseNamed(SLOPPY), { expected: "" });
    rerender(
      <Report
        review={noText}
        tolerance={0.3}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    // Grading a decode against itself is a meaningless 100%, so the panel is
    // absent rather than showing a perfect score nobody earned.
    expect(screen.queryByText(/Accuracy vs intended text/)).not.toBeInTheDocument();
  });

  describe("with nothing recorded yet", () => {
    /* Two different nothings, and they want different sentences. With a
       message there is a target on screen to work against; without one there
       is an empty chart, and "the target above is what you are about to send"
       would be pointing at nothing. */
    const blank = (expected: string) => {
      const take = blankTake({ expected: expected || null, charWpm: 15, farnsworthWpm: 15 });
      return reviewTake(take, defaultSettings(take));
    };
    const show = (expected: string) =>
      render(
        <Report
          review={blank(expected)}
          tolerance={0.3}
          showHints
          onPlayDeviation={() => {}}
          onFocus={() => {}}
        />,
      );

    it("says what to do next instead of printing empty tables", () => {
      show("CQ DE W7YFR");
      expect(screen.getByTestId("report-blank").dataset.target).toBe("true");
      // And none of the grading furniture, which would be tables of nothing.
      expect(screen.queryByText(/Element & spacing/)).toBeNull();
      expect(screen.queryByText(/Accuracy vs intended text/)).toBeNull();
    });

    it("asks for a message when there is not one, rather than pointing at nothing", () => {
      show("");
      expect(screen.getByTestId("report-blank").dataset.target).toBe("false");
    });
  });

  it("shows both texts whole, not only where they parted company", () => {
    /* The diff marks up the differences and never shows either text entire,
       and "3 sub · 1 extra" means very little until you can see what was asked
       for and what came back. */
    const { review } = reviewFrom(caseNamed(SLOPPY));
    render(
      <Report
        review={review}
        tolerance={0.3}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    const c = review.comparison!;
    expect(screen.getByTestId("intended-text").textContent).toBe(c.expected);
    expect(screen.getByTestId("decoded-text").textContent).toBe(c.decoded);
  });

  it("counts the rests it left out of the grade", () => {
    const { review: rested } = reviewFrom(caseNamed(SLOPPY), { collapseRests: true });
    if (rested.analysis.nPauses === 0) return;
    render(
      <Report
        review={rested}
        tolerance={0.3}
        showHints
        onPlayDeviation={() => {}}
        onFocus={() => {}}
      />,
    );
    expect(screen.getByText(/pause/)).toBeInTheDocument();
  });
});

describe("the scores", () => {
  it("shows consistency, speed and tone, and accuracy only when earned", () => {
    const { review, settings, take } = reviewFrom(caseNamed(SLOPPY));
    const { rerender, container } = render(
      <Scores review={review} settings={settings} take={take} />,
    );
    expect(screen.getByTestId("score-consistent")).toBeInTheDocument();
    expect(screen.getByTestId("score-accurate")).toBeInTheDocument();
    // The speeds and the tone, each a figure of its own under the scores.
    expect(container.querySelectorAll(".scoredetail .score").length).toBeGreaterThanOrEqual(3);

    const { review: bare, settings: bareSettings } = reviewFrom(caseNamed(SLOPPY), {
      expected: "",
    });
    rerender(<Scores review={bare} settings={bareSettings} take={take} />);
    expect(screen.queryByTestId("score-accurate")).not.toBeInTheDocument();
  });

  it("grades the headline consistency figure by how good it is", () => {
    const { review, settings, take } = reviewFrom(caseNamed(CLEAN), { tolerance: 0.6 });
    const { container } = render(
      <Scores review={review} settings={settings} take={take} />,
    );
    const consistent = container.querySelector("[data-testid='score-consistent']")!;
    // A machine keyer inside a generous tolerance had better read green.
    expect(consistent.className).toContain("ok");
  });
});
