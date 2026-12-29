# 01: First app screenshot, end to end

**What to build:** A developer runs one command and a docs section shows a real screenshot of the app in each language. The command starts the app locally in no-sign-in mode, captures one capture-list entry (for example the Opname Session list) with headless Chromium at 1280×800 in English and Indonesian, and prints a report of every entry as captured or skipped with a reason. A docs component renders a screenshot by ID with a caption and description from the page; with no image it renders nothing, so docs look as they do today. The consistency check (seam A) runs in `pnpm test`.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A new package script (e.g. `docs:screenshots`) starts the app against a throwaway local database, captures the entry in both languages and stops the app
- [x] The capture list records ID, source (app), screen, crop target or full screen, and per-language capture
- [x] Screenshots are gitignored build output, never committed (superseded: screenshots are now committed in `docs/src/assets/screenshots`; see the spec's "Update: committed screenshots")
- [x] The docs component picks the page's language variant and renders nothing when the image is missing; the EN and ID page both use the entry
- [x] A missing browser or failed capture is a warning in the report, never a non-zero exit
- [x] `pnpm dev` takes no screenshots; `pnpm build` takes them when a browser is available and warns otherwise (superseded: `pnpm build` no longer captures; it uses the committed images, and only `pnpm docs:screenshots` captures)
- [x] Seam A test fails on: an unused entry, a page referencing an unknown ID, an app entry referenced in only one language, a duplicate ID; a missing image file does not fail it (superseded: a missing image now fails the capture-list test)
- [x] Playwright added as a dev dependency; lint, typecheck, tests and build pass
