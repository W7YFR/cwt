/* The Copy page's text area for copying at the end: the whole QSO typed in
 * one go, as you would from notes made on the air. The lines stay hidden
 * until your copy is graded.
 *
 * Enter in it starts a new line, Cmd+Enter (Ctrl+Enter off a Mac) grades
 * it, as Grade my copy does, and Esc leaves it.
 */

import { HelpTip } from "./Controls";
import { MOD, modOf } from "./modKey";

export interface CopyWholeProps {
  /** What you have typed so far. */
  readonly typed: string;
  readonly box: React.MutableRefObject<HTMLTextAreaElement | null>;
  onType(typed: string): void;
  /** Grade my copy: your copy is graded. */
  onGrade(): void;
}

export function CopyWhole({ typed, box, onType, onGrade }: CopyWholeProps): React.ReactElement {
  return (
    <div className="copywhole">
      <textarea
        ref={(el) => {
          box.current = el;
          // A text area that starts with your last copy starts with the
          // cursor at its start, where you copy from. Once, as it appears.
          if (!el || el.dataset.placed) return;
          el.dataset.placed = "1";
          if (el.value) requestAnimationFrame(() => el.setSelectionRange(0, 0));
        }}
        className="qsotype"
        data-testid="copy-whole"
        aria-label="Your copy of the whole QSO"
        rows={6}
        value={typed}
        spellCheck={false}
        autoComplete="off"
        placeholder="Type everything you copied, a line for each turn. Start each turn on a new line, or put a / between turns."
        onKeyDown={(ev) => {
          if (modOf(ev) && ev.key === "Enter") {
            ev.preventDefault();
            onGrade();
            return;
          }
          // With Cmd, Ctrl, Option or Alt, a key is the page's.
          if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
          if (ev.key === "Escape") {
            ev.preventDefault();
            ev.currentTarget.blur();
          }
        }}
        onChange={(ev) => onType(ev.target.value)}
      />
      <div className="copywholebar">
        <button type="button" className="primary" data-testid="copy-whole-grade" onClick={onGrade}>
          Grade my copy
        </button>
        <HelpTip text={`Grades your copy. The shortcut is ${MOD}+Enter.`} label="More about Grade my copy" />
      </div>
    </div>
  );
}
