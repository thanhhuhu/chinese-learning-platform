import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable app with an offline shell. Reviews offline use IndexedDB (src/features/offline);
    // the service worker only makes the app itself open without a connection.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Học tiếng Trung',
        short_name: 'Học Trung',
        description: 'Từ vựng, từ điển, thẻ ôn tập, luyện viết và nghe tiếng Trung.',
        lang: 'vi',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#4F46E5',
        background_color: '#ffffff',
        categories: ['education'],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Ôn tập', url: '/flashcards/review', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] },
          { name: 'Từ điển', url: '/dictionary', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // App code is precached so every page opens offline. The big optional parts
        // (PDF reader worker, OCR) load from the network on first use, then stay cached.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/pdf.worker*', '**/tesseract*'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/health/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'clp-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: { cacheName: 'clp-fonts', expiration: { maxEntries: 60, maxAgeSeconds: 365 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Stroke-order data for the writing pages
            urlPattern: ({ url }) => /hanzi-writer-data/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'clp-hanzi', expiration: { maxEntries: 3000, maxAgeSeconds: 365 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // Pages read through the API show their last copy when offline. Cleared on sign-out.
            // Reviews are left out: offline review works from the saved pack instead.
            urlPattern: ({ url, request, sameOrigin }) =>
              sameOrigin && request.method === 'GET' && url.pathname.startsWith('/api/v1/') && !/^\/api\/v1\/(ai|reviews)\b/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'clp-api', networkTimeoutSeconds: 6, expiration: { maxEntries: 400, maxAgeSeconds: 14 * 86400 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries change far less often than app code. Keeping them in their own files lets the
        // browser reuse its cached copy after each deploy instead of downloading everything again.
        // Higher priority claims a module first: React must not be pulled into the animation
        // chunk (which would then be needed on every page).
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 30 },
            { name: 'vendor-supabase', test: /[\\/]node_modules[\\/]@supabase[\\/]/, priority: 20 },
            { name: 'vendor-motion', test: /[\\/]node_modules[\\/](motion-dom|motion-utils|framer-motion)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
