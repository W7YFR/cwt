/* A labeled control in a dialog or a panel: its name above it, as a small
 * upper-case caption. And the head of a big field, such as a message box:
 * its name, with the field's tools at the right. */

/** The name above the control. With `htmlFor` the name labels the control
 *  of that id. Without it the field is a <label> around its control. */
export function Field({
  label,
  htmlFor,
  className,
  testId,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string | undefined;
  className?: string | undefined;
  testId?: string | undefined;
  children: React.ReactNode;
}): React.ReactElement {
  const cls = className ? `panelfield ${className}` : "panelfield";
  if (htmlFor) {
    return (
      <div className={cls} data-testid={testId}>
        <label htmlFor={htmlFor} className="fieldname">
          {label}
        </label>
        {children}
      </div>
    );
  }
  return (
    <label className={cls} data-testid={testId}>
      <span className="fieldname">{label}</span>
      {children}
    </label>
  );
}

/** The row over a big field: its name at the left, its tools at the right.
 *  With `htmlFor` the name labels the control of that id. With `id` the
 *  name is a caption a group names itself by. */
export function FieldHead({
  label,
  htmlFor,
  id,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string | undefined;
  id?: string | undefined;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="fieldrow">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="fieldname">
          {label}
        </label>
      ) : (
        <span className="fieldname" id={id}>
          {label}
        </span>
      )}
      {children}
    </div>
  );
}
