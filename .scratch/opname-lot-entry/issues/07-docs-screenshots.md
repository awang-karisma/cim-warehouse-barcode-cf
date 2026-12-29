# Docs and screenshots for Lot/ED entry while scanning

Status: resolved
Blocked by: 01, 03, 06

See [Docs](../spec.md#docs).

## Acceptance

- [x] Update the English and Indonesian counting docs: Last Scan card, Tab loop, Enter to save, GS1, conflict popup, camera fields. Remove mentions of the old capture panel.
- [x] Update the `docs/src/screenshots.ts` entries with `alt` and `caption` in both languages. Run `pnpm docs:screenshots --only <ids>`, check every image and commit them.

## Comments

Done on the worktree branch for issue 07.

- Pages: `docs/src/content/docs/stock/counting.mdx` and `id/stock/counting.mdx` now describe the Qty-first scan bar, a new "Record a Lot and ED while scanning" / "Catat Lot dan ED sambil memindai" section (Last scan card, Tab loop, Enter in ED saves, no carry-over, correction until the next scan, rules by Tracking Type), subsections for the ED conflict popup and for scanning into Lot/ED (scanner burst, GS1), and per-code Lot/ED in the camera dialog. `stock/results.mdx` and its `id/` copy mention the Tracking mismatch badge and Remove these numbers. Neither page had described the old capture-tracking panel; it showed only in the `opname-scan-bar` image, which is recaptured.
- Glossary: added Last Scan / Pindaian Terakhir to `docs/src/data/glossary/en.json` and `id.json` (it was in `GLOSSARY.md` only).
- Screenshots: new `opname-last-scan` and `opname-lot-conflict`; `opname-scan-bar` (empty card, no capture-tracking button) and `opname-camera-scan` (an LFN485 row with Lot and ED) updated with new `alt`/`caption` in both languages. `opname-adjust-count` and `opname-uncounted-filter` were recaptured because their crop includes the scan bar. A full `--only app` run gave no other changes beyond anti-aliasing noise in `access-role-permissions.id` and `opname-export-actions.en`, which I reverted.
- Capture infra: the Last Scan card exists only after a counted scan, so the "steps never save" rule had no way to reach it. Added `restoreData: true` on app entries: `snapshotData`/`restoreData` in `scripts/docs-screenshots/local-app.ts` copy every table into `_docs_snapshot_*` tables after the seed and put them back after each capture of such an entry. en/id images show the same counts, and a full run reproduced them byte-for-byte. New steps: `{ press, key }` and `{ hold, until }` (camera Hold to scan, by keyboard). `stepTarget` became `stepTargets` in `ui-text.ts`. The fake camera now shows LFN485 instead of VGM772. Documented in `scripts/docs-screenshots/README.md`.
- App: `id="opname-last-scan-lot"` / `id="opname-last-scan-ed"` on the card inputs, for the capture steps. The Indonesian camera row labels `cameraRowLot`/`cameraRowExpiration` now say `Lot / Seri` and `ED (hh/bb/tttt)`, like the card.
- Checks: `pnpm docs:build` passes, `pnpm vitest run` 46 files / 515 tests pass, `pnpm lint` is clean.
