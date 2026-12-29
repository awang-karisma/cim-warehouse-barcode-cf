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
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
      },
      {
        extends: true,
        resolve: { conditions: ['browser', 'development'] },
        ssr: {
          resolve: {
            conditions: ['browser', 'development'],
            externalConditions: ['browser', 'development'],
          },
          noExternal: true,
        },
        test: { name: 'opname-ui', include: ['src/pages/LocalOpname.ui-test.ts', 'src/pages/opname/ExportReadiness.ui-test.ts', 'src/components/ExcelColumnImporter.ui-test.ts', 'src/components/barcode/TestPrint.ui-test.ts', 'src/i18n/I18nProvider.ui-test.tsx'] },
      },
    ],
  },
});
