/* The Terms and Privacy links: a plain click reads the page into a dialog,
 * and any other click is the browser's. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { DocLink, clean } from "@/ui/DocLink";

const PAGES: Record<string, string> = {
  "privacy.html": `<html><body><header>head</header><main><h2>Privacy</h2><p data-x="privacy">body</p><a href="terms.html">terms</a> <a href="https://www.goatcounter.com">out</a></main></body></html>`,
  "terms.html": `<html><body><main><h2>Terms</h2><p data-x="terms">body</p></main></body></html>`,
};

const settle = () => act(async () => {
  await new Promise((r) => setTimeout(r, 0));
});

describe("a Terms or Privacy link", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(PAGES[u] ?? "", { status: PAGES[u] ? 200 : 404 })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("links to the page itself", () => {
    const { getByText } = render(<DocLink doc="privacy.html">Privacy</DocLink>);
    expect(getByText("Privacy").getAttribute("href")).toBe("privacy.html");
  });

  it("opens the page's main in a dialog on a plain click, and the other page from a link in it", async () => {
    const { getByText, getByTestId } = render(<DocLink doc="privacy.html">Privacy</DocLink>);
    fireEvent.click(getByText("Privacy"));
    await settle();
    expect(getByTestId("doc-privacy").querySelector('[data-x="privacy"]')).not.toBeNull();
    expect(getByTestId("doc-privacy").textContent).not.toContain("head");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    fireEvent.click(getByText("out"));
    expect(open).toHaveBeenCalledWith("https://www.goatcounter.com/", "_blank", "noopener,noreferrer");
    fireEvent.click(getByText("terms"));
    await settle();
    expect(getByTestId("doc-terms").querySelector('[data-x="terms"]')).not.toBeNull();
  });

  it("leaves a click with a modifier key to the browser", () => {
    const { getByText, queryByTestId } = render(<DocLink doc="terms.html">Terms</DocLink>);
    // What the link did, read before jsdom would follow it, which it cannot.
    let left = true;
    const after = (e: Event) => {
      left = !e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", after);
    fireEvent.click(getByText("Terms"), { metaKey: true });
    window.removeEventListener("click", after);
    expect(left).toBe(true);
    expect(queryByTestId("doc-terms")).toBeNull();
  });
});

describe("a page's text, before the dialog shows it", () => {
  it("keeps the words and links, and drops what runs or loads", () => {
    const main = document.createElement("main");
    main.innerHTML =
      `<p onclick="x()">kept</p><a href="terms.html">terms</a><a href="javascript:x()">bad</a>` +
      `<script>x()</script><style>p{}</style><iframe src="x"></iframe><img src="x.png" onerror="x()">`;
    const out = clean(main);
    expect(out.querySelector("script, style, iframe")).toBeNull();
    expect(out.querySelector("p")!.hasAttribute("onclick")).toBe(false);
    expect(out.querySelector("img")!.hasAttribute("onerror")).toBe(false);
    expect(out.querySelector('a[href="terms.html"]')).not.toBeNull();
    expect([...out.querySelectorAll("a")].some((a) => a.getAttribute("href")?.startsWith("javascript:"))).toBe(false);
  });
});
