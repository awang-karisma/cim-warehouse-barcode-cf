# 03: Separate docs job in CI, reused by deploy and Docker

**What to build:** Releases build screenshots and docs once, in parallel with tests, and both the Cloudflare deploy and the Docker image ship that same docs build. `plan` (semantic-release dry run) runs alongside `verify` instead of after it. A new `docs` job waits only for `plan`, runs the capture and builds the Astro docs with the planned release version, and uploads the built docs. `image` and `deploy` wait for `verify`, `plan` and `docs`, and use the uploaded docs instead of building them. On pull requests, `docs` runs alongside `verify` with app screenshots only and the package version.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** resolved

- [x] `plan` no longer depends on `verify`; `image` and `deploy` still require `verify` to pass (since 656bd0a, `deploy` is split into `worker-build` and `publish`; both still require `verify`)
- [x] `pnpm build` skips its docs step when prebuilt docs are supplied; `deploy` uses that (now `worker-build`, via `DOCS_PREBUILT_DIR`)
- [x] The Dockerfile uses prebuilt docs from its build context when present, and builds docs without screenshots (with a warning) when absent (superseded: without prebuilt docs it builds them with the committed screenshots); the build stage gains no browser
- [x] A skipped screenshot is a job warning; a failed Astro build fails `docs` and stops `image` and `deploy` (superseded in part: `docs` no longer captures, so it has no skipped screenshots; a failed Astro build still fails `docs` and stops `image`, `worker-build` and `publish`)
- [x] The docs header shows the planned release version on dev/main releases
- [x] Skipped-capture report appears as CI warnings (superseded: only the hand-run `refresh-screenshots.yml` workflow captures now, and its skips go to that run's summary)
- [x] Self-hosting and local-development docs updated (EN and ID) for the prebuilt-docs behaviour

## Superseded

- After the spec's "Update: committed screenshots", the `docs` job in `.github/workflows/ci-deploy.yml` builds the docs with the committed screenshots (`pnpm docs:build`): no browser, no capture, no Accurate login. Capture happens only in `.github/workflows/refresh-screenshots.yml`, run by hand, which opens a pull request with the changed images.
- Since 656bd0a the `deploy` job is `worker-build` (builds the Worker with the `docs` artifact) plus `publish` (releases the image and Worker once both builds succeed).
- The Docker image uses CI's prebuilt docs from its build context, or builds them itself with the same committed screenshots.
