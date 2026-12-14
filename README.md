# Warehouse Barcode

Warehouse Barcode is a web app for stock counts (stock opname) and barcode label printing. Import an Excel inventory snapshot, scan items against it, then send selected rows to a print queue for sticker sheets or thermal rolls.

The app uses Solid 2, Vite, Cloudflare Workers and D1. The interface and operator manual are available in English and Bahasa Indonesia.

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

## Count stock and print labels

1. **Import stock at `/opname`.** Choose an `.xlsx` file, worksheet and header row. Check the column mappings and sample rows before confirming. The app sends the snapshot to the server only after confirmation.
2. **Scan and select items.** Quick Scan uses the unit from the most recently imported snapshot for each catalog item. If selected rows fall outside the current filter, review the full selection before sending it to the print queue.
3. **Prepare the queue at `/barcode`.** Review items and quantities. To print directly from Excel instead, import a workbook here and choose whether to append to or replace the queue.
4. **Choose stock and preview.** Open **Presets** to select a sheet or roll. Check placement in **Print Preview** before printing. Preview renders only the selected physical-sheet range, up to 500 slots per batch.

For illustrated workflows, open **Tools → User manual** (`/manual`). **Print manual / Save as PDF** includes the lessons and answer key available to your account. Don't enter the training examples in a live workspace.

### Stock workbook requirements

- Store item codes as Excel text to preserve leading zeros. Replace formulas in mapped columns with their values.
- Keep each workbook within 20,000 nonblank stock rows, 8 MiB compressed and 64 MiB decompressed.

### Where the queue lives

Queue edits and selections survive reloads in the current browser's IndexedDB, scoped to the signed-in account. They **do not sync automatically**. Before changing devices or clearing browser data, use **Cloud copy** to save the queue. Sign in with the same account on the destination device and restore it there.

Cloud copy stores one snapshot per account, up to 32 MiB. Local capacity depends on the browser.

### Customize a label

Open a built-in preset in **Label Designer** to edit a copy. The **Label** tab uses the same renderer as Print Preview. Position elements on the canvas or enter measurements in millimeters. Check placement on **Sheet** or **Roll**: changing stock or importing a layout does not rescale elements.

- **Use for this job** applies the draft without saving it.
- **Save as preset** adds a reusable preset without changing the current job. Editing and saving the preset already in use also updates that job.
- **Layout templates** store only label elements. A full preset also includes media geometry, barcode, print and preview settings.

The designer keeps one draft across tabs. Save it before leaving or reloading the page.

## Deploy

### Cloudflare Workers

The package scripts target the **default** binding in [wrangler.jsonc](wrangler.jsonc), not the named `dev` environment. For a new installation, sign in with `pnpm exec wrangler login`, create a database with `pnpm exec wrangler d1 create warehouse-barcode`, and set the top-level `d1_databases[0].database_id` to the returned ID. Keep the binding name `DB`. Verify the account, Worker name and database ID before running remote commands.

Add the deployed HTTPS origin to the Google OAuth client. Set the Worker secrets before serving traffic; `.dev.vars` is local only. Enter each value when prompted:

```sh
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put JWT_SECRET
pnpm exec wrangler secret put SUPERADMIN_EMAILS
pnpm db:migrate:remote
pnpm deploy
```

`pnpm deploy` builds and publishes the Worker but does not run migrations. On upgrades, apply pending migrations first. Migration `0002` enables cloud queue copies; `0003` backfills catalog units from existing stock snapshots.

### Docker

Follow the [self-hosting guide](SELF_HOSTING.md) for Compose configuration, persistent storage, backups and upgrades. Docker uses `.env` rather than `.dev.vars` and applies migrations on startup. It runs Wrangler's local development server, which Cloudflare does not support as a production host.

## Development checks

| Command | Purpose |
| --- | --- |
| `pnpm lint` | Lint `src/` with Oxlint |
| `pnpm test --run` | Run Vitest once |
| `pnpm build` | Build the browser assets and Worker |
| `pnpm preview` | Preview the build locally |
