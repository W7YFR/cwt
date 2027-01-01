/* Send, Copy, QSO, Echo or Live: the five pages, one switch, in the header of each.
 *
 * Send is "practice" in the code and in what is stored, as it was before it
 * had a name of its own. Live shows only once `__cwt.enableLive()` turns it
 * on, while it is being tried out. */

import { TipButton } from "./Controls";
import { useSyncExternalStore } from "react";
import { livePageOn, onLivePage } from "@/devtools";

export type Page = "practice" | "copy" | "qso" | "echo" | "live";

const PAGES: ReadonlyArray<{ value: Page; label: string; help: string }> = [
  { value: "practice", label: "Send", help: "Send a message and see how you sent it" },
  { value: "copy", label: "Copy", help: "Copy a recording of CW and see what you got" },
  { value: "qso", label: "QSO", help: "Call CQ and work the stations that answer" },
  { value: "echo", label: "Echo", help: "Copy a word in your head and send it back" },
  { value: "live", label: "Live", help: "Decode any CW that comes in, from your key or your radio" },
];

/** A page's name, as the switch shows it: "Send" for practice. */
export function pageName(page: Page): string {
  return PAGES.find((p) => p.value === page)!.label;
}

export function PageSwitch({
  page,
  onPage,
  disabled = false,
}: {
  page: Page;
  onPage(page: Page): void;
  disabled?: boolean;
}): React.ReactElement {
  const live = useSyncExternalStore(onLivePage, livePageOn);
  return (
    <div className="modeswitch pageswitch" role="group" aria-label="Page" data-testid="page">
      {PAGES.filter((p) => p.value !== "live" || live).map((p) => (
        <TipButton
          key={p.value}
          data-page={p.value}
          aria-pressed={page === p.value}
          tip={p.help}
          disabled={disabled}
          onClick={() => onPage(p.value)}
        >
          {p.label}
        </TipButton>
      ))}
    </div>
  );
}
