/* A message that stays on the page, in a band over the header: the
 * microphone is blocked, settings from a link are in use.
 *
 * Its words go in one span, so the band's gap opens only between the words
 * and its buttons. With a title, the title is at the left and the actions are
 * buttons at the right. An error is read out at once. Any other banner waits for
 * a pause. */

export interface BannerAction {
  label: string;
  onClick(): void;
  testId?: string | undefined;
  /** The one most people want. Shown on a titled banner. */
  primary?: boolean;
}

export function Banner({
  tone,
  title,
  subtitle,
  testId,
  actions = [],
  onDismiss,
  children,
  ...data
}: {
  /** `error` for what stops you, `info` for the rest. */
  tone: "error" | "info" | "warn";
  /** What the banner is about, one over the other. */
  title?: string | undefined;
  subtitle?: string | undefined;
  testId?: string | undefined;
  /** After the words, as "Keep these settings". */
  actions?: readonly BannerAction[];
  /** Dismiss, at the end. Absent: the banner goes only when its cause does. */
  onDismiss?: (() => void) | undefined;
  children?: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  const titled = Boolean(title || subtitle);
  const button = (label: string, onClick: () => void, id: string | undefined, primary = false) => (
    <button key={label} type="button" className={!titled ? "link" : primary ? "primary" : undefined} data-testid={id} onClick={onClick}>
      {label}
    </button>
  );
  const buttons = (
    <>
      {actions.map((a) => button(a.label, a.onClick, a.testId, a.primary))}
      {onDismiss && button("Dismiss", onDismiss, testId ? `${testId}-dismiss` : undefined)}
    </>
  );
  return (
    <p className={titled ? `banner titled ${tone}` : `banner ${tone}`} role={tone === "error" ? "alert" : "status"} data-testid={testId} {...data}>
      {titled && (
        <span className="bannertitle" data-testid={testId ? `${testId}-title` : undefined}>
          {title && <b>{title}</b>}
          {subtitle && <span>{subtitle}</span>}
        </span>
      )}
      {children && <span>{children}</span>}
      {titled ? <span className="banneracts">{buttons}</span> : buttons}
    </p>
  );
}
