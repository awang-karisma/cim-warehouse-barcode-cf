import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { fileRoutes } from 'filesystem-routing/vite';
import { defineConfig, type Plugin } from 'vite';
import solid from '@solidjs/vite-plugin';
import { buildInfoDefines } from './scripts/build-info.mjs';

// Ensure the client bundle and its manifest are built before Cloudflare builds
// the SSR Worker in client-mode (`ssr: false`), so embedded asset hashes match.
const buildClientBeforeWorker: Plugin = {
  name: 'warehouse:client-first-build',
  apply: 'build',
  buildApp: {
    order: 'pre',
    async handler(builder) {
      const client = builder.environments.client;
      if (client && !client.isBuilt) {
        await builder.build(client);
      }
    },
  },
};

// The docs screenshot capture runs the app against a throwaway Wrangler config
// and local state in this directory, so it never reads `.dev.vars` (no-sign-in
// mode) or touches the developer's local D1 database.
const localStateDir = process.env.WAREHOUSE_LOCAL_STATE_DIR;

export default defineConfig(({ mode }) => ({
  define: buildInfoDefines(),
  plugins: [
    buildClientBeforeWorker,
    cloudflare({
      viteEnvironment: { name: 'ssr' },
      ...(localStateDir && {
        configPath: `${localStateDir}/wrangler.json`,
        persistState: { path: `${localStateDir}/state` },
      }),
    }),
    tailwindcss(),
    solid({
      start: {
        middleware: './src/middleware.ts',
      },
      env: false,
      ssr: false,
      diagnostics: true,
      serverFunctions: { devMiddleware: false },
      extensions: ['.jsx', '.tsx'],
    }),
    fileRoutes({ types: true }),
  ],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 3000,
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    // Development builds (dev branch image) ship sourcemaps for readable stacks.
    sourcemap: mode === 'development',
  },
}));
