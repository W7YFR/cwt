/* Custom colors in Settings: the pickers, Make colors, My colors and its
 * links, and a colors link opened, used and undone. */

import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SystemSettings } from "@/ui/Settings";
import { ColorsBanner, ColorsConfirm, openColorsLink } from "@/ui/Share";
import { COLOR_TOKENS, loadPrefs, savePrefs } from "@/io/storage";
import { colorsInQuery, decodeColors, encodeColors } from "@/io/share";
import { loadColorsBefore } from "@/ui/look";

const root = document.documentElement;
const settle = () => act(async () => {});
const picker = (token: string) => document.getElementById(`color-${token}`) as HTMLInputElement;
const choices = (id: string) => [...document.querySelectorAll<HTMLButtonElement>(`[data-testid="${id}"] button`)];

afterEach(() => {
  localStorage.clear();
  root.removeAttribute("style");
  history.replaceState(null, "", "/");
});

describe("Custom colors", () => {
  it("shows the pickers and bars Theme and Contrast while on", async () => {
    const user = userEvent.setup();
    render(<SystemSettings />);
    await settle();
    expect(document.querySelector('[data-panel="colors"]')).toBeNull();
    expect(choices("theme").every((b) => !b.disabled)).toBe(true);
    await user.click(document.getElementById("custom-colors")!);
    expect(loadPrefs().customColors).toBe(true);
    expect(document.querySelector('[data-panel="colors"]')).not.toBeNull();
    expect(choices("theme").every((b) => b.disabled)).toBe(true);
    expect(choices("contrast").every((b) => b.disabled)).toBe(true);
    await user.click(document.getElementById("custom-colors")!);
    expect(document.querySelector('[data-panel="colors"]')).toBeNull();
    expect(choices("contrast").every((b) => !b.disabled)).toBe(true);
  });

  it("saves a pick, puts it on the page, and takes the theme's back on Reset", async () => {
    const user = userEvent.setup();
    savePrefs({ customColors: true });
    render(<SystemSettings />);
    await settle();
    fireEvent.input(picker("bad"), { target: { value: "#ff0000" } });
    expect(loadPrefs().colors).toEqual({ bad: "#ff0000" });
    expect(root.style.getPropertyValue("--bad")).toBe("#ff0000");
    const reset = document.querySelector<HTMLButtonElement>('[data-color="bad"] .colorreset')!;
    expect(reset.disabled).toBe(false);
    await user.click(reset);
    expect(loadPrefs()).not.toHaveProperty("colors");
    expect(root.style.getPropertyValue("--bad")).toBe("");
  });

  it("makes every color from one, and asks first over picks that are not saved", async () => {
    const user = userEvent.setup();
    savePrefs({ customColors: true, colors: { bad: "#ff0000" } });
    render(<SystemSettings />);
    await settle();
    fireEvent.input(picker("seed"), { target: { value: "#ff8800" } });
    await user.click(screen.getByTestId("make-colors"));
    await user.click(screen.getByTestId("replace-colors-cancel"));
    expect(loadPrefs().colors, "kept on Cancel").toEqual({ bad: "#ff0000" });
    await user.click(screen.getByTestId("make-colors"));
    await user.click(screen.getByTestId("replace-colors-confirm"));
    expect(Object.keys(loadPrefs().colors ?? {}).sort()).toEqual([...COLOR_TOKENS].sort());
    expect(loadPrefs().colors?.you).toBe("#ff8800");
  });

  it("makes colors without asking when the picks are saved", async () => {
    const user = userEvent.setup();
    const red = { bad: "#ff0000" };
    savePrefs({ customColors: true, colors: red, palettes: [{ name: "Red", colors: red }] });
    render(<SystemSettings />);
    await settle();
    await user.click(screen.getByTestId("make-colors"));
    expect(screen.queryByTestId("replace-colors-dialog")).toBeNull();
    expect(Object.keys(loadPrefs().colors ?? {})).toHaveLength(COLOR_TOKENS.length);
  });
});

describe("My colors", () => {
  it("saves the picks by name, then uses and removes the set", async () => {
    const user = userEvent.setup();
    savePrefs({ customColors: true });
    render(<SystemSettings />);
    await settle();
    expect((screen.getByTestId("palette-save") as HTMLButtonElement).disabled, "nothing picked").toBe(true);
    fireEvent.input(picker("ok"), { target: { value: "#00ff00" } });
    await user.type(screen.getByTestId("palette-name"), "Green{Enter}");
    expect(loadPrefs().palettes).toEqual([{ name: "Green", colors: { ok: "#00ff00" } }]);
    expect(screen.getByTestId("palette-row").dataset.inUse).toBe("true");
    fireEvent.input(picker("ok"), { target: { value: "#0000ff" } });
    expect(screen.getByTestId("palette-row").dataset.inUse).toBe("false");
    await user.click(screen.getByTestId("palette-use"));
    expect(loadPrefs().colors).toEqual({ ok: "#00ff00" });
    await user.click(screen.getByTestId("palette-remove"));
    expect(loadPrefs()).not.toHaveProperty("palettes");
    expect(screen.queryByTestId("palette-row")).toBeNull();
  });

  it("shares a saved set as a link to its colors and name", async () => {
    const user = userEvent.setup();
    savePrefs({ customColors: true, palettes: [{ name: "Ocean", colors: { bg: "#0d1b2a" } }] });
    render(<SystemSettings />);
    await settle();
    await user.click(screen.getByTestId("palette-share"));
    const link = (screen.getByTestId("share-link") as HTMLTextAreaElement).value;
    const data = colorsInQuery(new URL(link).search)!;
    expect(decodeColors(data)?.shared).toEqual({ name: "Ocean", colors: { bg: "#0d1b2a" } });
  });
});

describe("a colors link", () => {
  const ocean = { bg: "#0d1b2a", you: "#7bdff2" };
  const arrive = () => history.replaceState(null, "", `/?q=1&colors=${encodeColors({ name: "Ocean", colors: ocean })}#top`);

  it("is read once and taken off the address", () => {
    arrive();
    expect(openColorsLink()?.shared).toEqual({ name: "Ocean", colors: ocean });
    expect(window.location.search).toBe("?q=1");
    expect(window.location.hash).toBe("#top");
    expect(openColorsLink()).toBeNull();
  });

  it("asks nothing when its colors are in use already", () => {
    savePrefs({ customColors: true, colors: ocean });
    arrive();
    expect(openColorsLink()).toBeNull();
  });

  it("saves its colors under its name, and keeps the name free", async () => {
    const user = userEvent.setup();
    savePrefs({ palettes: [{ name: "Ocean", colors: { bg: "#000000" } }] });
    arrive();
    render(<ColorsConfirm link={openColorsLink()!} onClose={() => {}} />);
    await user.click(screen.getByTestId("colors-save"));
    expect(loadPrefs().palettes?.map((p) => p.name)).toEqual(["Ocean", "Ocean 2"]);
    expect((screen.getByTestId("colors-save") as HTMLButtonElement).disabled).toBe(true);
    expect(loadPrefs(), "saving does not use them").not.toHaveProperty("colors");
  });

  it("uses its colors over yours, and the banner takes you back", async () => {
    const user = userEvent.setup();
    savePrefs({ colors: { bad: "#ff0000" } });
    arrive();
    let closed = false;
    render(
      <>
        <ColorsBanner />
        <ColorsConfirm link={openColorsLink()!} onClose={() => (closed = true)} />
      </>,
    );
    expect(screen.queryByTestId("colors-banner")).toBeNull();
    await user.click(screen.getByTestId("colors-use"));
    expect(closed).toBe(true);
    expect(loadPrefs()).toMatchObject({ customColors: true, colors: ocean });
    expect(root.style.getPropertyValue("--bg")).toBe("#0d1b2a");
    await user.click(screen.getByTestId("colors-back"));
    expect(loadPrefs().colors).toEqual({ bad: "#ff0000" });
    expect(loadPrefs()).not.toHaveProperty("customColors");
    expect(screen.queryByTestId("colors-banner")).toBeNull();
  });

  it("keeps a link's colors on Keep these colors", async () => {
    const user = userEvent.setup();
    arrive();
    render(
      <>
        <ColorsBanner />
        <ColorsConfirm link={openColorsLink()!} onClose={() => {}} />
      </>,
    );
    await user.click(screen.getByTestId("colors-use"));
    await user.click(screen.getByTestId("colors-keep-these"));
    expect(loadColorsBefore()).toBeNull();
    expect(loadPrefs().colors).toEqual(ocean);
    expect(screen.queryByTestId("colors-banner")).toBeNull();
  });
});
