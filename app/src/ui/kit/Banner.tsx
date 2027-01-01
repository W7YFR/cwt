/* A message that stays on the page, in a band over the header: the
 * microphone is blocked, settings from a link are in use.
 *
 * Its words go in one span, so the band's gap opens only between the words
 * and its buttons. An error is read out at once. Any other banner waits for
 * a pause. */

export interface BannerAction {
  label: string;
  onClick(): void;
  testId?: string | undefined;
}

export function Banner({
  tone,
  testId,
  actions = [],
  onDismiss,
  children,
  ...data
}: {
  /** `error` for what stops you, `info` for the rest. */
  tone: "error" | "info" | "warn";
  testId?: string | undefined;
  /** Links after the words, as "Keep these settings". */
  actions?: readonly BannerAction[];
  /** Dismiss, at the end. Absent: the banner goes only when its cause does. */
  onDismiss?: (() => void) | undefined;
  children: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  return (
    <p className={`banner ${tone}`} role={tone === "error" ? "alert" : "status"} data-testid={testId} {...data}>
      <span>{children}</span>
      {actions.map((a) => (
        <button key={a.label} type="button" className="link" data-testid={a.testId} onClick={a.onClick}>
          {a.label}
        </button>
      ))}
      {onDismiss && (
        <button type="button" className="link" data-testid={testId ? `${testId}-dismiss` : undefined} onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </p>
  );
}
