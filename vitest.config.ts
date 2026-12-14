import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import solid from '@solidjs/vite-plugin';
import { buildInfoDefines } from './scripts/build-info.mjs';

export default defineConfig({
  define: buildInfoDefines(),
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
