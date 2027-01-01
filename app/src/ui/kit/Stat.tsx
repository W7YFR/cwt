/* A figure and its name, as the Send page's scores and the Echo page's run
 * show them. The name comes first, then the figure, then a quiet note such
 * as the target. Every page's figures read the same way. */

export type StatTone = "ok" | "warn" | "bad" | "none" | "best";

export function Stat({
  label,
  value,
  note,
  tone,
  badge,
  testId,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** After the figure: its unit and target, as "wpm · target 20". */
  note?: React.ReactNode;
  /** The figure's color: a grade, the best so far, or none yet. */
  tone?: StatTone | undefined;
  /** A mark after it, as "New best". */
  badge?: React.ReactNode;
  testId?: string | undefined;
  className?: string | undefined;
}): React.ReactElement {
  const cls = ["score", tone, className].filter(Boolean).join(" ");
  return (
    <div className={cls} data-testid={testId}>
      <span>{label}</span>
      <b>{value}</b>
      {note && <span className="scorenote">{note}</span>}
      {badge && <span className="scorebadge">{badge}</span>}
    </div>
  );
}

/** A row of figures that wraps on a narrow screen. */
export function StatRow({
  wide = false,
  className,
  testId,
  children,
  ...data
}: {
  /** Room between the figures, for a few big ones: the end of a run. */
  wide?: boolean;
  className?: string | undefined;
  testId?: string | undefined;
  children: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  const cls = ["statrow", wide && "wide", className].filter(Boolean).join(" ");
  return (
    <div className={cls} data-testid={testId} {...data}>
      {children}
    </div>
  );
}
