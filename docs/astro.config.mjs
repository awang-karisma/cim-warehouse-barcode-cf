import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightStaticGlossary from 'starlight-static-glossary';
import { resolveBuildInfo } from '../scripts/build-info.mjs';

export default defineConfig({
  base: '/docs',
  outDir: '../public/docs',
  vite: {
    define: { 'import.meta.env.PUBLIC_APP_VERSION': JSON.stringify(resolveBuildInfo().version) },
  },
  integrations: [
    starlight({
      title: 'Warehouse Barcode',
      components: { SiteTitle: './src/SiteTitle.astro' },
      plugins: [
        starlightStaticGlossary({
          // Per-locale files rely on patches/starlight-static-glossary@0.3.0.patch.
          // Keep both in step with GLOSSARY.md at the repository root.
          data: { root: './src/data/glossary/en.json', id: './src/data/glossary/id.json' },
          showAliases: false,
        }),
      ],
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/awang-karisma/cim-warehouse-barcode-cf' }],
      locales: {
        root: { label: 'English', lang: 'en' },
        id: { label: 'Bahasa Indonesia' },
      },
      sidebar: [
        { slug: '' },
        {
          label: 'Stock opname',
          translations: { id: 'Stok opname' },
          items: ['stock/sessions', 'stock/counting', 'stock/results'],
        },
        {
          label: 'Barcode printing',
          translations: { id: 'Cetak barcode' },
          items: ['labels/queue', 'labels/design', 'labels/printing'],
        },
        {
          label: 'Administration',
          translations: { id: 'Administrasi' },
          items: ['access', 'setup/install-helper', 'troubleshooting'],
        },
        {
          label: 'Development & deployment',
          translations: { id: 'Pengembangan & penerapan' },
          items: ['setup/local', 'setup/cloudflare', 'setup/migrations', 'setup/permissions', 'setup/docker', 'setup/connect-helper'],
        },
      ],
    }),
  ],
});
