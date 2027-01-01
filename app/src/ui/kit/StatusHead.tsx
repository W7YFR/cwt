/* The top of a page's main panel: where the page is, in a word, and what to
 * do now, in a sentence. Figures about the run sit at the right of the same
 * line. A page's own controls, such as Copy's player, go under it.
 *
 * The line is a live region, so a screen reader reads the sentence as it
 * changes. */

export function StatusHead({
  state,
  stateKey,
  status,
  testId,
  stateData,
  aside,
  live,
  children,
}: {
  /** The state in a word, as "Listening". Absent: no word shows. */
  state?: React.ReactNode;
  /** The state's key, for `data-state`. */
  stateKey?: string | undefined;
  /** What to do now. */
  status: React.ReactNode;
  /** The page's test id: the state is `<testId>-state`. */
  testId: string;
  /** More `data-` attributes for the state word. */
  stateData?: Record<`data-${string}`, string | undefined>;
  /** At the right of the line: the run's figures. */
  aside?: React.ReactNode;
  /** Read out with the status, and not shown. */
  live?: React.ReactNode;
  /** Under the line: the page's own controls. */
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="qsotop">
      <div className="statusrow">
        <div className="copyhead" role="status" aria-live="polite">
          {state !== undefined && state !== null && state !== false && (
            <span className="uplabel" data-testid={`${testId}-state`} data-state={stateKey} {...stateData}>
              {state}
            </span>
          )}
          <span className="copysay qsostatus">{status}</span>
          {live}
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}
