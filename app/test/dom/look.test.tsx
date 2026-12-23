/* The look: the theme and contrast picked, or the system's, on the page. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPrefs, resetSettings, savePrefs } from "@/io/storage";
import { LOOK_EVENT, applyLook, setLook } from "@/ui/look";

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
