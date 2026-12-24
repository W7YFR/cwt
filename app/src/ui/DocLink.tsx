/* The Terms and Privacy pages, read in the app.
 *
 * Each is a page of its own (app/public), so a direct link, a new tab and a
 * copied link all open it as it is. A plain click opens the same page in a
 * dialog instead, so the app stays as it was behind it. The dialog shows the
 * page's own <main>, read from the page, so the words live in one place.
 */

import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

/** The pages this opens. */
export type Doc = "terms.html" | "privacy.html";

/** What the dialog never shows from a page, though the page is this site's
 *  own: anything that runs or loads, a handler, and a script link. The CSP
 *  blocks each of them too. This does not lean on it. */
const DROP = "script, style, iframe, frame, object, embed, link, meta, base, form";

/** `main` without what DROP names, `on…` attributes and `javascript:` links. */
export function clean(main: Element): Element {
  for (const el of main.querySelectorAll(DROP)) el.remove();
  for (const el of main.querySelectorAll("*")) {
    for (const { name, value } of [...el.attributes]) {
      if (name.startsWith("on") || (/^(href|src|action|formaction|xlink:href)$/.test(name) && /^\s*javascript:/i.test(value))) {
        el.removeAttribute(name);
      }
    }
  }
  return main;
}

/** Each page's <main>, once read. */
const read = new Map<Doc, Promise<string>>();

function load(doc: Doc): Promise<string> {
  let page = read.get(doc);
  if (!page) {
    page = fetch(doc)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${doc}: ${r.status}`))))
      .then((html) => {
        const main = new DOMParser().parseFromString(html, "text/html").querySelector("main");
        if (!main) throw new Error(`${doc} has no <main>`);
        return clean(main).innerHTML;
      });
    // A page that did not load is read again on the next try.
    page.catch(() => read.delete(doc));
    read.set(doc, page);
  }
  return page;
}

/** Whether a click is a plain one, which the app answers itself. A click
 *  with a modifier key or another button is the browser's. */
function plain(e: React.MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** A link to `doc`. A plain click opens it in a dialog. A click with a
 *  modifier key, a middle click and the context menu go to the page. */
export function DocLink({ doc, children }: { doc: Doc; children: React.ReactNode }): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        href={doc}
        // Read ahead, so the dialog opens with the page in it.
        onPointerEnter={() => void load(doc).catch(() => {})}
        onFocus={() => void load(doc).catch(() => {})}
        onClick={(e) => {
          if (!plain(e)) return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {open && <DocDialog doc={doc} onClose={() => setOpen(false)} />}
    </>
  );
}

function DocDialog({ doc: first, onClose }: { doc: Doc; onClose(): void }): React.ReactElement {
  /* The page on show. A link to the other page switches to it. */
  const [doc, setDoc] = useState(first);
  const [html, setHtml] = useState<string | null>(null);
  const prose = useRef<HTMLDivElement>(null);
  const id = `doc-${doc.replace(".html", "")}-title`;
  useEffect(() => {
    let live = true;
    setHtml(null);
    load(doc).then(
      (h) => {
        if (!live) return;
        setHtml(h);
        // Another page opens at its top.
        if (prose.current) prose.current.scrollTop = 0;
      },
      // A page that cannot be read here opens as a page.
      () => live && window.location.assign(doc),
    );
    return () => {
      live = false;
    };
  }, [doc]);
  return (
    <Modal onClose={onClose} labelledBy={id}>
      <div
        className="sheet"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="dialog soundpath docpage" data-testid={`doc-${doc.replace(".html", "")}`}>
          <div className="drawerhead">
            <h2 id={id}>{doc === "terms.html" ? "Terms of use" : "Privacy"}</h2>
            <button className="iconbtn drawerclose" aria-label="Close" data-testid="doc-close" onClick={onClose}>
              ×
            </button>
          </div>
          {/* The page's own <main>, from this site. Its heading is the
              dialog's, so the page's is hidden. A link to the other page
              shows that page here. Any other link opens in a new tab, so the
              app stays open. */}
          <div
            ref={prose}
            className="prose"
            aria-busy={html === null}
            dangerouslySetInnerHTML={{ __html: html ?? "" }}
            onClick={(e) => {
              const a = (e.target as Element).closest("a");
              if (!a || !plain(e)) return;
              const href = a.getAttribute("href") ?? "";
              e.preventDefault();
              if (href === "terms.html" || href === "privacy.html") setDoc(href);
              else window.open(a.href, "_blank", "noopener,noreferrer");
            }}
          />
        </div>
      </div>
    </Modal>
  );
}
