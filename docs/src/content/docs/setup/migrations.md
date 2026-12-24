---
title: "D1 migrations"
description: "Check and apply database changes on the local, development or production database without mixing them up."
---

Migrations are files that change the database structure. The [Cloudflare workflow](../cloudflare/) applies new migrations before each deployment, and Docker applies them every time the app starts. To run them yourself, work from the repository root folder and check which database you are targeting first.

:::caution[Check which database you're changing]
`pnpm db:migrate:remote` changes the default database, which is **production**, not development. If CI sets `D1_DATABASE_ID`, check that `wrangler.jsonc` points to the same database before you run any commands on your computer.
:::

## Development database

Sign in with `pnpm exec wrangler login`. List the migrations that haven't been applied to `warehouse-barcode-dev` yet:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env dev --config wrangler.jsonc
```

Check the list. Only apply the migrations if Wrangler shows the development database:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env dev --config wrangler.jsonc
```

Run the list command again to confirm that nothing is left.

## Local database

Run `pnpm db:migrate:local`. This only changes the database on your computer.

## Production database

Make sure you have a backup you can restore. List the migrations that haven't been applied to `warehouse-barcode` yet:

```sh wrap
pnpm exec wrangler d1 migrations list DB --remote --env prod --config wrangler.jsonc
```

Check the files, then apply them during your planned release time:

```sh wrap
pnpm exec wrangler d1 migrations apply DB --remote --env prod --config wrangler.jsonc
```

## Add a database change

Never edit a migration that has already been applied. Instead, add a new SQL file in `migrations/` with the next number. Test it locally, then on development. For example, `0002` adds storage for cloud copies of the print queue, and `0003` fills in item units from earlier stock snapshots.
