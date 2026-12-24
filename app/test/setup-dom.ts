import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { failOnConsoleError } from "./console-guard";
import { resetMicAccessMemory } from "@/ui/useMicAccess";

/* jsdom setup for the DOM tier.
 *
 * jsdom gives us a document and it gives us layout-shaped APIs that always
 * return zero. Neither of those is a problem for what this tier tests
 * (controls, markup, wiring) as long as the gaps are filled deliberately
 * rather than discovered as a confusing failure three tests later.
 *
 * What jsdom does NOT have — canvas 2D context, Web Audio, media capture —
 * is deliberately left missing here. Those belong to the browser tier, and a
 * mock convincing enough to pass would be a mock convincing enough to lie. */

// matchMedia: used for the dark/light preference. jsdom has no implementation.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

// ResizeObserver: the canvas host watches its box. jsdom has no layout, so a
// no-op that never fires is the honest stand-in.
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// IntersectionObserver: a popover watches for the window's edges. The same
// no-op that never fires.
if (!window.IntersectionObserver) {
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
}

// <dialog>: jsdom has the element but not showModal, show or close, and no
// Esc. These open and close it by its attribute, and Esc asks the top open
// one to close with `cancel`, after the page's own handlers, as a browser
// does. Focus and the inert page behind it are left to the browser tier.
if (!HTMLDialogElement.prototype.showModal) {
  const open = (d: HTMLDialogElement) => d.setAttribute("open", "");
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    open(this);
  };
  HTMLDialogElement.prototype.show = function (this: HTMLDialogElement) {
    open(this);
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const top = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].at(-1);
    if (top && top.dispatchEvent(new Event("cancel", { cancelable: true }))) top.close();
  });
}

// rAF exists in jsdom but runs on a real timer; make it immediate so a test
// doesn't have to wait a frame to see the effect of a state change.
window.requestAnimationFrame = ((cb: FrameRequestCallback) =>
  setTimeout(() => cb(performance.now()), 0) as unknown as number) as typeof requestAnimationFrame;
window.cancelAnimationFrame = ((id: number) =>
  clearTimeout(id)) as typeof cancelAnimationFrame;

/* React 19 + Testing Library: unmount between tests so a component's effects
   cannot outlive the test that mounted them.

   Then the one piece of microphone state that is deliberately not per-screen:
   a granted permission has to outlive the landing page that asked for it. It
   would outlive the test that granted it too, and a screen that starts out
   already-allowed is not the screen most of these tests mean to mount.

   One hook, in this order. Vitest runs afterEach hooks last first, so as two
   hooks the reset ran before the unmount. Clearing a grant tells every screen
   still mounted, and a mounted recorder then reads its devices again and keeps
   them in the memory just cleared. The next test started with them. */
afterEach(() => {
  cleanup();
  resetMicAccessMemory();
});

// And the same rule the browser tier is held to: React's console.error is a
// statement that a test is not testing what it says.
failOnConsoleError();
