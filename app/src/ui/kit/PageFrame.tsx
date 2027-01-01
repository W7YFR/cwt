/* The frame of every page: the header, the page's settings, and its main
 * panel.
 *
 * The header is the same on every page: the way home, the page switch, the
 * corner (the microphone chip, Help, Settings), and the toolbar under them.
 * While the page records, the way home and the page switch are shut, so a
 * recording is never dropped by a stray click. */

import { PageHelp, type KeyGroup } from "../Help";
import { PageSettings, SettingsButton, type PageSettingsTab } from "../SettingsDrawer";
import { PageSwitch, pageName, type Page } from "../PageSwitch";
import { Toolbar } from "../Toolbar";
import { HomeButton } from "../Wordmark";

export function PageFrame({
  page,
  onPage,
  onHome,
  busy = false,
  mic,
  guide,
  keys,
  actions,
  chips,
  more,
  settings,
  settingsLocked = false,
  main = "panel",
  testId,
  className,
  children,
  ...data
}: {
  page: Page;
  /** The page switch. Absent: no switch, as before a first visit. */
  onPage?: ((page: Page) => void) | undefined;
  onHome(): void;
  /** A recording is under way: home and the page switch are shut. */
  busy?: boolean;
  /** The microphone chip, on a page that records. */
  mic?: React.ReactNode;
  /** Help's guide and keys for the page. */
  guide: React.ReactNode;
  keys: readonly KeyGroup[];
  /** The toolbar. */
  actions: React.ReactNode;
  chips?: React.ReactNode;
  more?: React.ReactNode;
  /** The page's own tabs in Settings. */
  settings: readonly PageSettingsTab[];
  /** Settings shown, but not to be changed. */
  settingsLocked?: boolean;
  /** `panel`: one card, as Copy, QSO, Echo and Live. `bands`: rows of the
   *  page's own, as Send. */
  main?: "panel" | "bands";
  testId?: string | undefined;
  /** The page's own class on the main panel, as `copy`. */
  className?: string | undefined;
  children: React.ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined }): React.ReactElement {
  const name = pageName(page);
  const cls = main === "bands" ? "pagemain" : ["panel", "qso", className].filter(Boolean).join(" ");
  return (
    <>
      <header>
        <HomeButton onHome={onHome} disabled={busy} />
        {onPage && <PageSwitch page={page} onPage={onPage} disabled={busy} />}
        <div className="cornergroup">
          {mic}
          <PageHelp title={name} guide={guide} keys={keys} />
          <SettingsButton />
        </div>
        <Toolbar actions={actions} chips={chips} more={more} />
      </header>

      <PageSettings tabs={settings} locked={settingsLocked} />

      <main className={cls} data-testid={testId} {...data}>
        {/* The page's heading, for a screen reader: the page switch shows the name. */}
        <h2 className="visually-hidden">{name}</h2>
        {children}
      </main>
    </>
  );
}
