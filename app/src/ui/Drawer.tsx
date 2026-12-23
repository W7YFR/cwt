/* A panel over the right side of the page, the whole page on a phone: what
 * Settings and Help are drawn in. It slides in, and out again on Esc, on its
 * close button, or on a click beside it. It is modal, in the app's `Modal`. */

import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

/** How long the drawer takes to slide out; see `.drawerwrap`. */
const CLOSE_MS = 90;

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function Drawer({
  open,
  onClose,
  title,
  id,
  testId,
  tabs,
  bodyTab,
  children,
}: {
  open: boolean;
  onClose(): void;
  title: string;
  id: string;
  testId: string;
  /** The row of tabs under the title, of `DrawerTab`s. */
  tabs?: React.ReactNode;
  /** Which tab is on show, for the body's `data-tab`. */
  bodyTab?: string;
  children: React.ReactNode;
}): React.ReactElement | null {
  const drawer = useRef<HTMLDivElement | null>(null);
  /* In the page while open, and for as long as it takes to slide out. */
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), reducedMotion() ? 0 : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Focus on the drawer once it is on the page, so a screen reader reads its
  // name. Tab then goes to its close button and its tabs.
  const shown = open && mounted;
  useEffect(() => {
    if (shown) drawer.current?.focus();
  }, [shown]);

  if (!mounted) return null;
  return (
    <Modal onClose={onClose} label={title} leaving={!open}>
      <div className="drawerwrap" data-state={open ? "open" : "closing"}>
        <div className="drawerscrim" onClick={onClose} />
        <div className="drawer" id={id} tabIndex={-1} ref={drawer} data-testid={testId}>
          <div className="drawerhead">
            <h2>{title}</h2>
            <button className="iconbtn drawerclose" aria-label={`Close ${title.toLowerCase()}`} title="Close · Esc" onClick={onClose}>
              ×
            </button>
          </div>
          {tabs}
          <div
            className="drawerbody"
            id={tabs ? panelId(id) : undefined}
            role={tabs ? "tabpanel" : undefined}
            aria-labelledby={tabs && bodyTab ? tabId(id, bodyTab) : undefined}
            data-tab={bodyTab}
          >
            {children}
          </div>
        </div>
      </div>
    </Modal>
  );
}

const tabId = (drawer: string, tab: string) => `${drawer}-tab-${tab}`;
const panelId = (drawer: string) => `${drawer}-panel`;

/** A row of tabs for a drawer. The arrows, Home and End move along it, and
 *  each tab shows as focus reaches it. One Tab stop, the tab on show. */
export function DrawerTabs({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: React.ReactNode;
}): React.ReactElement {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const at = tabs.indexOf(e.target as HTMLButtonElement);
    if (at < 0) return;
    const to =
      e.key === "ArrowRight" ? (at + 1) % tabs.length
      : e.key === "ArrowLeft" ? (at - 1 + tabs.length) % tabs.length
      : e.key === "Home" ? 0
      : e.key === "End" ? tabs.length - 1
      : null;
    if (to === null) return;
    e.preventDefault();
    tabs[to]!.focus();
    tabs[to]!.click();
  };
  return (
    <div className="drawertabs" role="tablist" aria-label={label} data-testid={testId} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

/** One tab of a drawer `drawer`, by its id. */
export function DrawerTab({
  drawer,
  tab,
  selected,
  onSelect,
  children,
}: {
  drawer: string;
  tab: string;
  selected: boolean;
  onSelect(): void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      role="tab"
      id={tabId(drawer, tab)}
      data-tab={tab}
      aria-selected={selected}
      aria-controls={panelId(drawer)}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}
