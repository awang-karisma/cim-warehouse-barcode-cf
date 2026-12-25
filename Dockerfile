# syntax=docker/dockerfile:1
# Self-hosted image: runs the built Worker in Cloudflare's open-source runtime
# (workerd, via `wrangler dev --local`) with D1 persisted as SQLite on /data.

ARG NODE_VERSION=24

# ---- build (native platform: JS output is architecture-independent) ---------
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-slim AS build
WORKDIR /app
RUN npm install -g pnpm@12 && npm cache clean --force

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY docs/package.json ./docs/
COPY patches ./patches
RUN pnpm install --frozen-lockfile

COPY . .
# Build metadata shown in the UI and /health (see scripts/build-info.mjs).
ARG APP_VERSION=""
ARG APP_COMMIT=""
ARG APP_BUILD_DATE=""
ENV APP_VERSION=${APP_VERSION} \
    APP_COMMIT=${APP_COMMIT} \
    APP_BUILD_DATE=${APP_BUILD_DATE} \
    APP_DEPLOY_TARGET=docker
# production (main) or development (dev branch): development ships Solid's dev
# build (reactivity diagnostics in the console) and sourcemaps.
ARG BUILD_MODE=production
# Docs: CI puts its built docs (with screenshots) in prebuilt-docs/ in the build
# context. Without them the docs are built here, without screenshots: this stage
# has no browser, so the capture only warns.
RUN case "$BUILD_MODE" in production|development) ;; *) echo "BUILD_MODE must be production or development" >&2; exit 1 ;; esac \
 && if [ -f prebuilt-docs/index.html ]; then export DOCS_PREBUILT_DIR=prebuilt-docs; \
    else echo "warning: no prebuilt docs in the build context (prebuilt-docs/); building docs without screenshots" >&2; fi \
 && NODE_ENV="$BUILD_MODE" pnpm build --mode "$BUILD_MODE" \
 && node -p "require('./node_modules/wrangler/package.json').version" > /wrangler-version

# ---- wrangler (target platform: pulls the matching workerd binary) -----------
FROM node:${NODE_VERSION}-slim AS wrangler
COPY --from=build /wrangler-version /wrangler-version
# Only wrangler, at the lockfile's version: the runtime image doesn't carry
# vite, tailwind, test tooling, etc.
RUN mkdir -p /opt/wrangler \
 && cd /opt/wrangler \
 && npm init -y >/dev/null \
 && npm install --omit=dev --no-audit --no-fund "wrangler@$(cat /wrangler-version)" \
 && npm cache clean --force

# ---- runtime -----------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ARG APP_VERSION=""
ARG APP_COMMIT=""
ARG APP_BUILD_DATE=""
ARG BUILD_MODE=production
LABEL org.opencontainers.image.title="warehouse-barcode" \
      build.mode="${BUILD_MODE}" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${APP_COMMIT}" \
      org.opencontainers.image.created="${APP_BUILD_DATE}"

# X_LOCAL_EXPLORER: the dev server's explorer API (/cdn-cgi/local/explorer) can
# read and write D1 and is only guarded by a Host-header check, so keep it off.
# X_LOCAL_OBSERVABILITY: don't record every request/log line into /data.
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    WRANGLER_SEND_METRICS=false \
    WRANGLER_SEND_ERROR_REPORTS=false \
    X_LOCAL_EXPLORER=false \
    X_LOCAL_OBSERVABILITY=false \
    PATH=/opt/wrangler/node_modules/.bin:$PATH \
    PORT=8787 \
    DATA_DIR=/data
WORKDIR /app

COPY --from=wrangler /opt/wrangler /opt/wrangler
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY docker/backup.mjs ./docker/backup.mjs

RUN chmod +x /usr/local/bin/entrypoint.sh \
 && mkdir -p /data \
 && chown -R node:node /app /data

USER node
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# tini forwards SIGTERM to wrangler (exec'd by the entrypoint), which stops
# its workerd children, and reaps zombies.
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/entrypoint.sh"]
