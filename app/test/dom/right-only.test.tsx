/* Your copy with its marks: where the blanks for what you missed go. */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RightOnly } from "@/ui/Graded";

/** The copy as drawn, with a missed character as "_". */
function drawn(sent: string, typed: string): string {
  const { unmount } = render(<RightOnly sent={sent} typed={typed} testId="marks" />);
  const spans = [...screen.getByTestId("marks").children].filter((el) => !el.classList.contains("visually-hidden"));
  const out = spans.map((el) => (el.classList.contains("cmissed") ? "_" : el.textContent)).join("");
  unmount();
  return out;
}

describe("the blanks for what you missed", () => {
  it("stand apart as a word when you missed the whole word", () => {
    expect(drawn("US IF IT", "US IF")).toBe("US IF __");
    expect(drawn("US OF IT", "US IT")).toBe("US __ IT");
    expect(drawn("US IF IT", "IF IT")).toBe("__ IF IT");
    expect(drawn("US IF IT OF", "US")).toBe("US __ __ __");
  });

  it("do not split a word that shares a letter with the one you missed", () => {
    expect(drawn("US IF IT", "US IT")).toBe("US __ IT");
  });

  it("stay in their word when you missed part of it", () => {
    expect(drawn("US THE IT", "US TH IT")).toBe("US TH_ IT");
    expect(drawn("US THE IT", "US HE IT")).toBe("US _HE IT");
  });

  it("leave the rest as you typed it", () => {
    expect(drawn("US IF IT", "US IF IT")).toBe("US IF IT");
    expect(drawn("US IF", "USIF"), "a ring for the space left out").toBe("US_IF");
    expect(drawn("USIF", "US IF")).toBe("US IF");
  });
});
