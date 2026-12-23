/* The look: the theme and contrast picked, or the system's, on the page. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPrefs, resetSettings, savePrefs } from "@/io/storage";
import {
  LOOK_EVENT, applyLook, applyPalette, backToMyColors, clearColors, colorVars, contrastRatio, freeName, keepColors, loadColorsBefore,
  loadPalettes, removePalette, sameColors, savePalette, setColor, setCustomColors, setLook, takeColors, toHex,
} from "@/ui/look";

const root = document.documentElement;

/** The system asks for more contrast, or not. */
function systemContrast(more: boolean): void {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: more && q.includes("prefers-contrast: more"),
    addEventListener() {},
    removeEventListener() {},
  }));
}

afterEach(() => {
  localStorage.clear();
  delete root.dataset.theme;
  delete root.dataset.contrast;
  root.removeAttribute("style");
  vi.unstubAllGlobals();
});

describe("the look", () => {
  it("follows the system until one is picked", () => {
    systemContrast(false);
    applyLook();
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.contrast).toBeUndefined();
    systemContrast(true);
    applyLook();
    expect(root.dataset.contrast).toBe("high");
  });

  it("puts a pick on the page, saved, over the system's", () => {
    systemContrast(true);
    setLook({ theme: "light", contrast: "standard" });
    expect(root.dataset.theme).toBe("light");
    expect(root.dataset.contrast).toBeUndefined();
    expect(loadPrefs()).toMatchObject({ theme: "light", contrast: "standard" });
    setLook({ contrast: "high" });
    expect(root.dataset.contrast).toBe("high");
    expect(loadPrefs().theme, "the theme stays").toBe("light");
  });

  it("goes back to the system's on System", () => {
    systemContrast(false);
    setLook({ theme: "dark", contrast: "high" });
    setLook({ theme: undefined, contrast: undefined });
    expect(root.dataset.theme).toBeUndefined();
    expect(root.dataset.contrast).toBeUndefined();
    expect(loadPrefs()).not.toHaveProperty("theme");
    expect(loadPrefs()).not.toHaveProperty("contrast");
  });

  it("tells the chart each time it changes", () => {
    systemContrast(false);
    const heard = vi.fn();
    window.addEventListener(LOOK_EVENT, heard);
    setLook({ theme: "light" });
    window.removeEventListener(LOOK_EVENT, heard);
    expect(heard).toHaveBeenCalledOnce();
  });

  it("is kept by Reset settings", () => {
    savePrefs({ theme: "light", contrast: "high", noiseDb: -20 });
    resetSettings();
    expect(loadPrefs()).toEqual({ theme: "light", contrast: "high" });
  });
});

describe("custom colors", () => {
  it("puts the picks on the page only while turned on, and keeps them when off", () => {
    systemContrast(false);
    setColor("bad", "#FF0000");
    expect(root.style.getPropertyValue("--bad"), "off at first").toBe("");
    setCustomColors(true);
    expect(root.style.getPropertyValue("--bad")).toBe("#ff0000");
    setCustomColors(false);
    expect(root.style.getPropertyValue("--bad")).toBe("");
    expect(loadPrefs().colors).toEqual({ bad: "#ff0000" });
  });

  it("takes the theme's color again on a reset, one or all", () => {
    systemContrast(false);
    setCustomColors(true);
    setColor("ok", "#00ff00");
    setColor("bad", "#ff0000");
    setColor("ok", undefined);
    expect(root.style.getPropertyValue("--ok")).toBe("");
    expect(loadPrefs().colors).toEqual({ bad: "#ff0000" });
    clearColors();
    expect(root.style.getPropertyValue("--bad")).toBe("");
    expect(loadPrefs()).not.toHaveProperty("colors");
  });

  it("works out the band and the text on a blue button from the picks", () => {
    expect(colorVars({ warn: "#123456" })["--warn-band"]).toBe("#123456");
    expect(colorVars({ you: "#ffcc00" })["--on-you"], "dark text on yellow").toBe("#000000");
    expect(colorVars({ you: "#002266" })["--on-you"], "light text on navy").toBe("#ffffff");
    expect(colorVars({})).toEqual({});
  });

  it("measures contrast as WCAG does", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#abcdef", "#abcdef")).toBe(1);
  });

  it("reads a computed color as #rrggbb", () => {
    expect(toHex("rgb(255, 0, 16)")).toBe("#ff0010");
    expect(toHex("rgba(1, 2, 3, 0.5)")).toBe("#010203");
    expect(toHex("color(srgb 1 0 0)")).toBeUndefined();
  });

  it("is kept by Reset settings, and drops a token it does not know", () => {
    savePrefs({ customColors: true, colors: { bad: "#ff0000" }, noiseDb: -20 });
    resetSettings();
    expect(loadPrefs()).toEqual({ customColors: true, colors: { bad: "#ff0000" } });
    localStorage.setItem("cwt:prefs", JSON.stringify({ colors: { nope: "#ff0000" } }));
    expect(loadPrefs()).not.toHaveProperty("colors");
  });
});

describe("saved colors and colors from a link", () => {
  const ocean = { bg: "#0d1b2a", you: "#7bdff2" };

  it("saves, replaces, uses and removes a set by name", () => {
    savePalette("Ocean", ocean);
    savePalette("Ocean", { bg: "#000000" });
    expect(loadPalettes(), "one per name").toEqual([{ name: "Ocean", colors: { bg: "#000000" } }]);
    expect(freeName("Ocean")).toBe("Ocean 2");
    applyPalette("Ocean");
    expect(loadPrefs()).toMatchObject({ customColors: true, colors: { bg: "#000000" } });
    expect(root.style.getPropertyValue("--bg")).toBe("#000000");
    removePalette("Ocean");
    expect(loadPrefs()).not.toHaveProperty("palettes");
  });

  it("keeps your colors under a link's, and goes back to them", () => {
    setColor("bad", "#ff0000");
    takeColors(ocean);
    takeColors({ ok: "#00ff00" });
    expect(loadPrefs()).toMatchObject({ customColors: true, colors: { ok: "#00ff00" } });
    backToMyColors();
    expect(loadPrefs().colors, "yours, from before the first link").toEqual({ bad: "#ff0000" });
    expect(loadPrefs(), "Custom colors was off").not.toHaveProperty("customColors");
    expect(loadColorsBefore()).toBeNull();
  });

  it("forgets the way back when you keep a link's colors", () => {
    takeColors(ocean);
    keepColors();
    expect(loadColorsBefore()).toBeNull();
    expect(loadPrefs().colors).toEqual(ocean);
  });

  it("tells two sets apart by every color", () => {
    expect(sameColors(ocean, { ...ocean })).toBe(true);
    expect(sameColors(ocean, { bg: "#0d1b2a" })).toBe(false);
  });
});
