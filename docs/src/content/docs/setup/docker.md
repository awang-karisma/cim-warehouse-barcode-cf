---
title: "Docker self-hosting"
description: "Run the published image with persistent storage, a secure reverse proxy and backups."
---

The image runs the Worker through Wrangler's local server. D1 uses SQLite on the `warehouse-data` volume at `/data`. Cloudflare does not support this server as a production host. Use [Cloudflare Workers](../cloudflare/) for a managed deployment.

Each image includes its own guides and search index. Open `/docs/` on the app's host, for example [localhost:8787/docs/](http://localhost:8787/docs/). No extra container or internet connection is needed to read the guides.

## Start an internal instance

1. Install Docker with Compose. In the repository root, copy `.env.example` to `.env` and set the [three authentication values](../local/). Docker does not read `.dev.vars`.
2. With a reverse proxy on the same host, set `HOST_PORT=127.0.0.1:8787`. Set `WAREHOUSE_IMAGE` to a tested release tag. Sign in with `docker login ghcr.io` if the package is private.
3. Start the app and check that the health response shows `status` as `ok` and the expected version.

```sh
docker compose pull
docker compose up -d
curl http://localhost:8787/health
```

## Enable browser access

Terminate HTTPS at the reverse proxy and block `/cdn-cgi/*` before proxying traffic to the app. Register the public HTTPS origin with Google OAuth. Camera scanning requires a secure browser context.

## Back up before upgrades

```sh
docker compose exec app node docker/backup.mjs
docker compose cp app:/data/backups ./backups
```

Keep a copy off the host. Set the new image tag, then repeat the startup commands. Migrations run automatically on startup. Do not remove the data volume during upgrades.

See the [self-hosting runbook](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/SELF_HOSTING.md) for a Caddy configuration, restore instructions and importing a Cloudflare D1 export.
