# 03: Separate docs job in CI, reused by deploy and Docker

**What to build:** Releases build screenshots and docs once, in parallel with tests, and both the Cloudflare deploy and the Docker image ship that same docs build. `plan` (semantic-release dry run) runs alongside `verify` instead of after it. A new `docs` job waits only for `plan`, runs the capture and builds the Astro docs with the planned release version, and uploads the built docs. `image` and `deploy` wait for `verify`, `plan` and `docs`, and use the uploaded docs instead of building them. On pull requests, `docs` runs alongside `verify` with app screenshots only and the package version.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** ready-for-agent

- [ ] `plan` no longer depends on `verify`; `image` and `deploy` still require `verify` to pass
- [ ] `pnpm build` skips its docs step when prebuilt docs are supplied; `deploy` uses that
- [ ] The Dockerfile uses prebuilt docs from its build context when present, and builds docs without screenshots (with a warning) when absent; the build stage gains no browser
- [ ] A skipped screenshot is a job warning; a failed Astro build fails `docs` and stops `image` and `deploy`
- [ ] The docs header shows the planned release version on dev/main releases
- [ ] Skipped-capture report appears as CI warnings
- [ ] Self-hosting and local-development docs updated (EN and ID) for the prebuilt-docs behaviour
