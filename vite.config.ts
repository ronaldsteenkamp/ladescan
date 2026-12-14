/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

import type { Plugin } from 'vite';

/**
 * Content-Security-Policy voor de gebouwde app (in dev niet, want Vite gebruikt daar inline scripts en websockets).
 * Netwerkverkeer mag alleen naar de app zelf en naar de Worker. Stel een eigen domein in met
 * LADESCAN_WORKER_HERKOMST=https://ladescan.voorbeeld.nl bij het bouwen; standaard is dat elke *.workers.dev.
 */
export function csp(worker = process.env.LADESCAN_WORKER_HERKOMST || 'https://*.workers.dev'): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: mediastream:",
    "font-src 'self'",
    `connect-src 'self' ${worker}`,
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

function cspPlugin(): Plugin {
  return {
    name: 'ladescan-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp()}" />`,
      ),
  };
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// `npm run dev:telefoon` start met HTTPS op het netwerk, zodat de camera op je telefoon werkt.
export default defineConfig(({ command, mode, isPreview }) => ({
  base: command === 'build' || isPreview ? '/ladescan/' : '/',
  server: { port: 5184 },
  define: {
    __APP_VERSIE__: JSON.stringify(pkg.version),
    __BUILD_DATUM__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    preact(),
    cspPlugin(),
    mode === 'telefoon' && basicSsl(),
    VitePWA({
      // 'prompt': een nieuwe versie wordt pas actief na "Bijwerken" (nooit midden in een scan)
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['logo.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Ladescan – voorraad tellen',
        short_name: 'Ladescan',
        description: 'Lade voor lade de voorraad tellen met de DataMatrix-codes op de doosjes.',
        lang: 'nl',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f7f6f3',
        theme_color: '#f7f6f3',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  worker: { format: 'es' },
  test: {
    environment: 'node',
    // De Worker heeft eigen afhankelijkheden en tests: `cd worker && npm test`
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts'],
      exclude: ['src/lib/**/*.test.ts'],
      reporter: ['text-summary', 'text', 'html'],
    },
  },
}));
