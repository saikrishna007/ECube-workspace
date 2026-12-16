import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// The clickable demo (npm run build:demo, src/demo): plain files with the
// recorded sample answers beside the page, no service worker.
function demoFiles(): Plugin {
  return {
    name: 'ecube-demo-files',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'demo-data.json', source: readFileSync('src/demo/data/demo-data.json', 'utf8') });
    },
    transformIndexHtml(html) {
      // The demo runs inside another page's frame, so it does not draw under a phone's top bar.
      return html.replace(', viewport-fit=cover', '').replace(
        /<title>[^<]*<\/title>/,
        '<title>ECube Workspace demo</title>\n    <meta name="claude:search" content="A clickable demo of ECube Workspace, an internal app for an investment advisory team, with made-up sample data. Open swim-lane deal boards, companies, the weekly log, compliance, tasks and the Monday review dashboard, as management or as a team member. Changes are not saved." />',
      );
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  plugins: [
    react(),
    ...(mode === 'demo' ? [demoFiles()] : []),
    VitePWA({
      disable: mode === 'demo',
      // The app asks before switching to a new version, so nobody loses a half-filled form.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'ECube Workspace',
        short_name: 'ECube',
        description: 'ECube Investment Advisors: deals, companies, tasks and the weekly review.',
        lang: 'en-IN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        // Placeholder colours and icons from tokens.css; the design pass replaces the icons.
        theme_color: '#0f7c82',
        background_color: '#f3f5f7',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only the app's own files. Data from the database is never stored by
        // the service worker (offline lists are kept by src/lib/offline.ts and
        // wiped on sign-out). The Excel writer is left out: export needs the
        // connection anyway.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        globIgnores: ['**/exceljs*'],
        navigateFallback: '/index.html',
        // /api/* is answered by Cloudflare (the health check), never by the app shell.
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Libraries change rarely, so they go in their own files that browsers
        // keep between releases. Charts load only with the pages that draw them.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (/node_modules\/(@tanstack|zod)\//.test(id)) return 'vendor-data';
          return undefined;
        },
      },
    },
  },
  define: {
    'import.meta.env.VITE_DEMO': JSON.stringify(mode === 'demo' ? '1' : ''),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(`${pkg.version}-${Date.now()}`),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
}));
