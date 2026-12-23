/* The one-key shortcuts: Space, T, N, P, L, Home and End on Send, R on Send,
 * QSO and Echo, and a letter typed anywhere on Copy, which goes into your
 * copy. **One-key shortcuts** in Settings, under System, turns them off. Keys
 * with Option, Alt, Cmd or Ctrl stay, and so do Enter and Esc. */

import { loadPrefs, savePrefs } from "@/io/storage";

/** The one-key shortcuts work. Read at each key, so a change in Settings
 *  holds at once on every page. */
export function oneKeysOn(): boolean {
  return loadPrefs().oneKeys !== false;
}

export function setOneKeys(on: boolean): void {
  savePrefs({ ...loadPrefs(), oneKeys: on });
}
