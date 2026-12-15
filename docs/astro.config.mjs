import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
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
          items: ['access', 'troubleshooting'],
        },
        {
          label: 'Development & deployment',
          translations: { id: 'Pengembangan & penerapan' },
          items: ['setup/local', 'setup/cloudflare', 'setup/migrations', 'setup/docker'],
        },
      ],
    }),
  ],
});
