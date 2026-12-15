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

- [Import a stock snapshot](docs/src/content/docs/stock/sessions.md) and [record physical counts](docs/src/content/docs/stock/counting.md).
- [Prepare the print queue](docs/src/content/docs/labels/queue.md) and [print a test sheet](docs/src/content/docs/labels/printing.md).
- Choose **Documentation** at the bottom of the app sidebar to open the guides in a new tab in your current language.

## Deploy the app

Follow the [Cloudflare deployment guide](docs/src/content/docs/setup/cloudflare.md) or the [Docker runbook](SELF_HOSTING.md). The application workflow migrates D1 before deployment. For a manual migration, [check the target environment](docs/src/content/docs/setup/migrations.md) first. `pnpm db:migrate:remote` targets production, **not dev**.

## Bundled documentation

Open `/docs/` (English) or `/docs/id/` (Bahasa Indonesia) on the app's own host. Both `pnpm dev` and `pnpm build` generate the Starlight site and Pagefind index in `public/docs/`. Vite includes them in `dist/client/docs/` for Cloudflare Workers and the self-hosted Docker image. No separate deployment is required.

Edit [English pages](docs/src/content/docs/) and their [Indonesian translations](docs/src/content/docs/id/) together. Register new pages in [the sidebar](docs/astro.config.mjs). Use `pnpm --dir docs dev` for live editing, then `pnpm --dir docs build` to refresh the app's copy and test search.

The guides are static assets available without app sign-in. Keep credentials, real inventory and restricted material out of the documentation.

## Development checks

| Command | Purpose |
| --- | --- |
| `pnpm lint` | Lint `src/` with Oxlint |
| `pnpm test --run` | Run Vitest once |
| `pnpm build` | Build the browser assets and Worker |
| `pnpm preview` | Preview the build locally |
