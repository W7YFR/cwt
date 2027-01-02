# Contributing

## Workflow

The contributor runs the release steps, and may ask Claude to run `make pr`,
merge the pull request or run `make release`. Claude may create the branch,
since starting a task starts there. Claude commits only when the contributor
asks for a commit in that message, never on its own: every commit needs human
review first. An earlier ask does not carry over. Claude runs `make pr`,
merges the pull request and runs `make release` on the same terms: only when
the contributor asks for it in that message. Claude merges only when CI is
green. Otherwise Claude never pushes, and never opens, edits or merges a pull
request. Claude never runs `make bump` or `make tag`.

`make release` asks to delete the local branch, and it cannot read an answer
when Claude runs it. After it fails at that prompt, Claude deletes the merged
branch with `git branch -d`.

When asked, Claude stages work for review. Work on several changes at once
can then be committed in parts: Claude stages the hunks for one part, and the
contributor reviews and commits it, or asks Claude to. Staging changes only
the index. Claude never resets or moves the branch. A commit message, by
Claude or suggested by Claude, is one line: a type prefix and a summary,
such as `fix: caption a matched prosign`. It has no body and no trailer.

1. Claude or the contributor branches from `main` with a type prefix:
   `feat/` (minor), `fix/` or `chore/` (patch). The prefix sets the version
   bump, so pick it from what the change is.
2. Claude implements the change and writes the `CHANGELOG.md` entry as the
   work lands. The contributor reviews each piece, and commits it or asks
   Claude to.
3. The contributor may ask for `/changelog-check`, which verifies the entry
   against the diff.
4. The contributor runs `make pr`, or asks Claude to. It bumps the version,
   pushes, and opens the pull request. The title is `[TYPE] vX.Y.Z`. The body
   is the branch's changelog entry. A second run updates the pull request.
   When the branch changes how the app looks, Claude then adds screenshots to
   the body. See "Screenshots" below.
5. The contributor merges when CI is green, or asks Claude to.
6. The contributor runs `make release`, or asks Claude to. It updates `main`,
   tags and pushes the version with the entry as its notes, and deletes the
   merged branch.

A branch that touches no build input releases no version and needs no bump.
The contributor names its pull request with `make pr TITLE="..."`. The build
inputs are `BUILD_INPUTS` in `scripts/version.mjs`.

### Dependency updates

Do not commit on a Dependabot branch. When Dependabot commits again, it can
force-push over your commits, and its branch name gives no type. Take the
update to a `chore/deps-<name>` branch from `main` instead. Cherry-pick the
Dependabot commit, or run `npm install <name>@<version>`. Updates open at the
same time can go on one branch. Write the Development entry, such as
`- Vite is 6.4.5.`, then run `make pr`. Dependabot closes its own pull request
when the update reaches `main`.

### Screenshots

A pull request that changes how the app looks shows the change. After
`make pr`, Claude adds a `## Screenshots` section to the end of the pull
request body.

- Capture each changed screen, control, dialog and state from the dev server.
  Mute the page before anything can play.
- Use a stand-in for hardware, such as `__cwt.mockVail()`. Never use the
  contributor's own device.
- Crop each image to the part that changed.
- Upload the images with `gh pr edit <number> --body-file <file> --attach
  <image>`, one `--attach` per image. In the body file, give each image a
  one-line caption and a reference such as `![alt text](./dialog.png)`. The
  upload rewrites each reference to the uploaded image.
- Never push images to a branch, and never commit them.
- `make pr` keeps the section when it updates the body.

## Changelog

Every branch adds an entry to `CHANGELOG.md`. The entry is also the pull
request body, so it is the only written description the change gets.
Screenshots go under it.

### When

Write or update the entry as the work lands, in the same session. Do not wait
for the end of the branch. Before the contributor runs `make pr`, the entry
must match the final diff.

### Where

Under `## Unreleased`, at the top. Never write a version heading. `make bump`
moves the text under `## vX.Y.Z — YYYY-MM-DD` in the release commit.

Other branches may have merged entries under `## Unreleased` that no release
has carried yet. Add to those groups. Do not edit their bullets.

### Shape

```
### Added

- **Fit WPM** sets both target speeds to the selected run's measured speeds.

### Fixed

- A prosign caption at the end of a message, such as `<SK>`, is no longer cut off.

### Development

- `make icons` builds the `.ico` and PNG icons from `app/public/favicon.svg`.
```

- Groups in this order, each only if it has items: Added, Changed, Removed,
  Fixed, Development.
- Added, Changed, Removed and Fixed are for people who use the site.
- Development is for contributors: the build, CI, `make` targets, the dev
  server and tooling. A branch that touches no build input writes only here.
- One bullet per change. One or two short sentences.
- Bold a control's name as the app labels it.
- A fix says what the user saw go wrong, not the cause.

### Brevity

- No tests, refactors, file names or function names outside Development.
- No reasons, mechanisms or history. Say what changed, not how.
- No numbers unless the reader sees them (a default, a speed, a width).
- One term per concept, the term the app uses.
- If a bullet needs a third sentence, cut it.
- Merge small related changes into one bullet.

## Writing style

For comments, commit messages and changelog entries. Model it on ASD-STE100
simplified technical English:

- One idea per sentence.
- Short declarative sentences.
- Active voice, present tense.
- No filler, no hedging, no preamble.
- One term per concept. Reuse the same word for the same thing.

## Settings

A setting is a field of `Prefs` in `app/src/io/storage.ts`. When you add,
rename or remove one, check the two places that handle every setting.

- Reset settings resets every field to its default, except the fields in
  `KEPT_ON_RESET`. Add a field there when it is the user's own: who they are,
  what they gave a page, or what they saved.
- Share links carry the fields in `WIRE` in `app/src/io/share.ts`. Each
  field has a wire name, or null when it never goes in a link. A field about
  the user or this computer, or one that turns on a download, is null. The
  app does not compile until the field is in `WIRE`.
- A `copy*` or `qso*` field joins its page's link by its name. A setting of
  the Send page goes in `SEND` by hand. A choice of the Echo page is a key of
  the `echo` field: it goes in a link unless it is in `ECHO_YOURS`.
- A field that goes in a link also gets a row in `app/src/ui/shareRows.ts`:
  its name as the page shows it, and its value. The sheet a link opens lists
  these rows.
- Never reuse a removed field's wire name. A link made before would read as
  the new field.
- Update the tests: `app/test/dom/settings.test.tsx` for Reset settings, and
  `app/test/pure/share.test.ts` and `app/test/dom/share.test.tsx` for links.

## The app's own controls

Every tooltip, alert, modal, prompt, confirm and menu in the app uses the
app's own component. Never use the browser's.

- A tooltip: the `help` of a settings control, `TipButton`, `TipText` or
  `useTip` (`app/src/ui/Controls.tsx`). Never a `title` attribute.
- A modal, prompt or confirm: `Dialog` and `DialogButtons`
  (`app/src/ui/kit/Dialog.tsx`), with `overdrawer` when it opens over
  Settings. `Dialog` opens in `Modal`, a native `<dialog>`: it keeps focus
  inside, makes the page behind inert, closes on Esc and gives focus back.
  Never `alert`, `confirm`, `prompt`, `Modal` by itself or a `<dialog>` of
  your own.
- A message that stays on the page: `Banner` (`app/src/ui/kit/Banner.tsx`).
- A menu: `MoreMenu` (`app/src/ui/Toolbar.tsx`).

## The UI kit

Pages are built from the shared parts in `app/src/ui/kit/`. A page gives a
part its data. The part owns its markup and its CSS. A part drawn by hand on
a page drifts from the same part on the other pages.

- The page: `PageFrame`, the page's header, settings and main area.
- The status line: `StatusHead`. Scores: `Stat` and `StatRow`.
- The run buttons: `RunControls`. **Stop** is always shown, and is off when
  nothing runs.
- Log lines: `LogLine`, with `LineEnd`, `LineSpeed`, `PlayLineButton`,
  `EditLineButton` and `LineButton`.
- What the marks under a graded copy mean: `MarkLegend`, by the log.
- Dialogs and banners: `Dialog`, `DialogButtons`, `CloseButton`, `Banner`.
- Saved lists in Settings: `SavedList`, `SavedRow` and `RowName`. A list
  says **Delete**, and adds or edits an item in a dialog.
- Fields: `Field` for a label over a control, `FieldHead` for a label with
  controls beside it. A settings group: `Section` (`app/src/ui/Controls.tsx`).
- The chips: `SpeedChip`, `PaddleChip` and `BandChip`. Speed and Paddle
  lock while a page records or plays.

Rules:

- Before you build a part of a page, find it in the kit, and use it.
- When the kit has no such part, add it to the kit, with its CSS, then use
  it. Do not build it on the page, even for one page.
- When a kit part does not fit, add a prop to the part. Do not copy the part
  and change the copy.
- CSS sizes come from the tokens in `:root` in `base.css`: `--fs-*` for
  type, `--sp-*` for gaps, `--r-*` for corners. Never write a new px size.
- Two tests guard this. `app/test/pure/kit-classes.test.ts` fails when a
  page writes a kit part's class itself, or opens `Modal` itself.
  `app/test/pure/css-tokens.test.ts` fails on a new px size in `base.css`.
  Fix the code, not the test. Add to a test's allowed list only for a real
  exception, with the reason.
