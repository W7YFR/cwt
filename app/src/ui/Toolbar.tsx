/* The toolbar: the second row of every page's header.
 *
 * The same three parts on every page. First the page's actions, the main one
 * first. Then its quick settings, each a chip that shows its value and opens
 * the setting itself. Last, ⋯ for what is done rarely, such as opening a file
 * or saving one.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SettingsForm, TipButton, useTip } from "./Controls";
import { IconDownload, IconPlay, IconTrash, IconUpload } from "./Icons";
import { useSettings, type SettingsTab } from "./SettingsDrawer";
import { useSoundPanel } from "./soundPanel";

/** The least room kept between a popover and the window's edge. */
const EDGE_PX = 16;

export function Toolbar({
  actions,
  chips,
  more,
}: {
  actions: React.ReactNode;
  chips?: React.ReactNode;
  /** The ⋯ menu's items. Absent, there is no menu. */
  more?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="toolbar" data-testid="toolbar">
      <div className="toolactions">{actions}</div>
      {more && <MoreMenu>{more}</MoreMenu>}
      {chips && (
        <div className="toolchips" role="group" aria-label="Quick settings">
          {chips}
        </div>
      )}
    </div>
  );
}

/** Open while `open`; closed by a click outside it, by Esc, or by Tab out of
 *  it. Esc puts focus back on `button`, which opened it. */
function usePopover(
  open: boolean,
  close: () => void,
  root: React.RefObject<HTMLElement | null>,
  button: React.RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;
    const el = root.current;
    const away = (e: MouseEvent) => {
      if (!el?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
      button.current?.focus();
    };
    // Focus gone to another control. Focus lost with nowhere to go, as a
    // button inside goes disabled, keeps it open.
    const out = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && !el?.contains(e.relatedTarget)) close();
    };
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc, true);
    el?.addEventListener("focusout", out);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc, true);
      el?.removeEventListener("focusout", out);
    };
  }, [open, close, root, button]);
}

/** Shift a popover left when it would run off the right edge, as the drill
 *  list does. */
function useInView(open: boolean, pop: React.RefObject<HTMLElement | null>, pin = false): void {
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    /* Held at the width it opened at, so changing a setting inside it never
       moves it: what grows wraps instead. */
    if (pin && !el.style.width) el.style.width = `${el.offsetWidth}px`;
    if (pin) el.dataset.pinned = "true";
    const place = () => {
      el.style.left = "0px";
      const over = el.getBoundingClientRect().right - (document.documentElement.clientWidth - EDGE_PX);
      if (over > 0) el.style.left = `${-over}px`;
    };
    place();
    /* A change made in the popover can change the chip's width. The chip
       then moves, or wraps to another line, and the popover moves with it.
       So the popover is placed again when the chip changes size. The window
       keeps a scrollbar gutter that counts as in view, so the edge watch
       alone misses a popover that moves into it. */
    const chip = new ResizeObserver(place);
    if (el.parentElement) chip.observe(el.parentElement);
    /* Other chips can move this one too. Only the sides count: the root
       reaches far above and below the window. */
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.intersectionRatio < 1)) place();
      },
      { rootMargin: "100000px 0px", threshold: 1 },
    );
    watch.observe(el);
    return () => {
      chip.disconnect();
      watch.disconnect();
    };
  }, [open, pop]);
}

/** The name column as wide as the longest name in the popover, and gone
 *  when no row has a name: a popover holds a few settings, and a column
 *  sized for the whole of Settings leaves most of it empty. */
function useNameColumn(open: boolean, pop: React.RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = pop.current;
    const form = el?.querySelector<HTMLElement>(".viewpanel.formpanel");
    if (!open || !form) return;
    const names = form.querySelectorAll<HTMLElement>(
      ".group > .caption, .group > label:not(.check):not(.field), .group > label.field > .fieldname",
    );
    /* A slider's name sits on its own line above it, so it takes no column. */
    const inColumn = [...names].filter((n) => !n.parentElement?.querySelector(':scope > input[type="range"], :scope > .pitchrange'));
    const widest = Math.max(0, ...inColumn.map((n) => Math.ceil(n.scrollWidth)));
    form.style.setProperty("--namecol", `${widest}px`);
    form.dataset.names = String(widest > 0);
  }, [open, pop]);
}

/** The widest a speed reads, as 45/45 wpm. */
export const WIDEST_SPEED = "45/45 wpm";

/** The box `position: fixed` measures from, in window coordinates: the
 *  page keeps scrollbar gutters that a fixed box is placed inside. */
function fixedFrame(): { left: number; right: number; top: number } {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;left:0;right:0;top:0;height:0;visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const f = probe.getBoundingClientRect();
  probe.remove();
  return { left: f.left, right: f.right, top: f.top };
}

/** One quick setting: its name and value, and the setting itself a click
 *  away. The popover links to the setting's tab in Settings. */
export function QuickChip({
  id,
  label,
  value,
  tab,
  locked = false,
  widest,
  width,
  onOpen,
  children,
}: {
  id: string;
  label: string;
  /** What it is set to, short. */
  value: string;
  /** Where the rest of its settings are. */
  tab: SettingsTab;
  /** Shown, but not to be changed: a take is recording. */
  locked?: boolean;
  /** The longest value it can show, for a value a slider changes as you
   *  drag. Its room is kept, so the chips beside it do not move under your
   *  hand. A chip changed by a click is as wide as what it shows. */
  widest?: string;
  /** A fixed width for the popover, for one whose settings change shape with
   *  its value, as Mode's do. Otherwise it keeps the width it opened at. */
  width?: number;
  /** Told each time the popover opens or closes. */
  onOpen?(open: boolean): void;
  children: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const told = useRef(onOpen);
  told.current = onOpen;
  useEffect(() => told.current?.(open), [open]);
  const root = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  /* A locked chip's button is off, and an off button gets no pointer, so its
     tip is on the chip's box. */
  const why = useTip<HTMLDivElement>("Pause or stop to change this");
  const settings = useSettings();
  const close = useRef(() => setOpen(false)).current;
  usePopover(open, close, root, chip);
  useSoundPanel(open && tab === "sound");
  useNameColumn(open, pop);
  useInView(open, pop, true);
  useEffect(() => {
    if (locked) setOpen(false);
  }, [locked]);
  // Settings opening, as a link inside goes there, takes the popover's place.
  useEffect(() => {
    if (settings.open) setOpen(false);
  }, [settings.open]);
  return (
    <div
      className="quick"
      ref={(el) => {
        root.current = el;
        why.anchor.current = el;
      }}
      {...(locked ? why.on : {})}
    >
      <button
        ref={chip}
        type="button"
        className="chip"
        data-testid={`chip-${id}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={locked}
        aria-describedby={locked ? why.id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="chipname">{label}</span>
        <span className="chipvalue" style={widest ? { minWidth: `${Math.max(widest.length, value.length)}ch` } : undefined}>
          {value}
        </span>
        <span className="chipcaret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          className="quickpop"
          ref={pop}
          role="dialog"
          aria-label={label}
          data-testid={`pop-${id}`}
          style={width ? { width } : undefined}
        >
          <SettingsForm>{children}</SettingsForm>
          <button
            type="button"
            className="link quickmore"
            onClick={() => {
              setOpen(false);
              settings.show(tab);
            }}
          >
            More in Settings ›
          </button>
        </div>
      )}
      {locked && why.box}
    </div>
  );
}

/** ⋯: what is done rarely. Its items are buttons, and Tab moves along them;
 *  a click on one closes it.
 *  The toolbar has one, and so does each finished QSO on the QSO page. */
export function MoreMenu({
  label = "More for this page",
  testId = "more",
  face,
  up = false,
  children,
}: {
  /** Its name, for a screen reader and in its tip. */
  label?: string;
  testId?: string;
  /** A word on the button in place of ⋯, as "Playlist ▾". It needs no tip. */
  face?: string;
  /** Open above the button, for one that sits low on the page. */
  up?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const close = useRef(() => setOpen(false)).current;
  const tip = useTip<HTMLButtonElement>(label);
  const button = tip.anchor;
  usePopover(open, close, root, button);
  useInView(open && !up, pop);
  /* Above the button, placed against the window: a menu inside a scrolling
     log would be cut off by it. Clear of the window's edges, and below the
     button after all when there is no room above. */
  useLayoutEffect(() => {
    const el = pop.current;
    const btn = root.current;
    if (!open || !up || !el || !btn) return;
    const b = btn.getBoundingClientRect();
    const frame = fixedFrame();
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    const above = b.top - 6 - h;
    const top = above >= EDGE_PX ? above : b.bottom + 6;
    const left = Math.min(b.left, frame.right - EDGE_PX - w);
    el.style.top = `${top - frame.top}px`;
    el.style.left = `${Math.max(frame.left + EDGE_PX, left) - frame.left}px`;
    /* Placed once, so a scroll would leave it behind: it closes instead. */
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [open, up, close]);
  return (
    <div className={face ? "quick" : "quick more"} ref={root}>
      {/* Its tip says what the menu is for. It closes while the menu is open. */}
      <button
        ref={button}
        type="button"
        className={face ? undefined : "iconbtn"}
        data-testid={testId}
        aria-label={face ? undefined : label}
        aria-expanded={open}
        onClick={() => {
          tip.close();
          setOpen((o) => !o);
        }}
        {...(open || face ? {} : tip.on)}
      >
        {face ? (
          <>
            {face} <span aria-hidden="true">▾</span>
          </>
        ) : (
          "⋯"
        )}
      </button>
      {!face && tip.box}
      {open && (
        <div
          className={up ? "quickpop menu up" : "quickpop menu"}
          ref={pop}
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest("button")) return;
            setOpen(false);
            // Back on ⋯, so a dialog the item opens gives focus back there.
            button.current?.focus();
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** A heading inside ⋯, over a few of its items. */
export function MenuHeading({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="menuhead">{children}</div>;
}

/** An item in ⋯ that opens a file.
 *
 *  The click closes ⋯ and unmounts this item before the person picks a file.
 *  So the file input is made on each click, outside React: an input rendered
 *  here would be gone when the file arrives, and the file with it. */
export function OpenFileItem({
  label,
  accept,
  disabled = false,
  title,
  testId,
  onFile,
}: {
  label: string;
  accept: string;
  disabled?: boolean;
  title?: string;
  testId?: string;
  onFile(file: File): void;
}): React.ReactElement {
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) onFile(file);
    });
    input.click();
  };
  return (
    <button type="button" data-testid={testId} disabled={disabled} title={title} onClick={pick}>
      <IconUpload /> {label}
    </button>
  );
}

/** An item in ⋯ that saves a file. */
export function DownloadItem(props: Omit<MenuItemProps, "icon">): React.ReactElement {
  return <MenuItem {...props} icon={<IconDownload />} />;
}

/** An item in ⋯ that deletes something. */
export function DeleteItem(props: Omit<MenuItemProps, "icon">): React.ReactElement {
  return <MenuItem {...props} icon={<IconTrash />} />;
}

/** An item in ⋯ that plays something. */
export function PlayItem(props: Omit<MenuItemProps, "icon">): React.ReactElement {
  return <MenuItem {...props} icon={<IconPlay />} />;
}

interface MenuItemProps {
  label: string;
  icon: React.ReactNode;
  disabled?: boolean;
  title?: string | undefined;
  testId?: string;
  onClick(): void;
}

function MenuItem({ label, icon, disabled = false, title, testId, onClick }: MenuItemProps): React.ReactElement {
  return (
    <TipButton tip={title} testId={testId} disabled={disabled} onClick={onClick}>
      {icon} {label}
    </TipButton>
  );
}
