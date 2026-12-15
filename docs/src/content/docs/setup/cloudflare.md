---
title: "Cloudflare Workers"
description: "Configure D1 bindings, sign-in and branch-based deployments for development and production."
---

The app runs on Cloudflare Workers with a D1 binding named `DB`. Cloudflare serves `/docs/` and its search index as public static assets from the same deployment. No separate site or sign-in is required.

## Connect the databases

After [installing dependencies](../local/), sign in to the intended Cloudflare account. For a new installation, create separate databases. For existing deployments, use the existing IDs instead.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create warehouse-barcode-dev
pnpm exec wrangler d1 create warehouse-barcode
```

In `wrangler.jsonc`, set `database_id` for `env.dev` to the development ID. Set both `env.prod` and the top-level binding to the production ID. Do not reuse another installation's IDs.

## Configure GitHub Actions

Create GitHub environments `dev` and `prod`. Set the following for each environment:

- **Deployment secrets:** `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` with access to deploy the Worker and migrate D1.
- **Worker secrets:** `GOOGLE_CLIENT_ID`, `JWT_SECRET` and `SUPERADMIN_EMAILS`. Follow the [authentication settings](../local/) and register the deployed HTTPS origin in Google OAuth.
- **Optional variables:** `D1_DATABASE_ID` overrides the database ID for that workflow run. `CUSTOM_DOMAIN` sets the Worker domain.

:::caution
A missing or blank Google client ID bypasses sign-in. Set the Worker secrets before making the app available. Local `.dev.vars` values do not deploy.
:::

## Release and verify

Complete the [one-time release setup](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases). Push a releasable change to `dev` for a prerelease. Merge the automatic pull request into `main` with **Create a merge commit** for production. The [workflow](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/.github/workflows/ci-deploy.yml) runs checks, stages the image, applies [pending migrations](../migrations/), syncs supplied secrets and deploys the Worker before publishing the release.

For a manual run, open **Actions → CI, Deploy & Docker Image → Run workflow**. Choose `dev` for development or `main` for production. With no version bump, this deploys a commit-specific build without a new release. Check `/health` for the build commit and open the app in a signed-out browser to confirm it requires sign-in.

`pnpm deploy` uses the default Worker configuration. It does not select `dev` or run migrations.
