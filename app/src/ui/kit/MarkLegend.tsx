/* What the marks under a graded copy mean. It goes by the log, while a
 * line of the log has marks.
 *
 * A screen reader does not read it: each graded line says its grade in
 * words. */

export function MarkLegend({
  near = false,
}: {
  /** A prosign in slots can have an amber dot too. */
  near?: boolean;
}): React.ReactElement {
  return (
    <p className="marklegend" data-testid="mark-legend" aria-hidden="true">
      <span>
        <i className="markright" />
        Right
      </span>
      {near && (
        <span>
          <i className="marknear" />
          Sounds the same
        </span>
      )}
      <span>
        <i className="markwrong" />
        Wrong or extra
      </span>
      <span>
        <i className="markmissed" />
        Missed
      </span>
    </p>
  );
}
