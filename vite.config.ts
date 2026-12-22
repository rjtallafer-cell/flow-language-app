import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { manifest } from './src/manifest.ts';

// BASE_PATH is set by the deploy job (the site lives under /flow-language-app/ on GitHub Pages).
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest,
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,json,woff2}'] },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
