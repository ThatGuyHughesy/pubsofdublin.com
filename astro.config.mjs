// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://pubsofdublin.com',
  integrations: [sitemap({ filter: (page) => !page.includes('/dev/') && !/\/404\/?$/.test(page) })],
  vite: {
    plugins: [tailwindcss()],
    ssr: { external: ['@resvg/resvg-js', 'wawoff2'] },
    optimizeDeps: { exclude: ['@resvg/resvg-js', 'wawoff2'] },
  },
});
