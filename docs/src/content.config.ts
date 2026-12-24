import { defineCollection } from 'astro:content';
import { docsLoader, i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { glossarySchema } from 'starlight-static-glossary/schema';

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema({ extend: glossarySchema() }) }),
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
};
