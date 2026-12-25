# Self-hosting with Docker

The image runs the built Worker in Cloudflare's open-source runtime (workerd,
via `wrangler dev --local`) with no code changes. D1 is a SQLite file on the
`/data` volume; migrations in `migrations/` are applied on every start.

The same port serves the versioned documentation at `/docs/` and `/docs/id/`,
including local search. No separate server or volume is needed. The guides
are public to anyone who can reach the app, even before sign-in.

> This uses Wrangler's local dev server, which Cloudflare does not support as a
> production host. It is fine for a small internal deployment. Expect ~600 MB
> of RAM, and pin/test Wrangler upgrades (it comes from `pnpm-lock.yaml`).

## Run

CI publishes images to GitHub Container Registry
(`ghcr.io/awang-karisma/cim-warehouse-barcode-cf`) after tests pass:

| Branch | Tags | Platforms | Build mode |
|---|---|---|---|
| `main` | `X.Y.Z`, `X.Y`, `latest` | amd64, arm64 | production |
| `dev`  | `X.Y.Z-dev.N`, `dev` | amd64 | development |

Development builds ship Solid's dev runtime (reactivity diagnostics such as
`STRICT_READ_UNTRACKED` in the browser console) and sourcemaps, which are
publicly downloadable: keep `:dev` images on internal environments. The build
mode shows in the version tooltip and as `mode` in `/health`. The Vite dev
server features (`/__solid/diagnostics`, Solid devtools) only exist under
`pnpm dev`, not in any image.

The [release workflow](README.md#publish-a-release) uses semantic-release to
version the image, Cloudflare Worker and Git tag together. Manual builds without
a release use only `0.0.0-build.g<sha>`. The version, commit and build date show on the login page,
sidebar and pending-approval page (hover the version), and in `/health`.

```sh
cp .env.example .env      # fill in GOOGLE_CLIENT_ID, JWT_SECRET (>= 32 bytes), SUPERADMIN_EMAILS
docker login ghcr.io      # only if the package is private: a PAT with read:packages
docker compose pull && docker compose up -d
curl http://localhost:8787/health   # {"status":"ok","version":"…","commit":"…","buildDate":"…"}
```

Pick the image with `WAREHOUSE_IMAGE` in `.env`. Pin a version (`:1.4.0`)
for production so upgrades are deliberate; `:latest` follows `main`.

To build from this checkout instead:

```sh
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

A local build has no browser, so its docs have no screenshots (the build warns).
To ship docs with screenshots, put built docs in `prebuilt-docs/` first, for
example the `docs` artifact of a CI run, or `pnpm docs:build` copied from
`public/docs/`. The Dockerfile uses that folder instead of building the docs.

## Put HTTPS in front (required)

Browsers only allow camera access (barcode scanning) on HTTPS. Terminate TLS
in a reverse proxy, e.g. Caddy:

```caddyfile
warehouse.example.com {
	# Wrangler's dev-only endpoints; never expose them.
	@devonly path /cdn-cgi/*
	respond @devonly 404
	reverse_proxy 127.0.0.1:8787
}
```

If the proxy runs on the same host, bind the app to loopback only by setting
`HOST_PORT=127.0.0.1:8787` in `.env`.

Then add `https://warehouse.example.com` to the **Authorized JavaScript
origins** of the Google OAuth client whose ID is `GOOGLE_CLIENT_ID`.

## Backups

Online backup (safe while running), then copy it off the host:

```sh
docker compose exec app node docker/backup.mjs
docker compose cp app:/data/backups ./backups
```

Restore: stop the app, copy the backed-up `<hash>.sqlite` over
`/data/v3/d1/miniflare-D1DatabaseObject/<hash>.sqlite` in the volume, delete
the matching `-wal`/`-shm` files, start the app.

## Move data from Cloudflare D1

The export includes the schema and the `d1_migrations` table, so import it
into an **empty** volume before the app's first start:

```sh
# on a machine logged in to Cloudflare
pnpm exec wrangler d1 export warehouse-barcode --remote --output prod.sql

docker compose pull
docker compose down -v            # only if a volume already exists: deletes it
docker compose run --rm -v "$PWD/prod.sql:/tmp/prod.sql:ro" --entrypoint node app \
  /opt/wrangler/node_modules/wrangler/wrangler-dist/cli.js d1 execute warehouse-barcode \
  --local --persist-to /data --config /app/dist/server/wrangler.json --file /tmp/prod.sql --yes
docker compose up -d              # logs "No migrations to apply!"
```

## Notes

workerd has no "production mode": it is already the runtime Cloudflare runs.
The dev tooling comes from the Wrangler/Miniflare layer that provides D1
locally. What the image does about it:

| Dev feature | In this image |
|---|---|
| Explorer API `/cdn-cgi/local/explorer` (reads/writes D1, Host-header check only) | disabled (`X_LOCAL_EXPLORER=false`) |
| Request/log tracing to `/data` | disabled (`X_LOCAL_OBSERVABILITY=false`) |
| Telemetry and error reports to Cloudflare | disabled |
| Live reload, interactive hotkeys | disabled |
| Platform proxy `/cdn-cgi/local/platform-proxy` | still served; requires a random per-start secret (401 without) |
| `/cdn-cgi/local/scheduled`, `/cdn-cgi/local/email` | still served; this app has no such handlers, so they only error |
| Node.js inspector, Wrangler control port | listening inside the container only (loopback / not published) |
| esbuild watcher | running; costs memory, no exposure |

Block `/cdn-cgi/` at the reverse proxy (see the Caddyfile above) so none of
the remaining routes are reachable. A runtime with none of this needs the
Node port: replacing D1 with a SQLite adapter and dropping Wrangler.
