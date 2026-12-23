/* The one modal every drawer, dialog and sheet is drawn in.
 *
 * A native <dialog>, opened with showModal(). The browser then keeps focus
 * inside it and makes the page behind it inert. Esc closes it, and focus
 * goes back to what had it when it opened. The <dialog> draws nothing of its
 * own (see `dialog.modal` in base.css): what shows is what it holds, a
 * `.sheet` or a `.drawerwrap`, as before.
 *
 * On the body, so nothing on the page can confine it. A modal opened over
 * another, as Reset over Settings, is on top of it: the browser keeps them
 * in the order they opened, and Esc closes the top one.
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export function Modal({
  onClose,
  label,
  labelledBy,
  testId,
  pageKeys = false,
  leaving = false,
  children,
}: {
  /** Esc, or the browser closing it. The modal stays until its owner takes
   *  it away. */
  onClose(): void;
  /** Its name, or the id of the heading that names it. */
  label?: string;
  labelledBy?: string;
  testId?: string;
  /** The page's own keys still work under it, as the recorder's Enter, R
   *  and Esc do in zen mode. */
  pageKeys?: boolean;
  /** Sliding out: no longer modal, and focus is back where it was. For a
   *  drawer, which stays on show for its closing animation. */
  leaving?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  const box = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const opener = useRef<HTMLElement | null>(null);
  /** Focus went back as it began to slide out, so not again once it goes. */
  const gave = useRef(false);

  // Before the effects of what it holds, so one that moves focus inside it
  // runs once it is open.
  useLayoutEffect(() => {
    const d = box.current!;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    d.showModal();
    // Esc. The browser would close the dialog, and the owner does.
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    // The browser can close it all the same, as on a second Esc in a row.
    const closed = () => {
      if (!d.open) close.current();
    };
    d.addEventListener("cancel", cancel);
    d.addEventListener("close", closed);
    return () => {
      d.removeEventListener("cancel", cancel);
      d.removeEventListener("close", closed);
      if (d.open) d.close();
      if (!gave.current) giveBack(opener.current);
    };
  }, []);

  useEffect(() => {
    const d = box.current!;
    if (leaving === gave.current) return;
    d.close();
    if (leaving) {
      // Shown, but not modal: the page is live again, and has the focus.
      d.show();
      gave.current = true;
      giveBack(opener.current);
    } else {
      // Back before it was gone.
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
      gave.current = false;
    }
  }, [leaving]);

  return createPortal(
    <dialog
      className="modal"
      ref={box}
      aria-modal="true"
      aria-label={label}
      aria-labelledby={labelledBy}
      data-testid={testId}
      data-page-keys={pageKeys || undefined}
      data-leaving={leaving || undefined}
    >
      {children}
    </dialog>,
    document.body,
  );
}

/** Focus back on `el`, if it is still on the page. */
function giveBack(el: HTMLElement | null): void {
  if (el?.isConnected) el.focus();
}

/** Whether a drawer or a dialog is open. A page's own keys do nothing then:
 *  Enter in a Settings field never restarts the page's session below it. */
export function modalOpen(): boolean {
  return document.querySelector("dialog.modal[open]:not([data-page-keys]):not([data-leaving])") !== null;
}
