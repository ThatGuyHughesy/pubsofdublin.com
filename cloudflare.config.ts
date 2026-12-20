import { defineConfig } from 'cf/config';

// The site is fully prerendered, so this is an assets-only Worker: `npm run deploy`
// builds with Astro and uploads dist/. (The name avoids the existing "pubsofdublin" Worker.)
export default defineConfig({
  worker: {
    name: 'pubsofdublin-terrace',
    compatibilityDate: '2026-12-01',
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
  },
});
