/* The key that takes a page's keys into a box: Cmd on a Mac, Ctrl
 * elsewhere. */

export const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Its name, as a key on screen shows it. */
export const MOD = MAC ? "⌘" : "Ctrl";

/** Whether `ev` comes with that key held, and no other. */
export const modOf = (ev: { metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean =>
  (MAC ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey) && !ev.altKey;

/** The key that plays the selected letter or word with L or W: Option on a
 *  Mac, Alt elsewhere. Its name, as a key on screen shows it. */
export const ALT = MAC ? "⌥" : "Alt";

/** Whether `ev` comes with Option or Alt held, and no other modifier. */
export const altOf = (ev: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): boolean =>
  ev.altKey && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey;

/** Controls with an Enter of their own: a button presses, a link follows, a
 *  select opens. With one of these focused, a page's or a dialog's Enter
 *  leaves the key to it. A text box has none, and keeps the page's Enter. */
const ENTER_OWNERS =
  'button, a[href], select, summary, input[type="button"], input[type="submit"], input[type="reset"], ' +
  '[role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"]';

export function ownsEnter(el: EventTarget | null): boolean {
  return el instanceof Element && el.matches(ENTER_OWNERS);
}
