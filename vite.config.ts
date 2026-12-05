import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'icon.svg',
          'og-banner.jpg',
          'screenshots/*.png',
          'screenshots/*.jpg',
        ],
        manifest: {
          id: '/',
          name: 'مداد الرحمن — المنصة الإسلامية والبرمجية الشاملة',
          short_name: 'مداد الرحمن',
          description:
            'منصة مداد الرحمن: المصحف المرتل بالتجويد الملون، الموسوعة الفقهية والأذكار، بث الحرمين، محادثة Gemini بـ 13 أداة، ووكيل OpenCode بـ 58 أداة.',
          lang: 'ar',
          dir: 'rtl',
          theme_color: '#059669',
          background_color: '#070A0F',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['education', 'developer', 'productivity', 'books'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: '/screenshots/quran-workspace.png',
              sizes: '960x540',
              type: 'image/png',
              form_factor: 'wide',
              label: 'القرآن الكريم بالتجويد الملون ومواقيت الصلاة وبث الحرمين',
            },
            {
              src: '/screenshots/opencode-cockpit.png',
              sizes: '960x540',
              type: 'image/png',
              form_factor: 'wide',
              label: 'بيئة OpenCode مع بث SSE المباشر والأدوات الـ 58 وشريط الأذونات',
            },
            {
              src: '/screenshots/islamic-encyclopedia.png',
              sizes: '960x540',
              type: 'image/png',
              form_factor: 'wide',
              label: 'الموسوعة الفقهية والحديثية والأذكار والمسبحة الرقمية',
            },
            {
              src: '/screenshots/mobile-dark.jpg',
              sizes: '720x1560',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'واجهة الهاتف الداكنة — محادثة Gemini والأدوات الـ 13',
            },
            {
              src: '/screenshots/mobile-light.jpg',
              sizes: '720x1560',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'واجهة الهاتف الفاتحة — متابعة مظهر الجهاز تلقائياً',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: null,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      sourcemap: false,
      cssMinify: true,
      chunkSizeWarningLimit: 2000,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true' ? { port: 24679 } : false,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
