---
title: "Local development"
description: "Run the app on your computer with a local Worker and database, then check code or documentation changes."
---

You need Node.js 24 and pnpm 12. Run all commands from the root folder of the [repository](https://github.com/awang-karisma/cim-warehouse-barcode-cf).

## Start the app

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

Open [localhost:3000](http://localhost:3000), or the address Vite prints. Wrangler keeps your local database separate from the online databases.

:::danger[Without sign-in, everyone is an admin]
If `GOOGLE_CLIENT_ID` is not set, the app skips sign-in and gives every visitor full superadmin access. Use this only on your own computer with test data. Set up sign-in before anyone else can reach the app.
:::

## Set up sign-in

In Google Cloud, create an OAuth web client and add the exact address you use as an authorized JavaScript origin, including the port. Put these values in the `.dev.vars` file (git ignores it), then restart Vite:

| Key | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | The web client ID. Don't use the client secret. |
| `JWT_SECRET` | A new random secret of at least 32 bytes. Create one with `openssl rand -base64 48`. |
| `SUPERADMIN_EMAILS` | Email addresses of the administrators, separated by commas. Include the first administrator. |

If `GOOGLE_CLIENT_ID` is set but `JWT_SECRET` is missing or too short, the app won't sign anyone in. Use a different secret for each environment. Sign in and check your email address before you [manage access](../../access/).

## Check your changes

The screens are in `src/pages/` and `src/routes/`. Requests to the server start in `src/api.ts`, and server code is in `src/server/`. Database changes go in [numbered migration files](../migrations/).

Before you commit, run:

```sh
pnpm lint
pnpm exec tsc --noEmit
pnpm test --run
pnpm build
```

## Edit these docs

`pnpm dev` builds a searchable copy of the docs at `/docs/` before it starts the app. To see your edits live, run `pnpm --dir docs dev` and open the address Astro prints.

The English pages are Markdown files in `docs/src/content/docs/`. Each one has an Indonesian version at the same path under `id/`. Update both. If you add a new page, add it to the sidebar in `docs/astro.config.mjs`. Run `pnpm --dir docs build` to update the copy and search index that the app serves. `pnpm build` also does this for you.

The screenshots in the docs are image files kept in the repository, in `docs/src/assets/screenshots/`. Builds use them as they are and never take new ones. After you change a screen, refresh its screenshots with `pnpm docs:screenshots` (run `pnpm exec playwright install chromium` once first), check the new images and commit them. You can also run the **Refresh docs screenshots** workflow from the repository's Actions tab, which opens a pull request with the images that changed. If you already have built docs, set `DOCS_PREBUILT_DIR` to their folder, for example `DOCS_PREBUILT_DIR=prebuilt-docs pnpm build`. The build then copies that folder to `public/docs/` and skips the docs build. The release workflow builds the docs once this way and uses them for both the Cloudflare deployment and the Docker image.
