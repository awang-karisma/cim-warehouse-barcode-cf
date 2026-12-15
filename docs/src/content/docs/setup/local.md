---
title: "Local development"
description: "Run the Solid application with a local Worker and D1, then test code or documentation changes."
---

Use Node.js 24 and pnpm 12. Run commands from the root of the [repository](https://github.com/awang-karisma/cim-warehouse-barcode-cf).

## Start the app

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

Open [localhost:3000](http://localhost:3000) or the URL printed by Vite. Wrangler stores local D1 state separately from remote databases.

:::danger[Keep the local bypass private]
Without `GOOGLE_CLIENT_ID`, requests receive superadmin access without sign-in. Use only localhost and test data in this mode. Configure authentication before sharing a deployment.
:::

## Test sign-in

In a Google OAuth web client, authorize the exact JavaScript origin, including the port. Set these values in the ignored `.dev.vars` file and restart Vite:

| Key | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Web client ID, not the client secret |
| `JWT_SECRET` | A fresh secret of at least 32 bytes. Generate one with `openssl rand -base64 48`. |
| `SUPERADMIN_EMAILS` | Comma-separated admin email addresses, including the first administrator |

Use different secrets for each environment. Verify the signed-in email before [managing access](../../access/).

## Check changes

The Solid UI lives in `src/pages/` and `src/routes/`. Start with `src/api.ts` for requests and `src/server/` for server logic. Database changes belong in [numbered migrations](../migrations/).

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm test --run
pnpm build
```

## Edit these docs

`pnpm dev` builds a searchable copy at `/docs/` before the app starts. For live editing, run `pnpm --dir docs dev` and open the URL Astro prints.

Edit Markdown in `docs/src/content/docs/` and its matching translation under `id/`. Add new paths to `docs/astro.config.mjs`. Run `pnpm --dir docs build` to refresh the app's copy and search index. The next `pnpm build` bundles both automatically.
