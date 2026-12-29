---
title: "Cloudflare Workers"
description: "Set up the databases, sign-in and automatic deployments for the development and production sites."
---

The app runs on Cloudflare Workers and stores its data in a D1 database connected as `DB`. The same deployment also serves these docs and their search index at `/docs/`. The docs are public and don't need sign-in.

## Connect the databases

After you [install the dependencies](../local/), sign in to the correct Cloudflare account. For a new installation, create one database for development and one for production. If the databases already exist, use their IDs instead.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create warehouse-barcode-dev
pnpm exec wrangler d1 create warehouse-barcode
```

In `wrangler.jsonc`:

- Set `database_id` under `env.dev` to the development database ID.
- Set `database_id` under `env.prod` and in the top-level `d1_databases` to the production database ID.

Never copy database IDs from another installation.

## Set up GitHub Actions

In GitHub, create two environments named `dev` and `prod`. Add these to each one:

- **Secrets:** a `CLOUDFLARE_API_TOKEN` that can deploy Workers and change D1 databases, and the app's `JWT_SECRET`.
- **Variables:** `CLOUDFLARE_ACCOUNT_ID`, and the app's `GOOGLE_CLIENT_ID` and `SUPERADMIN_EMAILS`. See [Set up sign-in](../local/) for the app values. In Google OAuth, add the site's HTTPS address as an authorized origin.
- **Optional variables:** `D1_DATABASE_ID` replaces the database ID from `wrangler.jsonc` for that environment. `CUSTOM_DOMAIN` sets a custom domain for the Worker.

Optional repository secrets, outside the environments: `REPOSITORY_PUSH_ACCESS` when `dev` or `main` is protected (see the [one-time release setup](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases)), and, only for the **Refresh docs screenshots** workflow, `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` of an Accurate Online test account.

:::caution
If the Google client ID is missing or empty, anyone can use the app without signing in. Add the app secrets and variables before you share the address. Values in your local `.dev.vars` file are not deployed.
:::

## Release and check

First, complete the [one-time release setup](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/README.md#prepare-github-releases).

- **Development:** push a change that triggers a release (such as a `feat:` or `fix:` commit) to `dev`. This publishes a prerelease.
- **Production:** merge the automatic pull request into `main` with **Create a merge commit**.

The [workflow](https://github.com/awang-karisma/cim-warehouse-barcode-cf/blob/main/.github/workflows/ci-deploy.yml) runs the checks and builds the docs. Once the checks pass it builds the Docker image and the Worker side by side. Only if both builds succeed does it apply [pending migrations](../migrations/), upload the app secrets and variables you provided, deploy the Worker, tag the Docker image and publish the release.

To run it by hand, open **Actions → CI, Deploy & Docker Image → Run workflow**. Choose the `dev` branch for development or `main` for production. If there is nothing new to release, it deploys the current commit without creating a release.

After deploying, open `/health` to check the commit. Then open the app in a private browser window to make sure it asks you to sign in.

`pnpm deploy` uses the default Worker settings. It doesn't deploy to `dev` and doesn't run migrations.
