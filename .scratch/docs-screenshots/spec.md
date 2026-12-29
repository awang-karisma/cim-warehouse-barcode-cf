# Docs screenshots: scripted app and Accurate Online screenshots in a parallel docs build

Status: resolved (issue 07, ready-for-human, remains open)

> **Superseded in part:** screenshots are now committed and never captured during builds. Wherever this spec says screenshots are gitignored build output, captured by CI or `pnpm build`, captured by release builds logging into Accurate, or that a missing image is not a test failure, the "Update: committed screenshots" section at the end wins. Those lines are marked "(superseded: see Update)".

## Problem Statement

The user docs describe every screen in words only. Warehouse staff following Stock Opname, Barcode printing or Access instructions have to map prose such as "choose **Modifikasi → Kolom Data**" or "open the session's Results tab" onto screens they may not have seen before, in this app and in Accurate Online. The Accurate steps are the hardest to follow: Accurate's interface is Indonesian only, its reports need several modifications before export, and a mistake there corrupts the Snapshot or the result import.

There are no screenshots at all today, and no way to make them. Hand-taken screenshots would go stale the first time a screen changes, may expose real company data, and cannot be produced by the agents that write most of the docs and features. There is also no rule telling agents that a new page or feature needs screenshots, and no check that catches a page referring to a screenshot that does not exist.

The release pipeline is already sequential (tests, then planning, then the Docker image and the Cloudflare deploy each building the docs again), so adding browser work to every build would make releases noticeably slower.

## Solution

User-facing docs pages show screenshots of the screens they describe, both of this app and of Accurate Online. Each section gets as many as its content needs: none, one or several. English pages show the app in English and Indonesian pages show it in Indonesian; Accurate screenshots are shared by both languages because Accurate is Indonesian only.

Every screenshot is produced by a script, never by hand. One command starts the app locally in no-sign-in mode, loads a committed, realistic but fictional mock dataset, and captures each listed screenshot with headless Chromium. On release builds it also logs into the existing Accurate Online test account, opens a new Data Usaha created for docs alone (creating and filling it from the same mock dataset through Accurate's Excel import if it does not exist or has been deleted) and captures the Accurate screens without saving anything. It never opens the account's other Data Usaha, including the existing test company. (superseded: see Update)

Screenshots are built in their own CI docs job that runs alongside lint, typecheck and tests. The Cloudflare deploy and the Docker image copy the finished docs instead of rebuilding them. If any screenshot cannot be taken, the build warns and ships the docs without that image, just as the docs are today, so neither Accurate nor a browser problem can block a release. (superseded: see Update)

AGENTS.md gains a rule, backed by a failing test, that a new or changed page or feature adds its screenshots to the capture list and uses them in both language versions.

See ADR 0001 (scripted Accurate screenshots in a parallel CI docs job) for why scripting was chosen over hand-taken or committed screenshots. Note: the ADR is kept at the main checkout's `.docs/adr/0001-scripted-accurate-screenshots.md` (gitignored); its build-time capture was later partly reversed by "Update: committed screenshots" below.

## User Stories

1. As a counting operator, I want to see a screenshot of the screen a docs section describes, so that I can find the right button without guessing from its name.
2. As a counting operator reading the Indonesian docs, I want screenshots of the app in Indonesian, so that the labels match what I see on my screen.
3. As a counting operator reading the English docs, I want screenshots of the app in English, so that the labels match the docs text.
4. As a warehouse manager, I want screenshots of the Accurate Online screens (Perintah Stok Opname, Hasil Stok Opname, report modification, Excel import), so that I can prepare and finish a Stock Opname in Accurate correctly.
5. As a warehouse manager, I want Accurate screenshots to show the exact report columns and settings the docs ask for, so that my Snapshot export contains the item code and unit the importer needs.
6. As a reader, I want a screenshot cropped to the relevant dialog, panel or table, so that the part being explained is easy to spot.
7. As a reader, I want a full-screen screenshot where the overall layout is the point, so that I can orient myself on an unfamiliar page.
8. As a reader, I want sections without anything visual to explain to stay free of screenshots, so that the docs stay short.
9. As a reader, I want every screenshot to have a caption and description in my language, so that I understand what it shows and screen readers can describe it.
10. As a reader, I want screenshots that never show real company names, prices, staff or account details, so that the public docs leak nothing.
11. As a reader, I want Accurate screenshots without Accurate's top bar, so that no account name or email appears.
12. As a reader, I want docs pages to still work when a screenshot is missing, so that a failed capture never leaves a broken image.
13. As an administrator, I want the screenshots to match the current release, so that the docs never show an outdated screen.
14. As a self-hosting administrator, I want the published Docker image's docs to include the same screenshots as the online docs, so that my staff get the same help.
15. As a self-hosting administrator building my own image, I want the build to succeed without screenshots, so that I do not need a browser or Accurate login.
16. As a developer, I want one command that regenerates every screenshot locally, so that I can check a screen change before pushing.
17. As a developer, I want `pnpm dev` to start without taking screenshots, so that local startup stays fast.
18. As a developer, I want the screenshot command to warn about every screenshot it skipped and why, so that I can tell a missing browser from a broken screen.
19. As a developer, I want app screenshots to work without an Accurate login, so that I can work on app docs alone.
20. As a developer, I want app screenshots to use a fixed mock dataset, so that screenshots are the same on every machine and every run.
21. As a developer, I want the mock dataset to look like real Accurate data (item code patterns, units, Lot and Serial Number formats, Expiration Dates, warehouses), so that screenshots are realistic.
22. As a developer, I want the mock dataset generated once from the shape of real Accurate exports and then committed, so that real files never enter the repository.
23. As a developer, I want the same mock dataset to feed both the app and Accurate, so that items in app and Accurate screenshots match.
24. As a developer, I want the mock dataset to include an Opname Session in each state (counting, Submitted Session, Verified Session), with Pending Dispatches, Tracking References and a print queue, so that every documented screen has data to show.
25. As a release maintainer, I want screenshots and docs built in a separate CI job running alongside tests, so that releases are not slower.
26. As a release maintainer, I want the Cloudflare deploy and the Docker image to reuse one docs build, so that the docs are built once per release and are identical in both.
27. As a release maintainer, I want the docs header to show the release version, so that the docs and app versions match.
28. As a release maintainer, I want release planning to run alongside the tests, so that the docs job can start early with the release version.
29. As a release maintainer, I want a failed Astro docs build to stop the deploy and image, so that broken docs never ship.
30. As a release maintainer, I want a failed screenshot only to warn, so that Accurate downtime or a login problem never blocks a release.
31. As a release maintainer, I want only the dev/main release pipeline to hold the Accurate login and take Accurate screenshots, so that pull request builds and forks never see the credentials.
32. As a release maintainer, I want release builds to take Accurate screenshots one at a time, so that two builds never seed the same Data Usaha simultaneously.
33. As a pull request reviewer, I want pull request checks to build the docs with app screenshots, so that I can see how a change affects the docs.
34. As a company owner, I want the screenshot script to use the existing Accurate test account, never a production account, so that it can never reach our real company data.
35. As a company owner, I want the script to open or create only a new Data Usaha with one fixed docs name and refuse any other, including the existing test company used for compatibility experiments, so that docs seeding never disturbs other test data.
36. As a release maintainer, I want the script to recreate and fill the docs Data Usaha automatically when Accurate deletes it, so that nobody has to rebuild it by hand every month.
37. As a release maintainer, I want the script to fill Accurate only through Accurate's own Excel import, so that seeding uses a supported path.
38. As a release maintainer, I want Accurate records that the docs need (for example a Perintah Stok Opname in Dalam Penghitungan, a processed one, a modified report) created once when the Data Usaha is filled, so that ordinary builds only view screens and never add records.
39. As a release maintainer, I want screenshots of "before saving" Accurate forms taken from forms that are opened but never saved, so that builds do not change Accurate data.
40. As a release maintainer, I want the Accurate capture to warn and skip when the login is blocked (captcha, one-time code, account locked), so that the rest of the docs still ship.
41. As a release maintainer, I want headless Chromium used wherever it works, falling back to a visible browser on a virtual display only for Accurate if Accurate blocks headless browsers, so that captures stay lightweight.
42. As a developer, I want the Accurate login to be optional (`ACCURATE_EMAIL` and `ACCURATE_PASSWORD` in the local `.env`, and secrets of the same names in CI), so that every environment works without it.
43. As an agent adding a page or feature, I want AGENTS.md to tell me to add its screenshots, so that new docs never ship without them.
44. As an agent, I want AGENTS.md to point to a how-to doc that explains the capture list, references in both languages, and how to run the capture, so that I can follow the rule without guessing.
45. As an agent, I want to run the Accurate capture locally with the test account in `.env`, against the docs Data Usaha only, so that I can check my Accurate screenshots without touching any other account or Data Usaha.
46. As an agent, I want a failing test when a capture-list entry is unused or a page refers to an unknown screenshot, so that I notice mistakes before review.
47. As an agent, I want a missing image file not to fail the test, so that environments without a browser can still pass. (superseded: see Update)
48. As a maintainer, I want the hand-taken Accurate screenshots in the private notes used only as a reference for which screens to capture and deleted afterward, so that possibly-real data is never published.
49. As a maintainer, I want developer and deployment pages left without screenshots, so that effort goes to the pages warehouse staff use.

## Implementation Decisions

- **Two capture sources, one capture list.** A committed capture list holds every docs screenshot. Each entry has a stable ID, its source (app or Accurate), the screen to open (and for the app, which mock state), the element to crop to or full screen, and whether it is captured per language (app) or once (Accurate). Pages refer to screenshots only by ID.
- **Capture command.** A new package script (for example `docs:screenshots`) runs the whole capture: start the app locally in no-sign-in mode against a throwaway local database, load the mock dataset, capture every app entry in English and Indonesian, then, if Accurate credentials are present and Accurate capture is enabled, capture the Accurate entries. It ends with a report listing every entry as captured or skipped with a reason, printed as warnings. It never exits with failure because a screenshot was skipped.
- **Browser.** Playwright with headless Chromium, desktop viewport only (1280×800, light theme). If Accurate rejects headless browsers, Accurate entries use a visible Chromium on a virtual display in CI; app entries stay headless.
- **Output.** Screenshots are build output: written next to the docs build input, gitignored and never committed. Image optimisation is left to Astro. (superseded: see Update)
- **Docs rendering.** A docs component renders a screenshot by ID with a caption and description written in the page's language. It picks the page's language variant for app entries and the shared image for Accurate entries. When the image is missing it renders nothing, so the page looks as it does today.
- **Placement.** Each user-facing section is judged on its content: no screenshot, a cropped one, several, or a full-screen one where the layout is the point. User-facing pages are Stock opname, Barcode printing, Access, Install helper and Troubleshooting, in both languages. Developer and deployment pages get none. Decision (ticket 05): Install helper and Troubleshooting get no screenshots, because their sections are command-line steps or rules with nothing on an app screen to find.
- **Mock dataset.** A one-off generator reads the structure of the real Accurate exports kept in the private notes (columns, item code patterns, units, Lot and Serial Number formats, Expiration Dates, warehouse names) and writes one committed, fully fictional fixture. The fixture is the single source for:
  - the app seed: loaded into the local app through the app's own import paths (Snapshot and Tracking Reference workbooks in Accurate's native report format) plus the app's API for the session states, Pending Dispatches, verification and print queue;
  - the Accurate seed: Excel workbooks in Accurate's own import templates (items, opening stock per warehouse with Lot and Serial Numbers).
  The generator is not part of the build and is re-run only when the fixture's shape needs to change.
- **Accurate account safety.** Accurate capture uses the existing Accurate test account, read from `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` in the local `.env` (already present) and from GitHub Actions secrets of the same names in the release pipeline. Both are optional; without them Accurate entries are skipped with a warning. The account already holds a test company used for compatibility experiments; the script never opens it. It opens or creates only a new Data Usaha with one fixed docs name (a committed constant, overridable by an optional setting) and stops with a warning if that name cannot be matched exactly. Agents may run the Accurate capture locally with these credentials, against the docs Data Usaha only. The tracked env example gains empty `ACCURATE_*` placeholders. As built (`scripts/docs-screenshots/accurate.ts`): the fixed name is `Docs Mock Data` (`DOCS_DATA_USAHA`), the optional override `ACCURATE_DOCS_DATA_USAHA` is refused unless it starts with `Docs Mock`, and the Accurate capture also needs an explicit `DOCS_ACCURATE=1` in the process environment; without it Accurate entries are skipped.
- **Accurate lifecycle.** The account persists; Accurate deletes its Data Usaha after the free trial period (reported as monthly; Accurate only documents a 30-day trial). On each Accurate capture the script checks for the docs Data Usaha. If it does not exist yet, has been deleted, or is empty, the script creates it, imports the Accurate workbooks through Accurate's Excel import, and creates once the records the docs show (for example a Perintah Stok Opname in Dalam Penghitungan, a processed order, the modified Kuantitas Barang per Gudang report). Decision (ticket 09): warehouses are created through Accurate's Gudang form, because Accurate has no warehouse import; this is the one exception to filling Accurate only through its Excel import (user story 37, Out of Scope). After seeding, captures only open screens and forms and never save. A blocked login (captcha, one-time code, locked account) skips all Accurate entries with a warning.
- **Accurate cropping.** Every Accurate capture excludes Accurate's top bar, so neither the account name nor email appears.
- **CI layout.** `verify` (lint, typecheck, tests) and `plan` (semantic-release dry run, no side effects) run in parallel; `plan` no longer waits for `verify`. A new `docs` job waits only for `plan`, so it overlaps `verify`. It runs the capture and builds the Astro docs with the planned release version, then uploads the built docs as a CI artifact. `image` and `deploy` wait for `verify`, `plan` and `docs`, and download that artifact instead of building docs. On pull requests there is no `plan`; the `docs` job runs alongside `verify` with app screenshots only and the package version. Only the dev/main release pipeline passes the Accurate secret, and the existing release concurrency queue keeps Accurate capture to one run at a time. (superseded: see Update)
- **Build failure rules.** A skipped screenshot warns and continues. A failed Astro build fails the `docs` job, which stops `image` and `deploy`.
- **`pnpm build` and `pnpm dev`.** `pnpm build` still builds the docs locally (capturing screenshots when a browser is available, warning otherwise), but skips its docs step when prebuilt docs are supplied, which is how `deploy` uses it. `pnpm dev` never captures screenshots and uses whatever images exist. (superseded: see Update)
- **Docker.** The Dockerfile accepts prebuilt docs in its build context and uses them instead of building docs. The release pipeline supplies the `docs` artifact. A local `docker build` without prebuilt docs builds the docs without screenshots and warns. The build stage gains no browser. (superseded: see Update)
- **AGENTS.md rule.** A short, front-loaded rule in AGENTS.md: when a change adds or changes a user-facing page, section or feature, add or update its capture-list entries and use them in both the English and Indonesian page. It points to a separate agent how-to doc covering the capture list fields, the docs component, running the capture (app only, or with the docs Accurate account), the account-safety rules and the consistency test. The rule's wording follows the writing-for-agents guidance.
- **Cleanup.** The hand-taken Accurate screenshots in the private notes are used only to choose the Accurate screens to capture and are deleted once the scripted captures work.

## Testing Decisions

- Good tests check external behaviour through the highest available seam: given these inputs, this observable result. They do not assert on internal helpers, selectors or file layout.
- **Seam A: capture list vs docs (new, unit, in `pnpm test`).** Given the capture list and the English and Indonesian docs pages, it fails when an entry is not referenced by any page, when a page references an unknown ID, when an app entry is referenced in only one language, or when two entries share an ID. A missing image file is not a failure. This is the check that backs the AGENTS.md rule. (superseded: see Update)
- **Seam B: mock dataset outputs (unit, in `pnpm test`).** The Snapshot and Tracking Reference workbooks generated from the fixture are read by the app's existing native Accurate report parsers and must yield exactly the fixture's items, quantities, Lot and Serial Numbers and Expiration Dates. The Accurate import workbooks must match a committed copy of Accurate's import template headers. Prior art: the native stock report and native tracking report tests, which read Accurate workbooks from the existing Accurate fixtures folder.
- **Seam C: full capture run (not unit tested).** Exercised for real in the `docs` CI job on every pull request (app only) and release (app and Accurate). Its captured/skipped report appears as job warnings, which reviewers read alongside the built docs. (superseded: see Update)
- No tests drive Accurate itself or assert on screenshot pixels.

## Out of Scope

- Screenshots on developer and deployment pages (local setup, Cloudflare, migrations, Docker, connect helper).
- Phone-sized or dark-theme screenshots.
- Pixel-diff or visual regression testing of screenshots.
- Using the Accurate API, or filling Accurate by clicking through its entry forms instead of its Excel import (except the Gudang form for warehouses, which Accurate cannot import; see Accurate lifecycle).
- A paid or permanent Accurate Data Usaha.
- Committing screenshots to the repository. (superseded: see Update)
- Annotating screenshots with arrows, highlights or numbered callouts.
- Removing the audit-sheet print mode (a separate change; done in 4b8b8cf).

## Further Notes

- **Unverified:** whether Accurate's login presents a captcha or one-time code to automated or headless browsers, and whether it rejects headless Chromium. Test this first with the test account in `.env`; if the login cannot be automated, Accurate screenshots will always be skipped under the warn-and-ship rule.
- **Unverified:** the exact Data Usaha deletion schedule. Accurate documents a 30-day free trial; the script handles a deleted Data Usaha whenever it happens.
- If the audit-sheet print mode is removed before the Barcode printing screenshots are added, they will not need to cover it. Done: it was removed in 4b8b8cf, so they do not cover it.
- The glossary is unchanged: screenshot tooling is not part of the warehouse domain. Use existing terms (Opname Session, Snapshot, Tracking Reference, Pending Dispatch, Submitted Session, Verified Session) in captions and the mock dataset.

## Update: committed screenshots (supersedes capture at build time)

Decided after the first implementation: screenshots are no longer captured during builds.

- `pnpm docs:screenshots` (or the manual **Refresh docs screenshots** workflow, which opens a pull request) captures them and rewrites only the images whose picture changed; the images are committed in the screenshot folder.
- Builds, CI's `docs` job and the Docker image use the committed images with no browser and no Accurate login.
- Seeded timestamps and the app's version footer are pinned so repeat runs give the same pictures.
- A missing image fails the capture-list test instead of shipping silently.
- Why: screenshots are reviewed before they ship, a build never depends on Accurate being up or on its secrets, and the project is simpler to hand over. The cost: images go stale unless someone runs the refresh after changing a screen (the AGENTS.md rule asks agents to).
