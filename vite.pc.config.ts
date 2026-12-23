import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { csp } from './vite.config.ts';

/** Het scherm van Ladescan voor pc: alles in pc/dist, zonder service worker en zonder iets van internet te laden. */
const WORKER = 'https://ladescan.ladescan-worker.workers.dev';
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

function cspPlugin(): Plugin {
  return {
    name: 'ladescan-pc-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp(WORKER)}" />`,
      ),
  };
}

export default defineConfig({
  root: 'pc',
  base: '/',
  publicDir: false,
  resolve: { alias: { '/src': resolve(import.meta.dirname, 'src') } },
  define: { __APP_VERSIE__: JSON.stringify(pkg.version), __BUILD_DATUM__: JSON.stringify(new Date().toISOString()) },
  plugins: [preact(), cspPlugin()],
  build: { outDir: 'dist', emptyOutDir: true },
  worker: { format: 'es' },
});
