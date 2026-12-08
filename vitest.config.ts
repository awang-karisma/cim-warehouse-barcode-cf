import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import solid from '@solidjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

const appVersion = process.env.APP_VERSION?.trim() || pkg.version;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    solid({
      env: false,
      ssr: false,
      extensions: ['.jsx', '.tsx'],
    }),
  ],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./vitest-server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    globals: false,
    setupFiles: ['./vitest-setup.ts'],
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
