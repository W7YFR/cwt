/* Help: the ? beside Settings on every page. It opens a drawer with the
 * page's guide and every key the page answers to. */

import { TipButton } from "./Controls";
import { useEffect, useState } from "react";
import { useSettings } from "./SettingsDrawer";
import { Drawer, DrawerTab, DrawerTabs } from "./Drawer";
import { IconHelp } from "./Icons";
import { oneKeysOn } from "./oneKeys";

/** One key, or keys pressed together, and what it does. */
export interface KeyRow {
  keys: readonly (readonly string[])[];
  /** How many presses in a row, such as 2 for a double press. */
  times?: number;
  does: string;
}

/** Keys under a heading, such as "While recording". */
export interface KeyGroup {
  heading: string;
  rows: readonly KeyRow[];
}

type HelpTab = "guide" | "keys";

export function PageHelp({
  title,
  guide,
  keys,
}: {
  /** What the page is, for the drawer's guide, such as "Send". */
  title: string;
  guide: React.ReactNode;
  keys: readonly KeyGroup[];
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HelpTab>("guide");
  /* One drawer at a time: Settings opening, as from a link in the guide,
     closes Help. */
  const settings = useSettings();
  useEffect(() => {
    if (settings.open) setOpen(false);
  }, [settings.open]);
  return (
    <>
      <TipButton
        className="iconbtn cornerbtn"
        testId="help-open"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? "help-drawer" : undefined}
        label={`Help with the ${title} page`}
        tip="Help and keys"
        onClick={() => setOpen((o) => !o)}
      >
        <IconHelp />
      </TipButton>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Help"
        id="help-drawer"
        testId="help"
        bodyTab={tab}
        tabs={
          <DrawerTabs label="Help section" testId="help-tab">
            <DrawerTab drawer="help-drawer" tab="guide" selected={tab === "guide"} onSelect={() => setTab("guide")}>
              {title}
            </DrawerTab>
            <DrawerTab drawer="help-drawer" tab="keys" selected={tab === "keys"} onSelect={() => setTab("keys")}>
              Keys
            </DrawerTab>
          </DrawerTabs>
        }
      >
        {tab === "guide" ? <div className="helpguide prose">{guide}</div> : <KeyList groups={keys} />}
      </Drawer>
    </>
  );
}

/** Every key, a group at a time: the keys on the left, what each does on the
 *  right. */
function KeyList({ groups }: { groups: readonly KeyGroup[] }): React.ReactElement {
  return (
    <div className="keylist" data-testid="help-keys">
      {!oneKeysOn() && (
        <p className="hint" data-testid="help-keys-off">
          One-key shortcuts are off. A key pressed alone, such as Space or R, does nothing. Enter, Esc and keys with
          Option, Alt, Cmd or Ctrl still work. Turn them on in Settings, under System.
        </p>
      )}
      {groups.map((g) => (
        <section key={g.heading}>
          <h3>{g.heading}</h3>
          <dl>
            {g.rows.map((r) => (
              <div className="keyrow" key={r.does}>
                <dt>
                  {r.keys.map((combo, i) => (
                    <span key={i} className="combo">
                      {i > 0 && <span className="or">or</span>}
                      {combo.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </span>
                  ))}
                  {r.times && <span className="times">×{r.times}</span>}
                </dt>
                <dd>{r.does}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
