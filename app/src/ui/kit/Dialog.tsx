/* The app's dialog: a sheet over the page, in the app's `Modal`, with a
 * title, what the dialog says, and its buttons.
 *
 * Every dialog in the app is one of these. A click on the dim beside it and
 * Esc both close it. Focus goes to `focus` once it opens, or to the dialog
 * itself, so a screen reader reads its title first. Give `focus` the control
 * the dialog is for: the box to type in, the slider, or Cancel on a dialog
 * that throws something away. */

import { useEffect, useId, useRef } from "react";
import { Modal } from "../Modal";
import { TipButton } from "../Controls";

export function Dialog({
  title,
  subtitle,
  testId,
  onClose,
  overdrawer = false,
  closer = false,
  className,
  focus,
  onKeyDown,
  children,
  ...data
}: {
  title: React.ReactNode;
  /** A line under the title, as a part of it. */
  subtitle?: string | undefined;
  testId: string;
  /** Esc, a click beside it, or its × when it has one. */
  onClose(): void;
  /** Opened over the Settings drawer. */
  overdrawer?: boolean;
  /** A × at the title's right. For a dialog with nothing to cancel. */
  closer?: boolean;
  /** The dialog's own layout class, as `soundpath` for a dialog to read. */
  className?: string | undefined;
  /** What has focus once it opens. The dialog itself when absent. */
  focus?: React.RefObject<HTMLElement | null> | undefined;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement> | undefined;
  children: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (focus?.current ?? box.current)?.focus();
    // On open only: a later render must not move focus.
  }, []);
  return (
    <Modal onClose={onClose} labelledBy={id}>
      <div
        className={overdrawer ? "sheet overdrawer" : "sheet"}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={className ? `dialog ${className}` : "dialog"}
          data-testid={testId}
          tabIndex={-1}
          ref={box}
          onKeyDown={onKeyDown}
          {...data}
        >
          {closer ? (
            <div className="drawerhead">
              <h2 id={id}>{title}</h2>
              <CloseButton testId={`${testId}-close`} onClose={onClose} />
            </div>
          ) : (
            <h2 id={id}>{title}</h2>
          )}
          {subtitle && (
            <p className="dialogsub" data-testid={`${testId}-subtitle`}>
              {subtitle}
            </p>
          )}
          {children}
        </div>
      </div>
    </Modal>
  );
}

/** The × that closes a drawer, a dialog or a playlist, with the app's tip. */
export function CloseButton({
  label = "Close",
  tip = "Close · Esc",
  disabled = false,
  testId,
  onClose,
}: {
  /** Its name for a screen reader, as "Close settings". */
  label?: string;
  /** For a × that Esc does not press. */
  tip?: string;
  disabled?: boolean;
  testId?: string | undefined;
  onClose(): void;
}): React.ReactElement {
  return (
    <TipButton tip={tip} label={label} className="iconbtn drawerclose" testId={testId} disabled={disabled} onClick={onClose}>
      ×
    </TipButton>
  );
}

/** A dialog's buttons, at its foot: Cancel, then the button the dialog is
 *  for, at the right. `extra` goes at the far left, as Delete does. A button
 *  that needs more than a label, such as a ref or a test id, goes in as a
 *  child in place of `primary`. */
export function DialogButtons({
  cancel,
  cancelLabel = "Cancel",
  cancelRef,
  cancelTestId,
  cancelDisabled,
  stack = false,
  extra,
  children,
}: {
  cancel?: () => void | undefined;
  cancelLabel?: string | undefined;
  cancelRef?: React.Ref<HTMLButtonElement> | undefined;
  cancelTestId?: string | undefined;
  cancelDisabled?: boolean | undefined;
  /** On a phone, the buttons one over the other: for long labels. */
  stack?: boolean;
  extra?: React.ReactNode | undefined;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className={stack ? "confirm stack" : "confirm"}>
      {extra && <span className="confirmextra">{extra}</span>}
      {cancel && (
        <button type="button" ref={cancelRef} data-testid={cancelTestId} disabled={cancelDisabled} onClick={cancel}>
          {cancelLabel}
        </button>
      )}
      {children}
    </div>
  );
}
