# Docs screenshots: agent how-to

Every screenshot in the user docs is captured by script from an entry in the
**capture list**, `docs/src/screenshots.ts`. Pages show an entry by ID with the
`<Screenshot>` component. Images are committed in `docs/src/assets/screenshots/`,
never taken by hand. Builds use the committed images as they are and never
capture: refreshing them is a step you run (below), then review and commit.

## When a page needs an entry

User-facing pages get screenshots: Stock opname (`stock/`), Barcode printing
(`labels/`), Access, Install helper and Troubleshooting. Developer and
deployment pages (local setup, Cloudflare, migrations, Docker, connect helper,
permissions) get none. Install helper and Troubleshooting have none so far: their sections
are command-line steps or rules, with nothing on screen to find.

Judge each section of a user-facing page on its content:

- **None**: the section explains a rule, a concept or a sequence with nothing
  on screen to find.
- **One, cropped**: the section points at a specific dialog, panel, table or
  button. Crop to that element so the part being explained is easy to spot.
- **One, full-screen**: the overall layout is the point, typically the first
  section on an unfamiliar page.
- **Several**: the section walks through distinct screens or states (before and
  after a step, one per tab). One per screen the reader has to find.

A changed screen means its existing entries still apply: update the entry's
`screen` or `crop` when the path or element moved, and the `alt` and `caption`
in both languages when what the image shows changed.

## Capture-list entry

Add the entry to `SCREENSHOTS` in `docs/src/screenshots.ts`. The `Screenshot`
type there is the field reference; in short:

- `id`: stable, unique, kebab-case, named after the screen (`opname-session-list`).
  Pages refer to it; renaming means editing every page that uses it.
- `source`: `'app'` (this app) or `'accurate'` (Accurate Online, see below).
- `perLanguage`: `true` for app entries, captured once in English and once in
  Indonesian. Accurate entries are `false`: one image shared by both languages.
- `screen`: what to open. For the app, `{ path }` on the local app; for Accurate, `{ module }` (see below).
  Tabs with a URL go in `path` (`/barcode?tab=designer`).
- `screen.session` (optional, app only): `'counting'`, `'submitted'` or
  `'verified'` opens that mock Opname Session from Select Session
  (`path: '/opname'`). A Submitted or Verified Session opens on Track &
  Dispatch; the counting one opens on Stock Opname, read-only: start the steps
  with a click on **Take over** to capture it as the lock holder.
- `screen.steps` (optional, app only): what to do on the screen before the
  capture, in order: `{ click }`, `{ fill, text }`, `{ select, value }`,
  `{ upload, file }` (a mock file built from the dataset, see `MockUpload`),
  `{ press, key }` (a key such as `Enter` in a field), `{ hold, until }` (holds
  Space on a button until `until` shows: the camera's Hold to scan) or
  `{ waitFor }`. Use it to open a panel, a dialog, a filter or an edit row.
  Steps must never save, delete or confirm anything, unless the entry sets
  `restoreData` (below). The language is switched
  before the steps run, so each target (`Target`) must work in both languages:
  - a selector string: an ID, a `data-*` attribute, a stable class, or mock
    data such as an item code (`tr:has-text("VGM772")`); add an ID to the app
    element if it has none;
  - `{ role, name }` or `{ label }` with the app's UI text key from
    `src/i18n/en.ts` (`{ role: 'button', name: 'localCount.takeover' }`),
    resolved to the label in the capture language. Never a literal label.
- `restoreData: true` (optional, app only): for a screen that exists only after
  a write, such as the Last Scan card, which needs a counted scan. The steps
  may then count, or press Enter to save. The capture copies the seeded data
  before the first capture (`snapshotData` in `local-app.ts`) and puts it back
  after each capture of such an entry (`restoreData`), so the other entries,
  the other language and repeat runs see the same data. Don't use it to skip
  adding data the screen needs to the mock dataset.
- `crop`: `{ selector }` of the element to crop to, or `'full-screen'`
  (1280×800 viewport). Prefer a stable selector (role, `data-*`, an ID) over
  layout classes. When the panel has none, give it an `id` in the app
  (`#opname-dispatch-panel`).

Toasts and the Solid dev toolbar are hidden in every capture, and focus and
hover are cleared after the steps. `scripts/docs-screenshots/ui-text.test.ts`
fails when a step names a UI text key that does not exist in both languages.

The file is loaded by Astro, Vitest and Node type stripping: keep it free of
imports and of TypeScript that needs compiling (enums, namespaces).

## Using it in both languages

Every app entry is referenced from the English page and from its Indonesian
copy at the same path under `id/`. The page must be `.mdx`; rename a `.md`
page with `git mv` in both languages and fix links if needed.

```mdx
import Screenshot from '../../../components/Screenshot.astro';

<Screenshot
  id="opname-session-list"
  alt="Stock Opname page on the Select Session step: search and status filter above the list of Opname Sessions."
  caption="Select Session lists the Opname Sessions you can open."
/>
```

- The import path is relative to the page; Indonesian pages are one folder
  deeper (`../../../../components/Screenshot.astro` under `id/stock/`).
- `alt` describes what the image shows, for screen readers; `caption` is the
  visible line under it. Write both in the page's language, using the glossary
  terms (`GLOSSARY.md`) and the UI labels as they appear in that language.
- Place it right after the paragraph that names the screen.
- A missing image renders nothing, so the page reads fine without it.

## Running the capture

```sh
pnpm docs:screenshots                         # every entry
pnpm docs:screenshots --only app              # app entries only (no Accurate login)
pnpm docs:screenshots --only opname-session-list,barcode-quick-scan   # these IDs
pnpm --dir docs dev                           # look at the pages with the new images
```

The command starts the app locally in no-sign-in mode against a throwaway
database, loads the mock dataset and captures each selected app entry in English
and Indonesian with headless Chromium. If Chromium is missing, run
`pnpm exec playwright install chromium`. `pnpm build` and `pnpm dev` never
capture.

It captures into a temporary folder, then updates `docs/src/assets/screenshots/`
(`publishScreenshots` in `publish.ts`):

- an image is written only when its picture differs from the committed one
  (per-pixel differences up to `RENDERING_NOISE` are anti-aliasing and ignored),
  so an unchanged screen leaves git untouched;
- a skipped or unselected entry keeps its committed image;
- an image whose entry left the capture list is deleted.

Repeat runs give the same pictures: seeded timestamps are set to `PINNED_TIME`
and the sidebar's version, commit and build date are fixed (`local-app.ts`).
Accurate shows its own server dates, so its images can change on any run.

Then `git status` shows what changed. Look at every written image: right screen,
right crop, right language, data visible, no real name or email. Commit the
images with the change that needs them.

### Reading the report

It prints a line per written or removed image, a warning per skipped image, and
a summary:

```
written screenshot opname-session-list.en.png
warning: skipped screenshot opname-session-list.id.png: capture failed (locator.screenshot: Timeout 30000ms exceeded…)
docs screenshots: 1 written, 49 unchanged, 1 skipped (committed image kept), 0 removed
```

A skipped image exits 0 (its committed image stays); a crash exits 1 with
`docs screenshots failed: …` and changes nothing (for example an unknown
`--only` word).

- **Every image skipped, "headless Chromium is not available"**: install
  Chromium (command above).
- **Every image skipped, "the local app did not start"**: the app or its local
  Worker failed; run `pnpm dev` to see the error.
- **One image skipped, "capture failed (… Timeout 30000ms …)"**: the `crop`
  selector or `screen.path` matches nothing on that screen (a missing selector
  waits the 30 s default). Fix the entry, or the screen if it broke.

A new entry has no committed image until a run captures it, so read the report:
the consistency test fails until it is committed.

## Mock data

Screens show a fixed, fictional mock dataset seeded into the local app before
capture. When a screen needs data that the dataset lacks (a session state, a
Pending Dispatch, a print queue), add it there rather than in the capture
script. See `.scratch/docs-screenshots/issues/02-mock-dataset-and-app-seed.md`.

- Fixture: `mock-data/fixture.json` (types and `loadFixture()` in
  `mock-data/fixture.ts`). Its `app` section holds one Opname Session per state
  (counting, submitted, verified) with counts and Pending Dispatches, and the
  print queue.
- Seeding: `seed-app.ts` loads it into the local app through the app's own
  import forms and server functions before capture. The counting session's
  Counting Lock belongs to the seeding browser, which is why capture steps take
  it over.
- Upload steps build their files from the fixture too (`MOCK_UPLOADS` in
  `capture.ts`): the print queue list and the Accurate-format Snapshot and
  Tracking Reference workbooks (`mock-data/accurate-reports.ts`).

## CI

Builds never capture. The CI `docs` job in `.github/workflows/ci-deploy.yml`
runs `pnpm docs:build` (the Astro build, with the committed images) alongside
the tests and uploads the result as the `docs` artifact; `worker-build` and `image`
reuse it through `DOCS_PREBUILT_DIR` and `prebuilt-docs/`. No browser and no
Accurate secrets there.

The **Refresh docs screenshots** workflow (`.github/workflows/refresh-screenshots.yml`,
run by hand from the Actions tab) is the button for people who don't run the
capture locally: it runs `pnpm docs:screenshots` (all, app, accurate, or
chosen IDs) under `xvfb-run` with the `ACCURATE_EMAIL` and `ACCURATE_PASSWORD`
repository secrets and `DOCS_ACCURATE=1`, then opens or updates a pull request
from `docs/refresh-screenshots` with the changed images. One refresh runs at a
time. GitHub's runner renders fonts differently from a local machine, so
switching between local and workflow refreshes changes every image once.

## Consistency test

`scripts/docs-screenshots/usage.test.ts` (part of `pnpm test`) fails when:

- a capture-list entry is used by no page,
- a page uses an ID that is not in the capture list,
- an app entry is used in only one language,
- two entries share an ID.

It also fails when an entry has no committed image in `docs/src/assets/screenshots/`,
or an image there has no entry: run `pnpm docs:screenshots` and commit.

Each failure message names the file to edit and the fix. Run it alone with
`pnpm test --run scripts/docs-screenshots`.

## Accurate Online screenshots

Accurate entries (`source: 'accurate'`, `perLanguage: false`) show Accurate's
Indonesian-only screens and are shared by both languages. Account safety, always:

- Use only the Accurate test account from `ACCURATE_EMAIL` and
  `ACCURATE_PASSWORD` in `.env`; never print or commit the values.
- Open or create only the docs Data Usaha with the fixed docs name. Every other
  Data Usaha on the account, including the existing test company, stays closed.
- Save forms only in the one-time seed step; captures open screens and forms
  and leave them unsaved.
- Crop every capture below Accurate's top bar, so no account name or email shows.

### Adding an Accurate entry

`screen` is `{ module, steps? }`: the Accurate module as in its menu link
`#<module>` (for example `accurate__inventory__stock-opname-order`, which opens
a new, unsaved Perintah Stok Opname form), and what to do there before the
capture (`AccurateStep`). Steps are Playwright selectors on the whole page,
because Accurate's dialogs and menus sit outside the module:

- `{ click }`, `{ waitFor }`, `{ pause }` (milliseconds; for report output,
  which renders in an iframe);
- `{ pick, text }`: type into a Cari/Pilih lookup and choose the first result
  containing `text`;
- `{ fill, text, press? }`: type into a field, then press a key (`Enter`);
- `{ upload, file }`: click the control that opens the file chooser and give it
  a mock workbook built from the dataset (`AccurateUpload`).

Find records by the Keterangan the seed gave them (`.slick-row:has-text("(Selesai)")`),
not by number. Steps must never save, delete, process or memorize; the
capture refuses a step that clicks such a control (`unsafeStep`, checked for
every entry in `accurate.test.ts`) and aborts any write request anyway. Every
target naming Memorize (the report toolbar's Memorize button, its dialog) is
refused, except the Daftar Laporan **Memorize** category that lists the
memorized reports (`MEMORIZED_REPORTS_CATEGORY`, exactly
`#module-accurate__report__report >> text="Memorize" >> visible=true`). Opening a
form, choosing values, importing a workbook into an unsaved form and opening
Modifikasi without Simpan are fine.

`crop` is `{ selector }` (`#module-<module>`, or a dialog such as
`.window:visible:has-text("Kolom Digunakan")`), or `'full-screen'`; either way
the image starts below the top bar. The image is `<id>.png`. Using it on one
language's page is enough for the consistency test, but use it on both pages
like any other entry.

Each entry opens in a fresh page of the docs Data Usaha. Accurate keeps unsaved
forms as `draft-module-*` drafts in localStorage and reopens them; the capture
drops them on every load, so no entry shows another entry's form.

**Personal data.** Accurate shows the account holder's real name in forms and
lists (Perintah Stok Opname **Dikerjakan oleh**, Riwayat Hasil Stok Opname,
user lookups). Before every capture the script reads that name from the top
bar and paints over every element, in the page and its frames, whose text or
value contains the name, a part of it or the account email (`privateTerms`).
Still look at every Accurate image you add: no real name or email may show.

Screens show only what the docs Data Usaha holds, which is its one-time seed
(below), never a form saved during capture. A screen that needs another record
gets it from the seed.

### The docs Data Usaha seed

`scripts/docs-screenshots/accurate-seed.ts` (`seedDocsDataUsaha`) fills the docs
Data Usaha from the same mock dataset as the app (`mock-data/fixture.json`), so
Accurate screens show the app's items, warehouses, Lot and Serial Numbers. It is
the only step that may save, and only to the docs Data Usaha:

| Record | How |
| --- | --- |
| Gudang `GUDANG PUSAT`, `GUDANG CABANG BARAT`, `GUDANG CABANG TIMUR` | Gudang form (Accurate has no warehouse import) |
| The 20 items | Barang & Jasa → Impor dari Excel |
| Opening stock per warehouse with Lot and Serial Numbers and Expiration Dates | one Penyesuaian Persediaan, Rincian → Impor Barang, Keterangan `Saldo awal mock data docs` |
| Perintah Stok Opname in **Dalam Penghitungan** for the app's counting session warehouse | order form, then Hasil Stok Opname → Ambil → Impor dari Excel with that session's counts |
| Perintah Stok Opname **Selesai** for the app's verified session warehouse | same, with a Hasil equal to the book stock, then Proses Opname (no stock change) |
| Memorized report `Kuantitas Barang per Gudang (Snapshot)` | Daftar Laporan, modified as `stock/sessions` describes, then Memorize |

The workbooks come from `mock-data/accurate-imports.ts`, laid out under the
header rows of Accurate's own import templates, committed in
`mock-data/accurate-import-templates.json` (seam B checks them in
`accurate-imports.test.ts`). When Accurate changes a template, download it again
from the import screen's "Contoh File" / "disini" link in the docs Data Usaha
and update only the header row there.

**Already seeded?** On every run the seed reads the docs Data Usaha back through
its list screens' requests (warehouse names, item codes, the fixed Keterangan of
each seeded record in `SEED_RECORDS`, the memorized report name) and plans only
what is missing (`seedPlan`). A seeded Data Usaha gets no new record; an
interrupted seed finishes what it left out. Never change a `SEED_RECORDS` text:
the seed would no longer recognise its records and add them again.

The request guard (`isWriteRequest`, `allowRequest` in `accurate.ts`) is an
allow-list: every non-GET request is a write unless it is one of the Accurate
read endpoints in `READ_ENDPOINTS` (module definitions, lists and lookups,
dashboard, report output, reading an Excel file into an unsaved form). Requests
to other sites (analytics) count as writes too. While seeding, a write goes
through only when it names the docs Data Usaha's session (`_dsi`); during
captures every write is aborted. When a screen breaks because Accurate moved to
a new read endpoint, add that path to `READ_ENDPOINTS` (and its test) only after
checking it changes nothing. Creating the empty docs Data Usaha
(`createDocsDataUsaha`) is the only write before the guard starts.
A failed seed skips every Accurate entry with
`seeding the docs Data Usaha failed (…)`; their committed images stay.

### Running it locally

Accurate capture runs only when the credentials are present **and** the run
opts in with `DOCS_ACCURATE=1` in the process environment (never read from
`.env`). Without the switch, `pnpm docs:screenshots` skips every Accurate entry
with `Accurate capture is not enabled: set DOCS_ACCURATE=1 …` and keeps their
committed images, even when `.env` holds the login, so a run never logs into
Accurate by accident. The refresh workflow sets it.

Agents may run it with the test account in `.env`, against the docs Data Usaha
only. The capture reads only the `ACCURATE_*` keys from `.env` (or the process
environment, which wins; CI uses secrets of the same names). In a worktree
without `.env`, export them from the main checkout's `.env` without printing
them, then run `DOCS_ACCURATE=1 pnpm docs:screenshots`.

`scripts/docs-screenshots/accurate.ts` (`captureAccurateScreenshots`, called
from `main()` in `capture.ts` after the app entries):

1. Logs in with headless Chromium. If the login asks for a captcha or never
   finishes and a display is available (`DISPLAY`, for example `xvfb-run` in
   CI), it retries once in a visible browser. App entries always stay headless.
2. Looks for the Data Usaha named exactly `Docs Mock Data` (`DOCS_DATA_USAHA`;
   optional override `ACCURATE_DOCS_DATA_USAHA`, which must start with
   `Docs Mock`). If none exists (new account, or Accurate deleted it after the
   trial) it creates it empty; the seed then accepts Accurate's first-run setup. Two with
   that name, or any other name, and it stops.
3. Opens that card only, checks that Accurate's header names the docs Data
   Usaha, and closes it otherwise.
4. Seeds it if anything is missing (see above), the only time it saves.
5. Aborts every write request (any non-GET request that is not a known read)
   from then on, opens each
   entry's module in a fresh page, runs its steps and captures it below the top
   bar, with the account holder's name and email painted over.

### Accurate lines in the report

All Accurate entries are skipped together, with one reason:

- **"ACCURATE_EMAIL and ACCURATE_PASSWORD are not set"**: expected without the
  test account (most local runs); the committed images stay.
- **"Accurate capture is not enabled: set DOCS_ACCURATE=1 …"**: the login is
  there but the run did not opt in; expected for a plain local run.
- **"Accurate login asked for a captcha / a one-time code"**, **"Accurate
  reports the account as locked"**, **"Accurate rejected the login (…)"**: do
  not try to get past it; report it. Repeated wrong passwords can lock the
  account, so the capture never retries a rejected login.
- **"Accurate is unavailable"**: Accurate is down; try later.
- **"refusing to open a Data Usaha …"**, **"the account has 2 Data Usaha named …"**:
  sort the Data Usaha list out by hand; the capture will not guess.
