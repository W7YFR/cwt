/* A list of things you saved, as Settings and the Echo page show them: your
 * colors, friends, drills, calibrations and word lists.
 *
 * Every saved list reads the same: a caption, a line on what the list is
 * for, the way to add one, and a row for each thing saved. A row's buttons
 * have the same words and the same order in every list. A thing is added and
 * changed in a dialog, never in its row. */

import { useState } from "react";
import { IconDownload } from "../Icons";

export function SavedList<T>({
  title,
  intro,
  add,
  empty,
  items,
  testId,
  className,
  row,
  children,
  ...data
}: {
  title: string;
  /** What the list is for. */
  intro?: React.ReactNode;
  /** The buttons that add one: "New list", "Add friend". */
  add?: React.ReactNode;
  /** What the list says with nothing in it: "No friends yet." */
  empty: string;
  items: readonly T[];
  testId?: string | undefined;
  className?: string | undefined;
  row(item: T): React.ReactElement;
  /** Anything more, under the add buttons: a help panel, a note. */
  children?: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  return (
    <section className={className ? `panelsec savedlist ${className}` : "panelsec savedlist"} {...data}>
      <h3>{title}</h3>
      {intro && <p className="lede">{intro}</p>}
      {add && <div className="savedadd">{add}</div>}
      {children}
      {items.length === 0 ? (
        <p className="lede" data-testid={testId ? `${testId}-empty` : undefined}>
          {empty}
        </p>
      ) : (
        <ul className="callist" data-testid={testId}>
          {items.map(row)}
        </ul>
      )}
    </section>
  );
}

/** One of a row's buttons. */
export interface RowAction {
  onClick(): void;
  disabled?: boolean | undefined;
  testId?: string | undefined;
}

/** Deleted after a question in the row, for a thing that is hard to get back. */
export interface DeleteAction extends RowAction {
  /** The question, as "Delete it?". Absent: deleted at once. */
  confirm?: string | undefined;
}

/** A row of a saved list: its name, a line or two about it, and its buttons.
 *  The buttons are always Use, View, Edit, Share…, Save, then Delete. */
export function SavedRow({
  name,
  details = [],
  use,
  view,
  edit,
  share,
  save,
  remove,
  testId,
  ...data
}: {
  name: React.ReactNode;
  /** The quiet lines under the name. A falsy one is left out. */
  details?: ReadonlyArray<React.ReactNode>;
  use?: RowAction | undefined;
  view?: RowAction | undefined;
  edit?: RowAction | undefined;
  share?: RowAction | undefined;
  /** Save to a file. */
  save?: RowAction | undefined;
  remove?: DeleteAction | undefined;
  testId?: string | undefined;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  const [asking, setAsking] = useState(false);
  const button = (a: RowAction | undefined, label: React.ReactNode) =>
    a && (
      <button type="button" data-testid={a.testId} disabled={a.disabled} onClick={a.onClick}>
        {label}
      </button>
    );
  return (
    <li className="savedrow" data-testid={testId} {...data}>
      <div className="calmeta">
        {name}
        {details.filter(Boolean).map((d, i) => (
          <span key={i} className="hint">
            {d}
          </span>
        ))}
      </div>
      {asking && remove ? (
        <span className="confirm">
          <span className="hint">{remove.confirm}</span>
          <button type="button" className="danger" data-testid={remove.testId ? `${remove.testId}-yes` : undefined} onClick={remove.onClick}>
            Delete
          </button>
          <button type="button" onClick={() => setAsking(false)}>
            Keep
          </button>
        </span>
      ) : (
        <div className="rowactions">
          {button(use, "Use")}
          {button(view, "View")}
          {button(edit, "Edit")}
          {button(share, "Share…")}
          {button(
            save,
            <>
              <IconDownload /> Save
            </>,
          )}
          {remove &&
            button({ ...remove, onClick: remove.confirm ? () => setAsking(true) : remove.onClick }, "Delete")}
        </div>
      )}
    </li>
  );
}

/** The name of a saved thing in a row: plain, or in the mono face when it is
 *  text you key, such as a drill. */
export function RowName({ children, mono = false }: { children: React.ReactNode; mono?: boolean }): React.ReactElement {
  return mono ? <code className="drillrowtext">{children}</code> : <strong>{children}</strong>;
}
