---
title: "Docker self-hosting"
description: "Run the published Docker image on your own server, with saved data, HTTPS and backups."
---

The Docker image runs the app in Cloudflare's open-source Worker runtime (workerd), started through Wrangler. The database is a SQLite file stored in the `warehouse-data` volume at `/data`. Cloudflare doesn't support this runtime for production use. For a hosted setup with Cloudflare's support, use [Cloudflare Workers](../cloudflare/).

Each image includes its own copy of these guides and their search index at `/docs/` on the app's address, for example [localhost:8787/docs/](http://localhost:8787/docs/). You don't need another container or an internet connection to read them.

If you build the image yourself, the build uses the docs in a `prebuilt-docs/` folder in the repository root when there is one. The release workflow puts its finished docs there, with screenshots. Without that folder the image builds its own docs without screenshots and prints a warning, because the build has no browser to take them.

## Start the app

1. Install Docker with Compose. In the repository root folder, copy `.env.example` to `.env` and fill in the [three sign-in values](../local/). Docker doesn't read `.dev.vars`.
2. If a reverse proxy runs on the same server, set `HOST_PORT=127.0.0.1:8787` so the app is only reachable through the proxy. Set `WAREHOUSE_IMAGE` to a release tag you have tested. If the image is private, sign in first with `docker login ghcr.io`.
3. Start the app. Check that `/health` returns `"status": "ok"` and the version you expect.

```sh
docker compose pull
docker compose up -d
curl http://localhost:8787/health
```

## Make it available to users

Put a reverse proxy in front of the app to handle HTTPS. Block all requests to `/cdn-cgi/*` at the proxy. Add the public HTTPS address to your Google OAuth client. The camera scanner only works over HTTPS.

## Back up before you upgrade

```sh
docker compose exec app node docker/backup.mjs
docker compose cp app:/data/backups ./backups
```

Keep a copy of the backup on another machine. Then set the new image tag and run the start commands again. Migrations run automatically when the app starts. Don't delete the data volume when you upgrade.

The [self-hosting guide](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/SELF_HOSTING.md) has an example Caddy setup, restore steps and how to import data from Cloudflare D1.
