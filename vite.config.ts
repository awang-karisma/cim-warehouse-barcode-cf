import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { fileRoutes } from 'filesystem-routing/vite';
import { defineConfig, type Plugin } from 'vite';
import solid from '@solidjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

const appVersion = process.env.APP_VERSION?.trim() || pkg.version;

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

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    buildClientBeforeWorker,
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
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
  },
});
