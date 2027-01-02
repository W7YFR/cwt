/* Using shared settings, and going back: the storage side of share links.
 * The settings themselves, and their encoding, are in `share.ts`.
 *
 * Before a link's settings are used, your values of the fields they write
 * are kept, with the page you were on. Back to my settings writes them back.
 * A second link used meanwhile adds what it writes to the same copy, so the
 * copy stays your own settings. Keep these settings forgets the copy. See
 * docs/share-links.md.
 */

import { applyShared, fieldsOf, type LinkTitle, type Shared } from "./share";
import { loadPrefs, savePrefs, type Prefs } from "./storage";

const BEFORE_KEY = "cwt:share-before";

/** Your settings before a link's were used. */
export interface Before {
  page: NonNullable<Prefs["page"]>;
  /** The fields a link wrote. Those absent from `prefs` were at default. */
  fields: (keyof Prefs)[];
  prefs: Partial<Prefs>;
  /** What the link in use is for, when it says. */
  link?: LinkTitle;
}

export function loadBefore(): Before | null {
  try {
    const raw = localStorage.getItem(BEFORE_KEY);
    if (!raw) return null;
    const b = JSON.parse(raw) as Before;
    if (typeof b !== "object" || b === null || typeof b.page !== "string" || !Array.isArray(b.fields) || typeof b.prefs !== "object") {
      return null;
    }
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

const titleOf = ({ title, subtitle }: LinkTitle): LinkTitle => ({ ...(title ? { title } : {}), ...(subtitle ? { subtitle } : {}) });

/** A link whose settings are in use already: what it is for is the newer.
 *  False with no settings of yours kept. */
export function retitle(title: LinkTitle): boolean {
  const before = loadBefore();
  if (before) saveBefore({ ...before, link: titleOf(title) });
  return before !== null;
}

/** Use `shared`, keeping your settings first. */
export function takeShared(shared: Shared): void {
  const prefs = loadPrefs();
  const before = loadBefore() ?? { page: prefs.page ?? "practice", fields: [], prefs: {} };
  for (const k of fieldsOf(shared)) {
    if (before.fields.includes(k)) continue;
    before.fields.push(k);
    if (prefs[k] !== undefined) (before.prefs as Record<string, unknown>)[k] = prefs[k];
  }
  saveBefore({ ...before, link: titleOf(shared) });
  savePrefs(applyShared(prefs, shared));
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

/** Keep the link's settings: the way back goes. */
export function keepShared(): void {
  saveBefore(null);
}
