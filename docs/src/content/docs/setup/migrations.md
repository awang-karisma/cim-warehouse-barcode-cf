---
title: "D1 migrations"
description: "List and apply pending schema changes on local, dev or production D1 without mixing environments."
---

The [Cloudflare workflow](../cloudflare/) applies pending migrations before deploying. Docker applies them on startup. For manual runs, use the repository root and confirm the target first.

:::caution[Check the database ID]
`pnpm db:migrate:remote` targets the default **production** database, not dev. If CI sets `D1_DATABASE_ID`, confirm that the matching entry in `wrangler.jsonc` points to the same database before using local commands.
:::

## Development deployment

Sign in with `pnpm exec wrangler login`. List pending changes for `warehouse-barcode-dev`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env dev --config wrangler.jsonc
```

Review the list. Apply the changes only if Wrangler shows the intended development database:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env dev --config wrangler.jsonc
```

Repeat the list command to check that no migrations remain.

## Local development

Run `pnpm db:migrate:local`. This changes only Wrangler's local D1 database.

## Production deployment

Confirm that you have a recovery point. List pending changes for `warehouse-barcode`:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env prod --config wrangler.jsonc
```

Review the files and apply them during the release window:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env prod --config wrangler.jsonc
```

## Add a schema change

Add the next numbered SQL file in `migrations/` instead of editing an applied migration. Test locally, then on dev. For example, `0002` adds cloud queue storage and `0003` backfills catalog units from stock snapshots.
