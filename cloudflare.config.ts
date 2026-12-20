import { defineConfig } from 'cf/config';

// The site is fully prerendered, so this is an assets-only Worker: `npm run deploy`
// builds with Astro and uploads dist/ to pubsofdublin.com.
export default defineConfig({
  worker: {
    name: 'pubsofdublin',
    compatibilityDate: '2026-12-01',
    domains: ['pubsofdublin.com', 'www.pubsofdublin.com'],
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
  },
});
