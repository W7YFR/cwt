# Changelog

What each release of cwt changes, newest first. The Development group lists
changes to the build, CI and tooling. Unreleased lists changes merged to main
that no tagged version holds yet. These are Development changes, which ship
nothing to the site. The next release carries them.

## Unreleased

## v1.64.1 — 2027-01-02

### Fixed

- In a short or zoomed-in window, the QSO log fills the page. It was squeezed into a small box.
- The QSO log no longer jumps up and down as the suggested reply comes and goes.

## v1.64.0 — 2027-01-02

### Added

- **Share playlist…**, in the playlist's ⋯ on the Send page, makes a link that opens the playlist.
- A playlist link lists its drills, speed and goal before you start it, and changes none of your settings. If you left the playlist part way, the link offers **Continue** or **Start over**.
- A settings or playlist link can have a title and a subtitle, such as a class and its day. They show when the link opens and while you use it.

### Fixed

- On a narrow screen, the Copy, QSO and Echo pages line up with the header over them.
- In the Drill list, the tip on a drill that needs your details names the right Settings tab.

## v1.63.0 — 2027-01-02

### Added

- A legend on Copy, QSO and Echo says what the marks under your copy mean.

### Fixed

- A space typed inside a word, such as `AX ES` for `AXES`, now has a red bar in a graded copy. A space left out between two words has a red ring.
- On Echo, the help for **Grade each letter in the Log view** describes the marks as they look.

## v1.62.0 — 2027-01-02

### Added

- **Playlist** on the Send page sends several drills in order. Send each one as often as you like, then go on once a run reaches the goal, or skip it.
- Five playlists from the CW Academy homework: Warm Up, Drill, Exercise, Warm Up and Drill, and Warm Up and Exercise. The goal of each is 100% accurate.
- Going back to an earlier drill shows all its runs. Leave a playlist part way and the **Playlist** menu takes you back to the same drill.
- **At the goal** sets what a playlist does next: wait, open the next drill, or open it and start recording. When it records by itself, a run that misses the goal starts another recording of the same drill, and Zen mode stays open between runs.
- The playlist can shrink to one row while you record, and to a thin line in Zen mode.

### Changed

- In Zen mode, **Grade each character as I key it** also shows a red bar where a space between words was too short.
- On a phone, the Send page's buttons take two lines.

### Fixed

- In Zen mode, a long word no longer runs off the sides of a narrow screen.
- A word space sent one character early or late no longer marks a correct character as missed.
- On a phone, **Cancel** no longer runs off the edge of the screen while you record.

## v1.61.1 — 2027-01-02

### Fixed

- A link to shared settings or colors no longer opens with Settings over it. If Settings was open before, it comes back when you choose **Keep mine**.

## v1.61.0 — 2027-01-01

### Changed

- **Stop** is always in the QSO page's toolbar. It is off when nothing runs, as on Echo.
- **Speed** and **Paddle** lock during a run on every page, and while a QSO plays on Copy.
- Every saved list in Settings says **Delete** and puts its buttons in one order. Friends and drills open a dialog to add or edit one.
- The Send page's scores show the name first, as on Echo.
- Every tooltip is the app's own, also on menu items, log lines, locked chips and the ⋯ buttons.
- Captions, dialogs, banners and log lines look the same on every page.

### Fixed

- Only one tip shows at a time, and it opens once the pointer or the focus rests on a control for a moment. The next control's tip then opens at once.

### Development

- `app/src/ui/kit/` holds the parts every page shares: the page frame, status line, run buttons, log lines, dialogs, banners, saved lists, scores, fields and chips.
- `base.css` has size tokens for type, spacing and corners.
- Tests fail when a page draws a kit part by hand, opens `Modal` without `Dialog`, or `base.css` gets a new px size.
- `CLAUDE.md` says to build pages from the kit, and to add a missing part to the kit.
- jsdom is 30.1.3.

## v1.60.0 — 2027-01-01

### Added

- **Morserino**, in Settings under **Input**, records your keying from a Morserino-32 Pocket over USB. It shows once `__cwt.enableMorserino()` is typed in the browser's console.

### Development

- `__cwt.mockMorserino()` puts in a stand-in Morserino.

## v1.59.0 — 2027-01-01

### Added

- A `~` between two words in a script makes the gap between them longer. At the end of a line, it makes the pause before the next line longer.

### Fixed

- On the Copy page, the text in a box lines up with the locked lines above it.
- The red rings for a word you missed stand apart from the words beside it, and no longer split the next word in two.
- A `|` in a script plays as a 3 second pause, and the lines after it stay in step with the sound.

## v1.58.1 — 2026-12-28

### Changed

- In a narrow window, the Echo page's **Stage** view shows every word under the stage, and the page scrolls.

### Fixed

- In a small window, the Echo page's **Stage** view no longer spills out of its panel or squashes the ring.
- The ring in the **Stage** view is in the middle of its box.

## v1.58.0 — 2026-12-24

### Added

- The site counts visits with GoatCounter, with no cookies. A count names a page or an event, such as a finished QSO, and never includes what you record or key.
- **Privacy**, at the bottom of the page, says what CWT keeps and what it sends. The terms link to it.

### Changed

- **Terms** and **Privacy** open over the page you are on. A new tab still opens each as a page.
- The terms say CWT can read your sending from a Vail adapter.

### Fixed

- **Getting your keying into CWT** no longer has a wider margin on the right than on the left.

### Development

- The dev server writes each visit count to the console and sends none.

## v1.57.1 — 2026-12-24

### Fixed

- The **Record**, **Start** and **Listen** buttons look the same on every page, and no longer change when you load or switch pages. When the microphone isn't allowed yet, each page shows **Allow the microphone** with no red dot.
- The microphone chip no longer shows **Vail adapter · Connecting** on load when the adapter wasn't found last time. Before the microphone is allowed, the chip shows **Microphone · Not allowed**, not **Input 1**.
- Settings under **Input** has an **Allow the microphone** button when the microphone isn't allowed yet. After you allow it, **Microphone** lists your inputs.

## v1.57.0 — 2026-12-23

### Added

- **Custom colors**, in Settings under **System**, sets your own color for each part of the app and shows each color's contrast. **Theme** and **Contrast** can't be changed while it is on.
- **My colors** saves your colors under a name to switch between, and **Share…** sends them as a link. A colors link asks first, and a bar at the top of the page takes you back to your own colors.
- **Make colors** fills in every custom color from one color you pick. Every text color reaches a contrast of 4.5.

### Removed

- The ⋯ buttons no longer show a tooltip.

## v1.56.0 — 2026-12-23

### Added

- Echo has a **Progression** practice, where each word changes one letter from the word before it, such as TON, TOWN, DOWN. **Step** picks where a run starts, and **Stay on this step** keeps the run there.
- **Edit** on one of your lists, in Settings or in its View dialog, changes the list's name and words. Lists opened from a file can be edited too.
- **Manage my lists** in the Practice popover opens Settings at **My lists**.

### Changed

- On Echo, the Practice popover only picks a list. **New list** and the upload button are under **My lists** in Settings, where **New list** opens a dialog for the list's name and words.
- On Echo, each list has its own **Shuffle the word order** check, on by default, in place of the **Order** choice. A list keeps the order it had.
- On Echo, picking **My list** with no list is undone when the Practice popover or Settings closes.

### Fixed

- On Echo, **Stop** was greyed out while a run was paused. It now ends the paused run and shows its results.

## v1.55.0 — 2026-12-23

### Added

- **Pause** on the Echo page stops a run and keeps it. **Continue** sends the paused word again.

## v1.54.0 — 2026-12-23

### Added

- **Theme** (System, Dark or Light) and **Contrast** (System, Standard or High), in Settings under **System**. High contrast draws the page in black and white, with stronger colors. System follows your computer.
- **One-key shortcuts**, in Settings under **System**, turns off the keys that work alone: Space, T, N, P, L, Home and End on the Send page, R on the Send, QSO and Echo pages, and a letter typed anywhere on the Copy page. It is on at first.
- A screen reader reads each graded copy as a count and the words wrong or missed, by their place, never the station's text.
- A screen reader hears **Link copied**, each QSO's score as it is logged, the Copy page's score as lines lock, the word missed on the Echo page, and each slider's value with its unit.
- To a screen reader, the QSO logbook and the Echo **Log** are tables, each page has a heading and a main part, and the window's title names the page.

### Changed

- The **Reset** tab in Settings is **System**. It holds **Theme**, **Contrast** and **One-key shortcuts**, then **Reset settings** and **Clear all data**.
- Faint text is easier to read in both themes. In the light theme, the blue and the grey of what was sent are darker.
- Green, amber and red are teal, yellow and a cooler red everywhere in the app, so they stay apart for red-green color blindness.
- Graded copy shows a dot under a character copied right, a bar under one copied wrong and a ring under one missed.
- On a touch screen, every control is taller.
- A button or link that Tab reaches has a blue ring.
- Each **?** is easier to tap, with no change to its size on screen.
- Help that showed only on hover is behind a **?**: Sort, Show, Zoom, Fit, Loop, Times, **Grade my copy** and each key in the key settings. A tip stays open while the pointer is on it, and Esc closes it.
- In a short or narrow window, the QSO and Echo guides show whole and the page scrolls.
- On a narrow phone, **Times** goes under the message on the Send page.
- The Echo page's choice buttons are wider, and an empty try ring is easier to see. Its settings section is **What you practice**.
- The Vail adapter's device name shows under **Connected**.
- The keys in Help say when one-key shortcuts are off.
- The Echo page's guide says to start sending when the ring says **Your turn**.
- On the QSO page, the status line says when the model writes the station's reply.
- On the Echo page, the status line names a missed word, and focus moves to the results when a run ends.

### Fixed

- Settings, Help and every dialog take focus when they open, and Tab stays inside them. Esc closes them, and focus goes back to the button that opened them.
- The arrow keys move between the tabs in Settings and Help.
- While recording, Enter on a focused button presses that button. Before, it ended the take, and on the Echo page it ended the run.
- Enter on **Cancel** in **New session**, **Script** and a station's pitch dialog cancels, and Enter on **Preview** plays the preview. Before, Enter saved.
- Esc in a quick setting or ⋯ puts focus back on its button, and Tab out of one closes it. **Keep these settings** leaves focus on the page.
- On a phone, a control Tab reaches no longer hides under the buttons at the foot of the screen.
- On a narrow screen, the buttons at the foot of the screen run edge to edge, and **Clear** is no longer cut off.
- In Windows High Contrast, the page you are on, the choice that is set, the grade dots, the tries and the level show again.

### Development

- Every drawer, dialog and sheet is drawn in `Modal` (`app/src/ui/Modal.tsx`), a native `<dialog>` opened with `showModal()`. `CLAUDE.md` says so.
- The browser tests run axe-core on each page, Settings tab, Help tab and dialog, and test the keys of the modal. axe-core 4.10.2 is a dev dependency.
- Every color in `base.css` is a theme token, the shadows and the dimming behind a dialog too.

## v1.53.0 — 2026-12-22

### Added

- **Share settings…** in ⋯ on the Send, Copy, QSO and Echo pages makes a link to the page's settings. Your name, call, friends, word lists and microphone stay out of the link.
- A shared link lists the settings it sets, with **Use these settings** and **Keep mine**. Using them gets the page ready for a new session.
- After you use a link's settings, a banner offers **Keep these settings** and **Back to my settings**.

### Changed

- ⋯ is on the row of the page's buttons, and the quick settings have a row of their own.

### Fixed

- The microphone chip on the Send page says **Not calibrated**, as on the other pages, whatever recording is open.
- The microphone chip no longer shows **Default input** for a moment after a reload or a page change.
- A Vail adapter on the Send page no longer keys at your saved speed when the open session has another speed.

### Development

- `CLAUDE.md` says to check Reset settings and share links when a setting is added or removed.

## v1.52.0 — 2026-12-22

### Changed

- A finished **Echo** run shows its results on the page, not in a dialog. They take the ring's place in **Stage**, or sit above the **Log**, until the next run starts.

## v1.51.0 — 2026-12-21

### Added

- The **Echo** page drills head copy. It sends a call sign or a word, hidden, and answers your copy with `R R` or `X`.
- **Practice** picks call signs or words and their length, or **My list**, then the run's length and **Tries** from 1 to ∞. **My list** takes words you type in or a `.txt` file, and Settings keeps each list.
- **Speed up** sends one step faster after a streak and one step slower after an `X`, and **Sync Vail speed** keeps a Vail adapter's keyer with it. Points grow with speed and streak, and the best streak and score stay for each kind of practice.
- **View** shows a run as a **Stage** ring or a **Log** of every try, with a dot under each letter. A run ends with a summary and **Run the Missed Words**.
- The page answers about 1 second after you send the word right, and sooner than usual after a wrong word sent in full. **Replay word** sends a finished word again as it shows: always, when wrong, when right or never.
- A run stays after a reload. **Continue** goes on with it, and **New Run** starts over.

### Fixed

- After a reload with a Vail adapter connected, the page no longer flashes **Allow the microphone** before the adapter shows.

## v1.50.2 — 2026-12-21

### Development

- Vite is 6.4.6, ws is 8.23.4 and semver is 6.3.2.

## v1.50.1 — 2026-12-21

### Fixed

- A Vail adapter connected during a QSO session is heard at once, with no stop and start. When the adapter is disconnected, the session goes back to the microphone.

## v1.50.0 — 2026-12-21

### Changed

- **When the next station calls** has a **Wait** slider from 0.5s to 5s. **Consistent**, which was **Immediate**, waits the time set. **Varied** and **Uncertain** set a shortest and longest wait, and each station picks its wait at random between them.
- In a contest or POTA QSO, a TU that ends the QSO is answered sooner. The station's 73 comes right after it, and the next station calls after the **Wait** you set, with no extra pause.

### Fixed

- The QSO log no longer jumps between QSOs in a contest or POTA QSO. The station's speed line keeps its place, and no suggested reply shows while the next station may call.

## v1.49.0 — 2026-12-07

### Added

- **Reset settings** in the new **Reset** tab of **Settings** puts every setting on every page back to its default. Your name and call, friends, custom drills, calibrations, recordings, scripts, logs and the rag chew's model stay.
- **Clear all data** in the **Reset** tab removes everything CWT keeps in this browser, after you confirm.

## v1.48.1 — 2026-12-07

### Fixed

- A call with three E's in a row, such as K7EEE, is no longer read as the error sign. Stations answer it, and **Generate QSO** no longer fails now and then.

### Development

- The browser tests no longer fail now and then at a word stop on the Copy page.

## v1.48.0 — 2026-12-06

### Changed

- **Paddle** is **Keyer** by default: every station sends with a keyer. **Mixed** adds a bug or a straight key now and then, as on the air, and **Custom** sends on the keys you check.

## v1.47.0 — 2026-12-06

### Added

- **At the end** in the Copy page's **Copy in** hides the lines while the QSO plays. You type all you copy in one box, and **Grade my copy** grades each line.

### Changed

- On the Copy and QSO pages, Option+L (Alt+L off a Mac) plays the line again, Option+W plays on from the word you are copying, and Option+C plays the selected letter.
- On the Copy page, Option+L plays on from the start of the line, and Option+R from the start of the QSO. Option+Enter plays and pauses.

## v1.46.0 — 2026-12-06

### Added

- **Stop after** on the Copy page can stop after each word, with **Each word**. A space typed at the end of your copy, Enter or **Play** plays the next word. In slots, the first slot of that word is selected for you.

### Changed

- **Stop after each line** on the Copy page is now **Each line** in **Stop after**. Your setting is kept.

### Fixed

- On the Copy page, Space, Enter, **Play** and the headphone pause button now pause a line or a word that plays on its own. Before, they started the recording from where it last stopped.
- On the Copy page, Space and Enter now play and pause with the slider under **Play** selected. The arrows now move a word with any button on the page selected. Before, these keys did nothing there.

## v1.45.0 — 2026-12-06

### Added

- A Vail adapter can connect over MIDI, in Settings under **Input**. While it is connected, the Send and QSO pages record your keying from the adapter.
- **Disconnect** puts the adapter back in keyboard mode.
- The adapter keys at your character speed, and your sending is graded at the speed the adapter keys.
- Settings sets the adapter's **Keyer**, **Paddle swap** and **Sidetone pitch**. The first connect asks whether the sidetone plays on the adapter, on the computer or on both.
- A banner says when the adapter's keyer is set to passthrough, which the app can't read.

### Changed

- The **Microphone** tab in Settings is now **Input**.

### Development

- `__cwt.mockVail()` puts in a stand-in Vail adapter, for trying the adapter with none plugged in.
- `make pr` keeps a `## Screenshots` section in the pull request body when it updates the body.

## v1.44.1 — 2026-11-27

### Added

- In a rag chew, a robot pulses in the log while the model writes the station's line, and in **Suggested reply** while it writes yours. Its tip says what the model is writing.

### Fixed

- In a rag chew, a station line the model wrote in dots and dashes is no longer keyed as slashes and BT. The station sends another line instead.
- A signal report keyed one character at a time, such as `4 9 9` or `5 N N`, is now read. The station no longer asks for your report again.
- With **The model suggests my reply** on, a suggested reply that is not words no longer shows. Partway through the exchange, the usual suggested reply shows in its place.
- In a rag chew, a station that sends with a paddle or a straight key no longer says it uses a bug.
- In a rag chew, the station no longer reads your line back to you before it answers.
- In a rag chew, a word keyed in pieces, such as `CR OP S`, no longer has a piece read as an abbreviation.
- The rag chew station no longer says it sends on a keyer when **Paddle** has it on a bug or a straight key.

### Development

- `__cwt.debug(true)`, or `?debug` in the address, shows a debug panel on every page: the debug switches, the last rag chew lines, the Save buttons and the build.
- The rag chew log says why a line from the model was not sent, and logs the model's errors.
- The browser tests run with the browser's sound muted.

## v1.44.0 — 2026-11-26

### Added

- **Preview**, in a station's pitch dialog on the QSO and Copy pages, plays the station's CQ again and again. The CQ changes pitch as you drag the slider.

### Fixed

- On the QSO page, a station's lines sent before you set its pitch now play again at the new pitch.
- **Preview** in the sound settings no longer pops when you drag a slider while it plays.

## v1.43.0 — 2026-11-26

### Added

- **The model suggests my reply**, under **Rag chew** once a model is downloaded, has the model write your suggested reply to the station's last line. It is off at first.

### Fixed

- With **Lenient** on, a number in your line that holds 73, such as IC7300 or 1973, no longer ends the QSO.

### Development

- A browser test that gets stuck fails alone, naming what it waited for. The tests after it no longer fail with it.
- CI keeps a screenshot of each failed browser test.

## v1.42.0 — 2026-11-25

### Added

- **Enable LLM rag chew**, in the QSO page's settings: after the exchange of a plain QSO, a language model on your computer writes the station's lines until you send 73 or SK. **Rag chew** then picks **None**, **Llama 3.1 8B** (about 5 GB) or **Gemma 4 E2B** (about 3 GB), each a one-time download.
- A **Terms** page, linked from the foot of every page.

### Changed

- Every ⋯ button shows its name in the app's own tooltip, not the browser's.
- On the QSO page, a QSO's lines take the whole width. Its report shows under them, with what each side sent and copied side by side, and its play and ⋯ buttons line up with the buttons of its lines.

### Fixed

- With **Lenient** on, a name keyed with a stray gap, such as `NAME IS R OB ROB`, is read as ROB.
- When the station asks for your name before it sends its exchange, your name sent alone, such as `ROB ROB`, now answers it. Before, the station asked again.
- After a reload, the QSO, Copy and Live pages show at once, without a blank moment first.
- **Settings**, left open over a reload, opens at the page's tab without showing **Microphone** first.

## v1.41.0 — 2026-11-25

### Added

- **Station pitch** in the Copy and QSO pages' sound settings sets the lowest and highest pitch a station sends at. Each station picks its pitch at random in that range. The default is 550 to 750 Hz.
- **Set K7AB's pitch…** in ⋯ sets one station's pitch by hand. It is on the station's lines in the QSO page's current QSO, and in the Copy page's ⋯.
- **Preview** in the Copy and QSO pages' sound settings plays three stations at the lowest, middle and highest pitch. **All** plays them over the band, **Pitch** plays them alone, and **Band** plays the band alone. You hear each change as you make it.

### Changed

- In the sound settings, **Noise**, **QRN** and **QRM** come before **QSB**. The checkbox is now **Play noise, QRN, QRM and QSB**.
- In the QSO page's sound settings, **AGC** comes after **Break-in delay**.
- **AGC** no longer shows a line under it. Its **?** says what each setting does.
- A tip shows the name of a control or a choice in italics.
- A change to the Copy and QSO pages' sound settings plays once you close the settings. The sliders no longer stutter as you drag them.
- While the QSO page records, **Station pitch**, the band settings, **AGC** and **Preview** are greyed out.

### Fixed

- In the Band popover, the checkboxes are no longer pushed in from the left edge.
- Two tips named a setting wrongly. They now use the setting's name as the page shows it.

### Development

- Two tests no longer fail now and then on `main`: the QSO tests when a station is on a straight key, and Pass thru on a slow machine.

## v1.40.2 — 2026-11-25

### Fixed

- A quick setting's popover no longer runs off the right edge of the window when a change in it makes its chip narrower.

## v1.40.1 — 2026-11-23

### Fixed

- A quick setting's popover no longer runs off the edge of the window when a change in it moves its chip to another line.

## v1.40.0 — 2026-11-22

### Added

- **Live**, a new page after QSO, decodes any CW that comes in from your input: your own key through the microphone, or your radio's audio. It finds each station's speed by itself, up to 45 WPM, follows up to 8 signals at once, and shows in the page switch once `__cwt.enableLive()` is typed in the browser's console.
- On **Live**, each line is one station's turn, with that station's call and speed. The lines of each QSO are grouped, with a card of its time, pitch, stations and, when it can tell, the kind of QSO, such as CWT, POTA or a rag chew.
- On **Live**, click the call at the start of a line to change who sent it, or to confirm the call. Your own lines show in blue.
- On **Live**, drag across the band under the heading to decode only those pitches. **Decode all** goes back to the whole band.
- On **Live**, **Pass thru** plays your input through your speakers or headphones while Live listens.
- On **Live**, ⋯ on a QSO's card downloads that QSO's audio or text, and notes the radio's frequency. Later QSOs take the same frequency until you note a new one.
- **Live** keeps its log after a reload. From ⋯, download the log as **Text**, or the latest 30 minutes of **Audio**.

### Development

- With `?micdebug`, **Live** adds **Debug log** to ⋯. It saves what the decoder and the page did while listening.

## v1.39.1 — 2026-11-22

### Changed

- The suggested reply sometimes sends your name or QTH twice.

### Fixed

- In SST or CWT, a name sent twice, such as `AL AL GA GA`, gave the station your state as AL. The station now reads the name once and the state after it.
- A QTH sent twice, such as `QTH PORTLAND OR PORTLAND OR`, read as one QTH of three words. The station now reads it once.

## v1.39.0 — 2026-11-22

### Added

- On a phone, a QSO on the Copy page keeps playing with the screen locked.
- The headphone buttons and media keys play and pause the QSO on the Copy page. Next track starts the QSO over, and next track twice within 2 seconds plays a new QSO.

### Development

- `make restart-device` stops this repo's dev server, wherever it runs, and serves the current checkout over https on the LAN.
- `make icons` also builds `artwork-512.png`, the lock screen's square art.

## v1.38.0 — 2026-11-21

### Added

- Some stations send on a straight key, with every dit and dah made by hand, and now and then a proper roger. They are rare, most often in standard QSOs and the SST, and almost never in a CWT.
- A station on a straight key sends no faster than 20 WPM.
- A station's speed on its lines has an icon for a bug or a straight key. Hovering the icon names the key.
- **Paddle** and a friend's **Keys** have a **Straight key** checkbox. Any mix of the keys can be checked.

### Changed

- A chip set with a click, such as **Paddle**, is only as wide as what it shows.
- A station on a bug keeps the same habits in every letter, such as a long dah at the end of a letter. Its other dahs are a little shorter.

## v1.37.0 — 2026-11-21

### Added

- A second trash can on Send, marked A, throws away every run and keeps the message. The trash can that drops one run is now marked 1.

### Changed

- **Clear** at the top of Send also clears the message and sets **Times** back to 1.

### Fixed

- A recording picked with **Open a recording…** in ⋯ no longer fails to open.

## v1.36.0 — 2026-11-21

### Added

- Some stations send on a bug, QRM too: even dits, and long dahs made by hand that vary. Bugs are most common in standard QSOs, rare in a CWT.
- **Keys** on a friend sets what they send with: **Keyer**, **Bug** or both.
- A station on a bug now and then sends a proper roger: R R with the dah drawn far out.
- **Paddle**, a chip beside **Speed** on the Copy and QSO pages, sets what the stations send with: **Default**, as on the air, or **Only these**, the ones you check. Friends use their own.

## v1.35.0 — 2026-11-21

### Added

- **When the next station calls** on the QSO page sets the wait after your TU in a contest or POTA QSO. **Immediate** keeps it a few seconds, **Varied** changes it from one station to the next, and **Uncertain** also has nobody call now and then, so you call CQ again.

## v1.34.0 — 2026-11-21

### Added

- **Friends** in Settings holds stations you know, with the details of **You** and a typical character and overall speed. Now and then a friend calls on the Copy and QSO pages at those speeds, at most once a session, greets you, and may close with shave and a haircut.
- In a CWT, a CW Academy student now and then calls slower than the other stations and sends CWA in place of a number. The station also reads CWA when you send it.

### Changed

- On the QSO page with **Lines** set to **Copy**, your copy box lets go of the cursor once you start sending, so **R** redoes your sending and **Tab** goes back into the box. When the station sends again, the cursor comes back, and stays in a box you are already in.
- On the QSO page and in the Copy page's generated QSOs, stations send many more names, the common ones most often. In a run, a station never has the name of one of the stations just before it.

### Fixed

- Keys typed in Settings or Help no longer work the page below. Enter in a field no longer restarts your QSO session.
- Settings is open again after a reload, at the tab it was on.

## v1.33.0 — 2026-11-21

### Added

- **Play QSB, noise, QRN and QRM** turns all four off and on at once, on the Copy and QSO pages. Their settings stay as they were.
- **AGC** turns the band down under a strong signal and brings it back up after, as a radio's AGC does. **Fast** brings it back between characters, **Slow** more slowly, and **Off** leaves the band at one level.

### Changed

- **Noise** and **QRN** sound as through a receiver's CW filter. The noise is a narrow band on the pitch, with no hiss above it, and static crashes ring at the pitch.
- **QRM** plays closer to the station's pitch, inside the CW filter. Now and then it is FT8, strong or weak, as well as another CW QSO.

### Fixed

- On the QSO page, moving **Noise** or **QRM** in a session no longer starts the band over. It changes level as the slider moves.

## v1.32.0 — 2026-11-15

### Added

- On the QSO page, **Preferred mode** in the settings row chooses CQ, POTA, SST, MST or CWT, and its panel shows that kind's example QSO. The suggested reply and the guide's Examples follow it, and a CQ of another kind changes it.

### Changed

- On the QSO page and in the Copy page's generated QSOs, stations come from every US state and Canadian province, most often from the busy states. A call's digit matches its state most of the time.
- The station's lines and the suggested reply vary more in every kind of QSO. A POTA hunter sends 599 or 5NN and its state once or twice, and your suggested sign-off says its state back once you have copied it.
- In a POTA, CWT, SST or MST QSO, when the station sends an item again because you asked for it, the suggested reply says it back, as `RR TU OH 73 E E` after `QTH?`.
- In a QSO from a plain CQ, the station now and then mentions its rig, antenna or weather, and why a weak report is weak.
- With **Station** set to **Piece by piece**, the suggested reply sends your exchange one item at a time. Once yours is all sent, it asks for the station's next item, by name once the station has sent it.
- After the station's 73 in a QSO from a plain CQ, the suggested reply mostly carries both calls, as `K4LCI DE W7YFR TU FER FB QSO 73 ES CUL E E`.
- In **Exchange**, an open row's report shows what the station sent and you copied, as well as what you sent.
- The guide's POTA example sends `TNX UR 599` and the state once, and closes with `ES 73`, your call and `E E`.

### Fixed

- On the QSO page, the **Letter** and **Word** buttons no longer show in **Exchange**, where they could never play.
- The station no longer loses the word before an error sign that follows a stray dit, as the `QTH` in `QTH H EEE SEATTLE WA`.
- With **Lenient** copy, your call keyed again letter by letter, as `D E W 7 3 EEEE W 7 Y F R`, no longer changes the call the station copied to a wrong one. Your lines in the log always show your own call.
- In a POTA QSO, the station takes your state from after your report. A `TNX` keyed apart before it, as `TN X UR 5NN WA`, no longer reads as Tennessee.
- In **Exchange**, a row's open button is a chevron, centered open or closed. It no longer looks like the play button.

### Development

- With `?micdebug`, **Save session** on the QSO page saves every line, the suggested reply before each of yours, the settings and the clean audio in one file.
- The browser console's `__cwt` holds the debug helpers that `__cwt.help()` lists, as `__cwt.suggestedReplies()`, which shows the reply suggested before each of your lines in the QSO log. `__cwt.micDebug()` replaces `__cwtMicDebug()`.

## v1.31.0 — 2026-11-14

### Added

- **Drill** has a Pangrams group: the CWops pangrams for sending practice, short to long.
- **Drill** has **Random drill**, which picks a drill at random. The die on a group or section picks one from it.

### Changed

- The groups and sections in **Drill** start closed, and one you open stays open the next time.
- In **Drill**, a group or section header highlights under the mouse, and the list leaves no empty strip for a scroll bar.

## v1.30.0 — 2026-11-11

### Added

- On the QSO page, **The station's lines show** has **Exchange**: no lines show, and you type each item of the station's exchange in a row of a logbook. When the QSO ends, the row shows your copy and its score, and opens to the QSO's lines.
- On the QSO page, ⌥⇧R (Alt+Shift+R off a Mac) starts your turn over, as R does, also from a copy box, a slot or an Exchange box.

### Fixed

- In a POTA, CWT, SST or MST QSO with **Lenient** copy, the station no longer sends its call again for one wrong character after it has said yes to your check of its call.
- In a POTA, CWT, SST or MST QSO, your 73 before the station's exchange now ends the QSO. The station no longer goes on to send its exchange.

### Development

- `make release` runs from a worktree while another checkout has `main`. It updates, tags and pushes from that checkout, and keeps the branch the worktree holds.
- `make restart` stops this repo's dev server, wherever it runs, and serves the current checkout at localhost:5173.
- `make restart` no longer refuses to stop a dev server whose worktree was removed while it ran.
- The `finalize` skill commits the branch, checks the changelog, opens the pull request, fixes CI failures, merges when green and runs `make release`.

## v1.29.0 — 2026-11-10

### Added

- On the QSO page, each line has a ⋯ menu to download that line's audio, clean or as heard.

### Changed

- With **Grade slots as I type** on, a line you copied with nothing wrong shows only your copy and its dots. The line sent and the count show only when something is wrong.

### Fixed

- On the QSO page, playing a line no longer hides the suggested reply and makes the page jump.
- On the QSO page with **Lenient** copy, a mistake and its error sign, as in `BK TU Z EEE 73 EE`, no longer run the line's words together, and the station no longer loses the words before the mistake.

## v1.28.1 — 2026-11-10

### Fixed

- In a contest or POTA QSO on the QSO page, a station answered a CQ it could not read your call in, and the report showed your call as missed. Now no station calls until one has copied your call.
- On the QSO page, the suggested reply no longer scrolls out of view as you start to send.
- A short message such as `BK TU 73 EE` no longer reads at a much lower speed than you sent. On the QSO page, its words no longer run together, as you send it or after.

## v1.28.0 — 2026-11-09

### Added

- The QSO page plays part of the station's line, as the Copy page does. **Letter** and **Word** play the selected slot's letter or word, and a click or a selection in a line plays that part.
- On the QSO page, Option+L and Option+W play the selected letter or word, and Option+Enter plays on from the word you are copying. Off a Mac, use Alt.

### Changed

- In a contest or POTA QSO on the QSO page, with the station's lines shown as Copy, the next station calls only once you lock your copy of the last line or press **Grade my copy**.

### Fixed

- On the QSO page, **Pause** and **Stop** stop a line that plays again, not only the band noise.
- With **Hide the station's call until I copy it** on, the station's call stayed blurred after you copied it. It now shows once you copy it.
- In POTA on the QSO page, the suggested reply to a station that has only sent its call no longer starts with BK.
- On the QSO page, **Stop** as a new station calls no longer logs that station as a QSO you missed. A station you sent nothing to and copied nothing of is dropped from the log.

## v1.27.0 — 2026-11-09

### Changed

- **Settings** (⚙) opens one panel that slides in from the right, with the same tabs on every page: the page's own settings, **Typing**, **Sound**, **Speed**, **Microphone**, **You** and **Drills**. It replaces the settings band and the Configuration screen, and each tab says where its settings apply.
- The header on Send and QSO shows the microphone in use and whether it is calibrated. Click it to open **Microphone** in Settings, where you choose, make and delete calibrations.
- In Settings, every control starts in one column, with its name to the left. Settings that belong together, such as the options of Plain, Zen and Paced, sit on a lightly shaded block under the group's name.
- Settings name the station where they meant it, such as **The station's lines show** and **How much the station sends**. **Your copy** is now **Typing**, and on the Copy page **The recording** is now **Playback**, with **Stop after each line** in it.
- Every page's header has a second line: the page's actions, the main one first, then its quick settings, then ⋯. **Start**, **Pause** and **Stop** on the QSO page moved up into it.
- Quick settings show their values, such as **Speed 25 wpm**, and change in place when clicked. **Plain**, **Paced** and **Zen** moved into **Mode**.
- ⋯ holds **Open** and **Download** on the Send and Copy pages. The download buttons, and the settings that showed them, are gone.
- On the QSO page, a QSO with no report, such as a **Script** QSO with its report off, uses the full width of the log.
- Under a finished QSO on the QSO page, ▶ plays it as you heard it, and ⋯ plays it clean or as heard, or downloads it. This replaces the row of **Play** and **Download** buttons, and the **Show Download** setting is gone.
- **Repeat playback when it ends** is now **Loop**, beside **Fit** over the Send chart.
- On the Copy page, **Start over**, **Show answers** and **Copy again** are in the header, always in the same place. The page with nothing loaded no longer repeats the kind picker and **Generate QSO**.
- On a phone, the page's actions sit in a bar at the foot of the screen.
- In Settings, a setting that does nothing with the others as they are is dimmed, and its **?** says why, as for the **Typing** settings when lines are not set to **Copy**.
- **Fit WPM** is now **Use these speeds**, and **Intended message** and **Target message** are now **Message**. The Send page's settings say run, as its chart does.
- On the QSO page, **Restart** is now **New QSO** and **Clear** is **Clear log**. **Script**'s button reads **Start** on the QSO page and **Load** on the Copy page.
- On the Send page, picking a drill when the session has runs in it opens **New session** with the drill's text, so you choose whether to clear the runs.
- **?** beside Settings on every page opens Help: the page's guide, and **Keys**, every key the page answers to. The key lines under each page are gone, and so are the QSO page's own help button and the examples beside its log.

### Fixed

- On the Copy and QSO pages, the link in **Script** to fill in a missing detail opens your details, not the last part of Configuration you had open.

## v1.26.0 — 2026-11-02

### Added

- **Letter size** in the chart settings on the Send page makes the chart's letters Small, Medium or Large. Medium is the size they were.

## v1.25.1 — 2026-11-02

### Fixed

- On the Send page, the page no longer freezes after you stop a long take. It shows *measuring your sending…* until the review is ready.

## v1.25.0 — 2026-11-01

### Added

- **Script** on the QSO page works a QSO you paste or type, both sides, line by line. The station sends its lines, answers a question such as QTH?, and waits for each of yours: word for word with **Strict**, close enough with **Lenient**.
- **Show a report after a script** puts a summary beside a finished **Script** QSO: repeats, clean lines, error signs, and what you asked the station for. It is off by default.

### Changed

- **New exchange** on the Copy page is now **Script**, as on the QSO page.

### Fixed

- On the QSO page, a blurred line at the top or bottom of the log fades out instead of ending sharp.
- On the QSO page, a long line you are sending wraps short of its speed, where it stays once sent.
- On the QSO page, a question with its ? keyed apart, such as NAME ?, gets its answer, even with a character beside it that could not be read.

## v1.24.2 — 2026-11-01

### Fixed

- In a run, CALL? or UR CALL? gets the station's call. The station no longer answers it with RST? or another of its own questions.
- In a run, the station asks AGN? once, then asks for what it still needs. Before its exchange, RST?, NAME?, QTH? or NR? gets that item.
- In a CWT run, a state sent in place of a number counts, also after NR?.
- In a standard QSO, the station's call with a ? gets it confirmed at any point in the QSO, and part of its call keyed apart, such as N 8 V ?, gets its call.

## v1.24.1 — 2026-11-01

### Changed

- On a phone, the pages no longer list their keyboard keys.
- When a QSO ends, the Copy and QSO pages say Done.

### Fixed

- On a phone, each page's header no longer scatters its buttons. The name and the corner buttons share the first line, and the page switch and the page's buttons follow.
- On the QSO page, **Clear** no longer hangs below the header on a narrow screen.
- On a phone, a line's copy on the Copy page has the full width under the station, and no longer breaks one letter to a line. The slider has a line of its own.

## v1.24.0 — 2026-11-01

### Added

- **Play an opened recording at my speeds** on the Copy page sends a recording's lines again at the speed sliders, each station at its own pitch, with **Between lines** and the band settings. Your copy stays.

### Changed

- A prosign the app has no name for, such as `<UN>`, keys as its letters run together, in your own text and in drills.

## v1.23.0 — 2026-10-31

### Added

- The Copy page shows the speed an opened recording was sent at, measured from the recording, beside its name and on each line.

### Changed

- **Wait** under **Between lines** on the Copy page is now **Stop after each line**, under **Your copy**. It stops after each line of an opened recording too.
- On the QSO page, Enter in a copy box pauses or goes on, as elsewhere on the page. Cmd+Enter (Ctrl+Enter) locks the copy, and so does Enter once every character is copied.

### Fixed

- In an opened recording with wide spacing, a character at the end of one station's turn, such as `<BT>`, no longer shows at the start of the other station's line.
- Option+R while a line plays starts it again from the top, instead of stopping it.
- A line played again no longer lights the line before it for a moment as it starts.
- A prosign's slot shows a dot for each of its letters, as you type and once graded, so a first letter typed right no longer shows as wrong. A spelling that keys the same, such as NG for `<KN>`, shows yellow.

## v1.22.0 — 2026-10-31

### Added

- **Download** on the Copy page saves the QSO as audio, and **Download text** saves its lines as a text file that **New exchange** opens.
- With QSB, noise, QRN or QRM on, the Copy and QSO pages offer **Download clean** and **Download as heard**, which saves the QSO with them.
- On the QSO page, **Play clean** and **Play as heard** play a QSO again, and each line's play button plays it as heard. As heard, the band stops while you send.
- The Copy page shows the speed a generated QSO or your own text is sent at, beside its name.

### Fixed

- A blurred call or line on the QSO page no longer ends in a sharp edge on the left.

## v1.21.0 — 2026-10-31

### Added

- **New exchange** on the Copy page sends your own text in CW to copy, with notes such as (your call) filled in from your details. Each line shows which station sends it, read from DE and K, and you can change it.
- The Copy page opens a .txt file, picked or dropped, in **New exchange**.
- On the Copy page, your box takes the focus back after **Play**, a skip or a playback key. A character typed anywhere on the page goes into your box.

### Changed

- The Copy page's button that generates a QSO is now **Generate QSO**.
- Enter in a box plays or pauses, and with **Wait** no longer locks the line. Cmd+Enter (Ctrl+Enter) locks it, and with **Wait** goes on. Enter on a line with every character copied locks it and goes on.
- Playback keys use Option (Alt off a Mac), in place of Cmd+., ↓ and ↑: Option+R plays the line again, Option+L the selected letter, Option+W its word, and Option+Enter plays on from your word. In a box, Option takes the page's other keys.

## v1.20.2 — 2026-10-31

### Fixed

- A run station that sends `?` now sends its call when you ask for it, as with `UR CALL ?` or `AGN`. A wrong check of its call, such as `AEH?`, also gets its call.

## v1.20.1 — 2026-10-31

### Fixed

- A recording key, such as R or Escape, pressed the moment a recording starts or ends is no longer ignored.

## v1.20.0 — 2026-10-31

### Added

- **QSB** on the Copy and QSO pages fades each generated station in and out, up to 30 dB.
- **Noise** on the Copy and QSO pages plays band noise under each generated station.
- **QRN** on the Copy and QSO pages adds static crashes, from Light to Severe.
- **QRM** on the Copy and QSO pages adds another station near the frequency, sending a QSO of its own.
- **Play the band** on the QSO page plays noise, QRN and QRM all through a QSO, and cuts them the moment you key. Without it, they fade in and out with each of the station's lines.
- **Break-in delay** on the QSO page sets how long the band stays cut after your last mark, as on a radio. Full is full break-in (QSK).

## v1.19.2 — 2026-10-31

### Fixed

- The QSO page log no longer moves down after a reload when **Play QSO** and **Download** show under each QSO. When a QSO's recording was not kept, the buttons stay in place, turned off.

## v1.19.1 — 2026-10-31

### Changed

- A POTA station now and then sends BK around an item you ask for again, as in `BK 5NN 5NN BK`.

### Fixed

- The suggested reply on the QSO page no longer gives the station's call or name before you copy them. It shows (THEIR CALL) and (THEIR NAME) until then, unless the station's lines show.
- A station in a run sent its call or an item again when you checked it right with a ?, as `K7BYX?` or `58N ?`. It now confirms it, as `RR`.
- A station in a run asked for an item when you checked part of its call keyed apart, as `W 4 ?`. It now sends its call again.
- A station in a run sent its whole exchange again, or ended the QSO, when you asked for one item keyed apart or with AGN or PSE, as `Q T H ?` or `PSE QTH`. It now sends that item.

### Development

- The dev server shows the icon with green lettering, so a dev tab stands apart from the site.

## v1.19.0 — 2026-10-29

### Added

- **New exchange** on the Copy page generates a QSO to copy: a standard **CQ** QSO, or a **POTA**, **SST**, **MST** or **CWT** run. Opening a recording stays beside it.
- Settings for a generated QSO: **QSOs in a run**, **A standard QSO is**, **Between lines**, and **Speed**, where **Format** gives each station its own speed and **Mine** uses the sliders. A change of speed or gap keeps your copy.
- **Allow edits** on the Copy page, as on the QSO page: an edit button beside a locked line opens it again, to fix a mistake.
- **Cmd+.** (**Ctrl+.** off a Mac) on the Copy page plays the line again.
- Each line of a generated QSO shows the speed it was sent at. **Show its speed on each line** turns it off.
- **Wait** in **Between lines** stops a generated QSO after each line. **Enter** in the line's box locks your copy and goes on.

### Changed

- On every page, the settings sections side by side are one height.
- On the Copy page, **The recording** sits beside **Audio** in the settings.
- On the Copy page, the keys under the log show only what your settings use.
- On the QSO page, **Cmd+.** (**Ctrl+.** off a Mac) plays the station's last line again, in place of **Cmd+Enter**. **Cmd+Enter** in a copy box now locks it, as on the Copy page.
- On the QSO page, **Suggest my reply** and the station in a run word their lines more ways, as operators do.

### Fixed

- In a run, the station no longer asks `QTH?` again and again when your state is `GA`.
- In a CWT or MST, the station no longer asks `NR?` again and again for a number such as `291` or `73`.
- In a run, a name one character off the station's call, as `WALT` for `W9LT`, is now taken as your name.
- At the end of a QSO, your QTH no longer takes in the word after it, as the `HW` of `SALEM OR HW CPY?`.
- On the QSO page, a number of fives, such as `55`, is no longer read as the error sign.
- On the Copy page, a long recording no longer runs out of its panel over the page's footer.
- With **Allow edits** on, each line's speed and play button line up, with an edit button or without.

## v1.18.1 — 2026-10-29

### Added

- A link to CWT shared in a chat app or on a social site shows a preview card with its name and picture.

## v1.18.0 — 2026-10-29

### Added

- On the QSO page, `CQ POTA`, `CQ SST`, `CQ MST` or `CQ CWT` starts a run: short QSOs in that format, one station after another, until you press Stop. Each station sends at its format's speed, and the page counts the QSOs.
- The QSO page's guide shows an example QSO of each kind. Choose one with **CQ**, **POTA**, **SST**, **MST** or **CWT**. The examples use your call and exchange from User.
- On a wide screen, the ? on the QSO page shows the examples beside the log.
- **Suggest my reply** on the QSO page shows one way to answer the station: **Off**, **Always**, or **Once copied**, after your copy of its line is right.
- **Allow edits** on the QSO page puts an edit button beside a locked copy, so you can fix a mistake.
- **Grade slots as I type** on the QSO page, as on the Copy page.
- At the end of each QSO, the QSO page shows each part of the exchange beside it, as one side sent it and the other copied it. A wrong copy shows in red, and a line divides one QSO from the next.
- **CWops number** in User. A CWT sends it, or your state when it is empty.

### Changed

- Scroll bars are thin on every page, with room kept beside them.
- During a QSO, a line's play button plays it on your turn, and Cmd+Enter (Ctrl+Enter off a Mac) plays the station's last line. The microphone is not copied while it plays.
- With **Lenient**, the QSO page reads a gap that could be between letters or between words as whichever makes words.
- The QSO page fits the window. The log scrolls on its own and keeps its newest line in view.

### Fixed

- On the QSO page, the station reads a report keyed apart, as `5 NN`, and with **Lenient** one run into a word, as `UR5NN`. A name or QTH sent alone, after the station asks for it, no longer gets PSE AGN.

## v1.17.2 — 2026-10-27

### Fixed

- On the Copy page, a character with no letter of its own shows as the letters it runs together, such as `<UN>`. Copying it that way is no longer graded wrong.

### Development

- Claude merges a pull request and runs `make release` when the contributor asks.

## v1.17.1 — 2026-10-27

### Development

- Vitest is 5.0.5.

## v1.17.0 — 2026-10-27

### Added

- **Highlight the active slot**, a Copy page setting for Slots, highlights the slot of the character playing now.
- **Grade slots as I type**, a Copy page setting, puts a dot under each slot you fill: blue if right, red if not.
- **When paused, move to the slot I select**, a Copy page setting, moves the recording to the character of the slot you select.
- **Letter** and **Word** buttons on the Copy page, and the ↓ and ↑ keys, play the selected slot's letter or word.
- On the Copy page, hold Cmd on a Mac or Ctrl elsewhere to use the page's keys from inside a box.

### Changed

- On the Copy page, Play puts you back in the slot or box you were copying in.
- On the Copy page, Enter plays and pauses, in a box or slot too. Cmd+Enter on a Mac, or Ctrl+Enter elsewhere, locks the line.
- On the Copy page, **Copy again** locks every line of the attempt. It is on once the recording ends, and after a perfect copy it starts a fresh attempt.
- On the Copy page, **Start over**, **Show answers** and **Copy again** sit together at the top of the panel, by the attempt they act on.

### Fixed

- On the Copy page, a second **‹ Word** or **‹ Line** while the recording plays now goes back one more, however slowly you press it.
- On the Copy page, a skip by word or line no longer cuts off the start of the word.
- On the Copy page, a click on a word in your locked copy or an earlier attempt now plays it, whatever **My locked copy shows**.
- On the Copy page, a change to **Copy in** no longer shows earlier attempts as empty. A change during an attempt takes effect at **Copy again**.
- On the Copy page, earlier attempts over a line now look like your copy in that line and wrap at the same place, in slots or in the box.

## v1.16.3 — 2026-10-23

### Fixed

- On the Copy and QSO pages, the CWT logo now goes back to the start screen, as it does on the Send page.

## v1.16.2 — 2026-10-21

### Development

- `make pr` titles a branch whose prefix is not a type, such as a Dependabot branch, as `[CHORE]`.
- `CLAUDE.md` says how to take a Dependabot update to a `chore/deps-<name>` branch.

## v1.16.1 — 2026-10-21

### Development

- Vite is 6.4.5.

## v1.16.0 — 2026-10-21

### Added

- On the **QSO** page, **Enter copy as** sets a box per line or a slot per character for the station's lines, while **Its lines show** is **Copy**.
- **Clear** in the header of the **QSO** page clears the log, and on the **Copy** page it closes the recording and its attempts. It is off while a QSO or the recording runs.

### Changed

- The **QSO** page shows its state in a word, with plainer words beside it for what to do next.
- The guide on the **Copy** page, before you open a recording, is shorter and plainer.
- On the **Copy** page, **Open a recording** sits under the page's state, above the guide. The state reads **No recording** until you open one.
- **Clear** on the **Send** page, and **Start over** and **Show answers** on the **Copy** page, always show. Each is off until it can be used.

## v1.15.0 — 2026-10-21

### Added

- The **Copy** page plays a recording of CW for you to copy. Open or drop a file, and each over shows as a line, with a box to type in, as it plays.
- A line locks when the next line starts, or on Enter, and shows what you got right. **Show answers** shows what was sent under each line.
- **Copy again** plays the whole recording once more as a new attempt. Each attempt stays, and **When I copy again, show** sets which earlier attempts show over each line.
- Buttons skip back or on by a line, 15 s, 5 s or a word. Click a word of the answer, or select part of it, to hear it again.
- Space plays or pauses, and the arrow keys skip a word. In a box, Enter locks the line and Esc leaves the box.
- **Copy in** sets a box per line or a slot per character. **Its lines show** can show each line as sent or whole, to listen along.
- With **Hide each call until I copy it**, a station shows as Station 1 or Station 2 until you copy its call.
- The recording and your attempts stay in the browser across a reload.

### Changed

- The **Practice** page is now **Send**. The pages are **Send**, **Copy** and **QSO**.

### Fixed

- On the **QSO** page, a graded copy no longer shows a gap in the station's line where you typed a space it did not send.

## v1.14.0 — 2026-10-20

### Changed

- With **Times** above 1, a break separates the passes, as a line break does in the message. The gap between passes is not graded, and the target holds it for **Rest at each break**.

### Removed

- The **Pause between repeats** setting.

## v1.13.1 — 2026-10-19

### Fixed

- After an update, a reload no longer hangs on "looking for your last session…" while CWT is open in another tab. The page asks you to close that tab, then opens.

## v1.13.0 — 2026-10-19

### Added

- On the **QSO** page, each line has a play button to hear it again while the microphone is off.
- A QSO that is over has **Play QSO**, which plays both sides with the long pauses cut, and **Download**, which saves it as a WAV file.
- **Play buttons** in the **QSO** settings, under **After a QSO**, sets when the play buttons show: **Never**, **Always** or **At end**. **Show Download** shows or hides **Download**.

### Changed

- On the **QSO** page, the session stops when a QSO ends. **Start** begins the next one.
- The **QSO** page's settings are grouped by subject, **The other station**, **You** and **After a QSO**. Each setting says what it does, such as **How much it sends** for Length, and a line under each choice explains the option chosen.
- The **Practice** page's settings take the same form: **While I record**, **The message**, **Grading**, **The chart** and **On the page**, each setting named for what it does, such as **Shrink long pauses** for Collapse rests. **Listening level** is now **Playback volume** on both pages.
- In the settings, each setting's explanation shows from a **?** at the end of its row, not as a tooltip over the whole setting.

## v1.12.0 — 2026-10-19

### Changed

- On the **QSO** page, the station opens a line with both calls now and then by its own habit, and more often when you do. It no longer sends them at the start of nearly every line.

### Fixed

- With **Lock when I send**, your copy locks at your first character, not a few characters later.
- A sound from the microphone as it opens no longer reads as keying. In **Zen** mode, no dots show before you start.

## v1.11.0 — 2026-10-19

### Added

- **Restart** beside **Continue** on the **QSO** page clears the log and starts a new QSO with a new station.
- **Replay on Continue** in the **QSO** settings sets whether **Continue** sends the station's last line again. It is on by default.

### Fixed

- On the **QSO** page, AGN or QRS after the station answers a question gets that answer again, not the line before it.
- An item of the station's exchange sent back with a `?`, such as `SALEM OR ?`, gets it confirmed, and the station waits for you to go on. It no longer sends its last line again.
- A question sent with more of your exchange gets its answer, and the station goes on in the same line. It no longer waits, or sends again a piece it gave as an answer.
- When the station answers a question and still waits for a piece of your exchange, it asks for that piece in the same line.
- Noise on the microphone input no longer reads as keying, on either page, or locks your **QSO** copy before you finish.

## v1.10.2 — 2026-10-19

### Development

- The QSO tests run on a fake clock, in seconds, in the dom tier. One QSO still runs in real audio in the browser tier.

## v1.10.1 — 2026-10-18

### Development

- The QSO browser tests are in five files, which run side by side.
- The QSO browser tests send their exchange without calls, so a misread call no longer fails them.
- CI runs the browser tests in their own `browser` job, beside `test`.
- The mic debug transcript also logs the audio track's settings, skipped audio, clicks, the level, each **QSO** over and the live copy's passes. It and the last two minutes of over audio are always kept in memory, and `__cwtMicDebug(true)` in the console, or `?micdebug`, prints them and shows **Save log** and **Save audio** on the **QSO** page.

## v1.10.0 — 2026-10-18

### Added

- Paste a QSO with notes such as `(your call)` or `(your QTH)` into a drill, and each note goes in as its slot. In **Intended message** and **New session**, it goes in as your value from **User**.
- A warning names a note whose value is not set, with a link to **User**. In **Intended message**, the note fills in once the value is set.

### Changed

- A banner at the top of the page lines up with the header.

### Fixed

- A message pasted into **Intended message** keeps its line breaks as breaks.

### Development

- Claude runs `make pr` when the contributor asks for it in that message.

## v1.9.0 — 2026-10-18

### Added

- A **QSO** page, opened from the **Practice** and **QSO** switch in the header. Call CQ, and a made-up station answers in CW and works you through report, name and QTH to 73, with an example QSO to show what to send.
- The station words its replies differently each time, and goes on only once you have sent back each part. It asks again when it cannot copy you, answers NAME?, QTH?, RST? or part of its call with a ?, and takes a correction after the error sign.
- QRS makes the station send its last line again, slower, and QRQ makes it send faster. QRS 12 or QRQ 20 asks for that speed.
- **Station text** in the **QSO** page's settings sets what shows of the station's lines: **Whole**, **As sent**, **Blurred**, **Copy** or **Off**. **Blur call with copy** blurs the station's call while its text is not shown.
- With **Copy**, you type what you hear, and your copy is graded against the station's line, character by character. **Once locked, show** sets what shows of it before the QSO ends.
- The **QSO** page's settings set **Length** (**Mixed** varies it), **Copy** (**Lenient** or **Strict**), **Your text**, and **Speed** for each side, which shows the speed each line was sent at. The speed sliders and the **Audio** settings, **Calibration** among them, are the practice page's, and either page sets them for both.
- The station's call stays out of the log's labels until you have copied it.
- A reload keeps the **QSO** page's log. **Pause** (Enter) stops listening, and **Continue** (R or Enter) goes on with the QSO, with the station's last line played again.

### Changed

- **Follow**, **Live grading** and **Live progress** read your sending through the **Calibration** you choose, as the review does afterwards.

## v1.8.1 — 2026-10-15

### Changed

- Hovering a track's name on the chart shows its play button, for any track, and the button lights under the pointer. Only the button plays, and on another run it picks that run up and plays it in one click.
- While a take records, the controls, scores, tables, settings and header buttons are locked. **Stop and review**, **Restart** and **Cancel** stay.
- The characters on the chart are labeled in larger, white text in every view.

### Fixed

- With a button focused, space presses the button instead of playing the selection.
- Play buttons no longer play audio over a take that is recording.
- Dropping a run while audio plays no longer leaves the audio and the cursor running on the next run.
- While pacing, a rest in the message sits right after the text before it, and the cursor slows through it instead of jumping past an empty stretch.

## v1.8.0 — 2026-10-14

### Changed

- The start screen leads with **Start practicing**, and Enter presses it, with the microphone, its calibration and **or open a recording** under it. Recording and the intended message are on the practice screen only.
- A returning visit skips the start screen and opens on the practice screen.
- Before the browser allows the microphone, the record button reads **Allow microphone**.
- The calibration setup sits on a card, with left-aligned text. **Keyer speed** and **Microphone** sit side by side, and the microphone is named even when there is only one.
- The calibration result sits on a card too. A failed one says **Let’s try that again…**, and **Your setup** names the speed it judges, such as **At 25 wpm**.
- A successful calibration says **Success!**, and a short tail is rated **Excellent**.
- When the calibration drills disagree but the setup is fine, the result says so and asks only for a new recording.
- A calibration result with nothing to save no longer shows the **With this calibration** chart.
- A user icon beside the settings cog opens **Configuration**, in place of the **Advanced** button. It shows whether the settings are open or not.
- **Configuration** sits on a card like the calibration screens, with **Done** at the bottom. A switch shows one part at a time: **User**, **Drills** or **Calibration**.
- **Need help?** explains how to get your keying into CWT in shorter, plainer words.
- On the practice screen, the header, the chart settings, the speeds and message, and the scores sit on panels like the rest of the app.
- Under **Calibration recordings**, a recording saved as a calibration shows that calibration's name, and **Save** puts the name at the front of the file.

### Fixed

- The list of calibration prompts no longer runs into its border.
- Opening the settings no longer shifts the page sideways when a scrollbar appears.
- A successful calibration's explanation no longer contradicts the correction it found.
- Clicking the charts on a calibration result plays the target or your recording. The note under a single chart no longer says **Both**.
- A calibration result has a play button for every drill, named, rather than **Other keying**. A drill with nothing in it is grayed out, and its tooltip says it was not captured.

### Development

- On the dev server, `?calexample` lists one real calibration for each result, and `?calexample=success`, `clean`, `noisy` or `failed` opens one. Builds leave it out.
- Raise `LANDING_VERSION` in `app/src/ui/Landing.tsx` to show the start screen once more to returning visitors.

## v1.7.0 — 2026-10-14

### Added

- **Plain**, **Paced** and **Zen**, beside the record button, pick how the next take records. They replace the **Zen mode** and **Pacing cursor** checkboxes.
- In **Plain** mode, the take stops itself a second or so after the last character, and a message wider than the chart slides the next word into view as you begin a word's last letter. **Follow**, under **Recording modes** › **Plain**, turns both off.
- **Live grading**, under **Recording modes** › **Plain**, puts a dot under each target character on the chart as you key it. The dot turns blue if you sent the character right and red if not.

### Changed

- **Settings** groups its settings in sections: **Audio**, **Target**, **Grading**, **Chart** and **Page**, and **Plain**, **Zen** and **Pacing** under **Recording modes**.
- A setting that another setting rules out stays in place, dimmed, and its tooltip says why.
- **Microphone**, **Calibration**, **Listening level** and **Loop** are in **Audio**, under **Settings**.
- **Ignore character construction** is now **Spacing only**, and **Clock axis while pacing** is now **Clock axis**.
- The track that plays always shows its stop button on the chart.
- A first visit starts at 25 wpm, with a **Repeat pause** of 5 s, and with **Spacing only**, Zen's **Live progress** and Plain's **Live grading** on.

### Removed

- The **Your sending** and **Target** buttons, the stop button above the chart and the playback clock. Play and stop a track from the chart, or press space or T.
- The flash card and **Word preview**.

### Fixed

- A reload on the practice screen stays there, even before anything is recorded.
- A reload keeps the chart's zoom.
- A reload keeps **Settings** open if it was open.

## v1.6.0 — 2026-10-13

### Added

- **Live progress**, under **Zen mode**, turns each character of the message blue as you start to key it. The take stops itself a second or so after the last character.
- **Live grading**, under **Live progress**, puts a dot under each character, in place of the blue letters. The dot turns blue if you sent the character right and red if it was wrong or left out.

### Changed

- **Zen mode** stays on when you reload the page or come back later.

### Development

- `source-map-js` is updated to 1.2.2.

## v1.5.0 — 2026-09-29

### Added

- Drag along the ruler to pick a range of the target's characters to play. The range stays on those characters when you pick another run or the target.
- With a range picked, **Your sending**, **Target**, space and a click inside the range play only the range.
- Esc stops playback. With nothing playing, Esc clears the range.
- **Loop**, or L, replays the range or the whole track each time it reaches its end.
- N and P pick and play the next and previous track, in the order the rows are drawn. P on the first run plays the target, and N on the target plays the selected run.
- The name of the track in hand, at the left of the chart, shows a play button while the pointer is over it. It shows a stop button while that track plays.

### Fixed

- A click on the ruler while the target plays now plays the target from that point. It no longer restarts the target.

## v1.4.0 — 2026-09-28

### Added

- Daily Sending › Warm Up ends with a drill of the first four warm-ups, with a break between each. Daily Sending › Exercise ends with all four exercises the same way.
- **Edit** on a custom drill in Configuration › Drills loads it into the text box. **Save changes** updates the drill in its place in the list.
- An **Insert slot** menu adds a slot, such as `{rig_model}`, at the cursor in a custom drill. An **Insert** menu in **New session** adds a value from User, such as your callsign.

### Changed

- **New session** opens with **Times** at 1.

### Fixed

- A recording no longer cuts off at five minutes while the message is still being sent. It finishes itself 30 s after the target's end.
- A correctly sent character shows as the intended text spells it, in a run's caption and in **Decoded**. For example, a keyed `<DN>` shows as `<DN>`, not `/`. The built-in drills write `/` in place of `<DN>`.
- The target row shows no caption over an extra character. It no longer shows a dot there.

### Development

- `CHANGELOG.md` holds one entry per release. A branch writes its entry under Unreleased, and `make bump` moves it under the new version. CI fails a release with no entry.
- `make pr` bumps the version, pushes the branch, and opens or updates its pull request. The body is the branch's changelog entry.
- `make release` uses the entry as the tag message and the GitHub release notes. It stops unless the branch's pull request is merged.
- `CLAUDE.md` describes the contributor workflow and the changelog rules. `/changelog-check` checks a branch's entry against its diff.
- Claude suggests a one-line commit message for each staged part.

## v1.3.0 — 2026-09-27

### Added

- Custom drills. Write and save your own in Configuration › Drills. They show under **Custom** in the drill picker and take the same slots, such as `{callsign}`.
- Breaks. A line break in a drill or message is a long pause, so one drill can hold both sides of a QSO. The pause is never graded.
- A **Timing** row in the cog panel: Delay start, Break length (default 3 s) and Repeat pause (default 0 s).

### Changed

- Delay start moved from Practice aids to the Timing row.

### Development

- CI fails, in place of skipping the deploy, when the commit a push to main started from is missing from the clone.

## v1.2.0 — 2026-09-27

### Added

- **Fit WPM** sets both target speeds to the selected run's measured speeds.
- **Ignore character construction** grades only the gaps between characters and words.
- The grade strip shows one verdict for each character and one for the gap before it. It also shows in the absolute time view.
- An alphanumeric warm-up drill: each letter and number sent three times.
- Downloads name the run and both target speeds, for example `microphone-run2-25wpm-10farns-yours.wav`.
- The header stays pinned to the top of the page.

### Changed

- Every run shows its number and a delete button. Deleting the only run leaves an empty session.
- Opening the settings from down the page scrolls up to them. Closing them scrolls back.

### Fixed

- The measured character speed read high: a keyer at 25 WPM read 27. Character and Farnsworth speeds now read true.
- Advanced no longer covers Calibrate. A long microphone name no longer runs off the page.

## v1.1.1 — 2026-09-26

### Fixed

- A prosign caption at the end of a message, such as `<SK>`, is no longer cut off.
- An unknown pattern decodes as `▯`, not `?`, so it never grades as a correct question mark.
- Speeds are saved, and the practice page and calibration share them. A deploy no longer resets your settings.

### Development

- `make release` updates main, tags and pushes the version, and offers to delete the merged branch.
- A change that touches no build input needs no version bump and deploys nothing.

## v1.1.0 — 2026-09-26

### Added

- Drills. A **Drill** picker in New session and in the review. The catalog has Daily Sending (Warm Up, Exercise, Drill) and QSO (CQ, Name & QTH, Exchange), from the CW Academy Fundamental curriculum.
- User details in Configuration: name, callsign, QTH, rig and more. Drills fill slots such as `{callsign}` from them.
- **Advanced** beside the cog opens Configuration.
- The prosign `<DN>`.

### Fixed

- The prosign drill sends each run of five as one word.
- The calibration picker sits in the button row.

## v1.0.2 — 2026-09-20

### Added

- `?micdebug` in the URL shows the microphone state on screen.

### Changed

- Buttons use SVG icons in place of Unicode glyphs.

### Fixed

- Microphone access on iOS Safari. The access step clears after a grant.
- Each screen opens at the top.
- The landing callsign no longer overlaps the wordmark on narrow screens.

### Development

- `make dev-device` serves the dev server over HTTPS on the LAN, so a phone can use the microphone. `make uninstall:cert` removes the certificate.
- The dev server serves only `app/`, `node_modules/` and `package.json`. Before, any device on the LAN could fetch any file in the repository.

## v1.0.1 — 2026-09-20

### Added

- **Grant Mic Access** on the landing screen when the browser has not granted the microphone. A denied microphone shows a warning.
- A touch drag pans the chart. Page scroll and pinch zoom work over it.
- A new "CW" icon. The footer version links to the repository.

### Fixed

- Below 700px the review header wraps instead of squeezing.
- A take opened from a file shows Calibrate beside the device picker.
- The record button no longer flashes live before the device list loads.

### Development

- `make icons` builds the `.ico` and PNG icons from `app/public/favicon.svg`.
- Node 24.

## v1.0.0 — 2026-09-19

The first release. Key into a microphone or a loopback device, and cwt measures every dit, dah and gap against a perfect sender at the same speed.

### Added

- Recording, decoding and grading in the browser. Audio never leaves the machine.
- A chart of your sending against the target, in per-character, absolute-time and overlay views, with a drift strip. Click a character to hear it.
- Sessions. Attempts stack against one target. **Show** and **Sort** pick which runs the chart draws.
- Consistent and Accurate scores, a deviations table and a JSON report.
- Practice aids: pacing cursor, flash card and zen mode. **Times** repeats the message within one take.
- Farnsworth timing, from the KE3Z model.
- Calibration, which removes the delay a room adds to every key release.
- Open WAV, MP3, M4A, FLAC or OGG files, or drop them on the page.
- The session and the last ten recordings survive a reload.

### Development

- CI tests every pull request and deploys every merge to main that changes a build input.
- `make bump` sets the version from the branch prefix: `feat/` is a minor, `fix/` and `chore/` are patches.
