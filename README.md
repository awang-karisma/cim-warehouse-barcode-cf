# Warehouse Barcode

Warehouse Barcode is a web app for stock counts (stock opname) and barcode label printing. Import an Excel inventory snapshot, scan items against it, then send selected rows to a print queue for sticker sheets or thermal rolls.

The app uses Solid 2, Vite, Cloudflare Workers and D1. The interface and documentation are available in English and Bahasa Indonesia.

[English guides](docs/src/content/docs/index.md) · [Panduan Bahasa Indonesia](docs/src/content/docs/id/index.md) · [Self-hosting](SELF_HOSTING.md)

## Run locally

Use Node.js 24 and pnpm 12 to match the Docker build. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

Open [localhost:3000](http://localhost:3000), or use the URL Vite prints if that port is occupied. The local migration command applies pending [SQL migrations](migrations/) to Wrangler's local D1 database, not the remote database.

> **Without `GOOGLE_CLIENT_ID`, the app grants superadmin access without sign-in.** Keep this mode on localhost with test data. Configure authentication before allowing anyone else to connect.

### Test Google sign-in

Create a Google OAuth web client and add the exact local origin (normally `http://localhost:3000`) to its authorized JavaScript origins. Set these values in `.dev.vars` at the repository root, then restart Vite:

```dotenv
GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
JWT_SECRET=replace-with-generated-secret
SUPERADMIN_EMAILS=admin@example.com
```

Generate `JWT_SECRET` with `openssl rand -base64 48`. Use a separate secret for each environment. `SUPERADMIN_EMAILS` accepts a comma-separated list of Google account emails. Include your own account for initial setup, then manage users and roles at `/admin/users` and `/admin/roles`.

## Operator guides

- [Import a stock snapshot](docs/src/content/docs/stock/sessions.mdx) and [record physical counts](docs/src/content/docs/stock/counting.mdx).
- [Prepare the print queue](docs/src/content/docs/labels/queue.mdx) and [check a preset with a Test Print](docs/src/content/docs/labels/printing.mdx#check-a-preset-with-a-test-print).
- Choose **Documentation** at the bottom of the app sidebar to open the guides in a new tab in your current language.

## Deploy the app

Follow the [Cloudflare deployment guide](docs/src/content/docs/setup/cloudflare.md) or the [Docker runbook](SELF_HOSTING.md). The application workflow migrates D1 before deployment. For a manual migration, [check the target environment](docs/src/content/docs/setup/migrations.md) first. `pnpm db:migrate:remote` targets production, **not dev**.

### Prepare GitHub releases

1. Keep both `dev` and `main`. Enable **Allow merge commits** and disable **Automatically delete head branches**. Use **Create a merge commit** for the release PR, not squash or rebase.
2. Configure the [environment secrets and variables](docs/src/content/docs/setup/cloudflare.md) separately for `dev` and `prod`. Restrict deployments to `dev` and `main`, respectively. Give this repository Actions write access to its GHCR package.
3. For protected branches or required PR checks, set the repository Actions secret `REPOSITORY_PUSH_ACCESS` to a fine-grained token limited to this repo with **Contents** and **Pull requests** read/write. Allow that identity to push release commits to both branches, create `v*` tags and push Git notes. If a backmerge brings workflow changes across branches, it also needs **Workflows** write. Otherwise the built-in `GITHUB_TOKEN` works on unprotected branches with **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests** enabled. Its pushes won't start new workflow runs.
4. Once, before the first release, tag the root of the shared history in a full clone. Do not create a GitHub Release for this baseline or retag an established project.

```sh
git tag -a v0.0.0 "$(git rev-list --max-parents=0 HEAD)" -m 'Release baseline'
git push origin refs/tags/v0.0.0
```

### Publish a release

Push to `dev`. The [workflow](.github/workflows/ci-deploy.yml) verifies the app and, while the tests run, plans a prerelease (`X.Y.Z-dev.N`) and builds the docs once with that version and the committed screenshots. Once the tests pass it builds the Docker image (pushed by digest only) and the Worker side by side. Only when both builds succeed does the `publish` job release: it migrates D1, deploys the prebuilt Worker, promotes the Docker tags, then commits `CHANGELOG.md`, tags the release and publishes GitHub notes. The built commit precedes the changelog commit, whose push skips the workflow. Merge the automatic `dev` → `main` PR for a stable release and backmerge. Pull with `git pull --ff-only` before starting more work on `dev`.

[Release rules](release.config.mjs): `!` or `BREAKING CHANGE:` → major; `feat` → minor; `fix`, `perf`, `revert`, `chore(deps)`, `docs(manual)` and `docs(site)` → patch. Other commits alone do not deploy on push. A manual run with no bump deploys `0.0.0-build.g<sha>` without moving release aliases or creating a Git tag. Local builds default to `0.0.0`; CI injects `APP_VERSION` into the app and guides.

## Bundled documentation

Open `/docs/` (English) or `/docs/id/` (Bahasa Indonesia) on the app's own host. Both `pnpm dev` and `pnpm build` generate the Starlight site and Pagefind index in `public/docs/`. Vite includes them in `dist/client/docs/` for Cloudflare Workers and the self-hosted Docker image. No separate deployment is required.

Edit [English pages](docs/src/content/docs/) and their [Indonesian translations](docs/src/content/docs/id/) together. Register new pages in [the sidebar](docs/astro.config.mjs). Use `pnpm --dir docs dev` for live editing, then `pnpm --dir docs build` to refresh the app's copy and test search.

Screenshots in the guides are committed images in `docs/src/assets/screenshots/`; builds use them and never capture. After changing a screen, run `pnpm docs:screenshots [--only app|accurate|<id>,…]` (`pnpm exec playwright install chromium` once): it starts the app in no-sign-in mode against a throwaway local database, captures the entries in [the capture list](docs/src/screenshots.ts) with headless Chromium, and rewrites only the images whose picture changed. Review and commit them. Or run the **Refresh docs screenshots** workflow from the Actions tab: it captures the same way and opens a pull request with the changed images. With `DOCS_PREBUILT_DIR=<folder>`, `pnpm build` copies already built docs into `public/docs/` and skips the Astro build. CI builds them once in the `docs` job (artifact `docs`); `worker-build` passes it this way and the Docker build uses it from `prebuilt-docs/` in its context. Pages show an entry with `<Screenshot id="..." alt="..." caption="..." />` from `docs/src/components/Screenshot.astro`, in both the English and Indonesian page; `pnpm test` checks the IDs and that every entry has its committed image.

The guides are static assets available without app sign-in. Keep credentials, real inventory and restricted material out of the documentation.

## Development checks

| Command | Purpose |
| --- | --- |
| `pnpm lint` | Lint `src/` with Oxlint |
| `pnpm test --run` | Run Vitest once |
| `pnpm build` | Build the browser assets and Worker |
| `pnpm preview` | Preview the build locally |
