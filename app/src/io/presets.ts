/* Using a preset, and going back: the storage side of share links and saved
 * presets. The presets themselves, and their encoding, are in `share.ts`.
 *
 * Before a preset is used, your values of the fields it writes are kept, with
 * the page you were on. Back to my settings writes them back. A second preset
 * used meanwhile adds what it writes to the same copy, so the copy stays your
 * own settings. See docs/share-links.md.
 */

import { applyPreset, fieldsOf, type Preset } from "./share";
import { loadPrefs, savePrefs, type Prefs, type SavedPreset } from "./storage";

const BEFORE_KEY = "cwt:preset-before";

/** Your settings before a preset was used. */
export interface Before {
  page: NonNullable<Prefs["page"]>;
  /** The fields a preset wrote. Those absent from `prefs` were at default. */
  fields: (keyof Prefs)[];
  prefs: Partial<Prefs>;
  /** The preset in use, by name. Null for one from a link. */
  name: string | null;
}

export function loadBefore(): Before | null {
  try {
    const raw = localStorage.getItem(BEFORE_KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as Before;
    if (typeof b !== "object" || b === null || !Array.isArray(b.fields) || typeof b.prefs !== "object") return null;
    return b;
  } catch {
    return null;
  }
}

function saveBefore(before: Before | null): void {
  try {
    if (before) localStorage.setItem(BEFORE_KEY, JSON.stringify(before));
    else localStorage.removeItem(BEFORE_KEY);
  } catch {
    /* no local storage: no way back, as with no settings kept */
  }
}

/** Use `preset`, named `name` (null for a link), keeping your settings first. */
export function choosePreset(preset: Preset, name: string | null): void {
  const prefs = loadPrefs();
  const before = loadBefore() ?? { page: prefs.page ?? "practice", fields: [], prefs: {}, name };
  for (const k of fieldsOf(preset)) {
    if (before.fields.includes(k)) continue;
    before.fields.push(k);
    if (prefs[k] !== undefined) (before.prefs as Record<string, unknown>)[k] = prefs[k];
  }
  saveBefore({ ...before, name });
  savePrefs(applyPreset(prefs, preset));
}

/** Back to your settings: the kept fields written back, and your page. */
export function backToMine(): void {
  const before = loadBefore();
  if (!before) return;
  const prefs: Prefs = { ...loadPrefs() };
  for (const k of before.fields) delete prefs[k];
  savePrefs({ ...prefs, ...before.prefs, page: before.page });
  saveBefore(null);
}

/** Keep the preset in use: the way back goes. */
export function keepPreset(): void {
  saveBefore(null);
}

/* ---- your presets ------------------------------------------------------- */

export function loadPresets(): SavedPreset[] {
  return loadPrefs().presets ?? [];
}

/** Save `preset` (encoded) as `name`. A name you already have is replaced. */
export function savePreset(name: string, preset: string): void {
  const presets = loadPresets();
  const same = presets.find((s) => s.name.toLowerCase() === name.toLowerCase());
  const next = same
    ? presets.map((s) => (s === same ? { ...s, name, preset } : s))
    : [...presets, { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, preset }];
  savePrefs({ ...loadPrefs(), presets: next });
}

export function deletePreset(id: string): void {
  savePrefs({ ...loadPrefs(), presets: loadPresets().filter((s) => s.id !== id) });
}
