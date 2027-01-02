/* Pages draw the shared parts through the kit, never by hand.
 *
 * Each class here belongs to one component in src/ui/kit. A page that writes
 * the class itself draws a copy of the part, and the copy drifts from the
 * kit's. This test finds such a copy. Use the component instead.
 *
 * A page opens a dialog with the kit's Dialog, never with Modal itself.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const UI = resolve(__dirname, "../../src/ui");

/** Each kit class, and the component that draws it. */
const OWNED: Record<string, string> = {
  sheet: "Dialog",
  dialog: "Dialog",
  drawerclose: "CloseButton",
  confirm: "DialogButtons",
  banner: "Banner",
  statrow: "StatRow",
  scorenote: "Stat",
  scorebadge: "Stat",
  qsotop: "StatusHead",
  statusrow: "StatusHead",
  copyhead: "StatusHead",
  marklegend: "MarkLegend",
  lend: "LineEnd",
  lwpm: "LineSpeed",
  lspace: "LineEnd",
  qsoplay: "LineButton",
  panelfield: "Field",
  fieldrow: "FieldHead",
  savedlist: "SavedList",
  savedrow: "SavedRow",
  rowactions: "SavedRow",
  playlist: "PlaylistStrip",
  playcards: "PlaylistStrip",
  playbar: "PlaylistBar",
  playtable: "PlaylistTable",
};

/** A file that may draw a kit class itself, and why. */
const ALLOWED: Record<string, readonly string[]> = {
  // The recording view fills the screen. It is a sheet with no dialog box.
  "ZenMode.tsx": ["sheet"],
};

/** A file that may open Modal itself, and why. */
const MODAL_ALLOWED: Record<string, string> = {
  "Drawer.tsx": "The Settings drawer slides in from the side. It is not a dialog.",
  "ZenMode.tsx": "The recording view fills the screen. It is a sheet with no dialog box.",
};

/** Every class name a file writes in a className string or template. */
function classesIn(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/g)) {
    const text = m[1] ?? m[2] ?? m[3] ?? "";
    // The words of the literal parts: strings in an expression count too.
    for (const s of text.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`|([^"'`]+)/g)) {
      const words = m[1] !== undefined || m[2] !== undefined ? s[0] : (s[1] ?? s[2] ?? s[3] ?? "");
      out.push(...words.replace(/\$\{[^}]*\}/g, " ").split(/\s+/).filter(Boolean));
    }
  }
  return out;
}

const files = readdirSync(UI).filter((f) => f.endsWith(".tsx"));

describe("the kit's classes", () => {
  it("finds the screens", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("are drawn only by the kit", () => {
    const found: string[] = [];
    for (const f of files) {
      const used = new Set(classesIn(readFileSync(resolve(UI, f), "utf8")));
      for (const c of used) {
        if (OWNED[c] && !ALLOWED[f]?.includes(c)) found.push(`${f}: "${c}" is drawn by ${OWNED[c]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("leave Modal to the kit's Dialog", () => {
    const found = files.filter((f) => /<Modal\b/.test(readFileSync(resolve(UI, f), "utf8")) && !MODAL_ALLOWED[f]);
    expect(found).toEqual([]);
  });

  it("finds a class a page writes by hand", () => {
    // Otherwise the test above could pass on a reader that finds nothing.
    expect(classesIn(`<div className="panelsec savedrow">`)).toContain("savedrow");
    expect(classesIn("<span className={`lend ${x ? \"reserve\" : \"\"}`}>")).toContain("lend");
    expect(classesIn(`<p className={bad ? "banner error" : "banner info"}>`)).toContain("banner");
  });
});
