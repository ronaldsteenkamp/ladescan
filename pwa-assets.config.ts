import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Icoon: rij doosjes boven een ladefront, accent #0F5E5A op papier #F7F6F3.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: { background: '#f7f6f3' } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: '#f7f6f3' } },
  },
  images: ['public/logo.svg'],
});
