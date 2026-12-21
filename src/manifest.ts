import type { ManifestOptions } from 'vite-plugin-pwa';

// What the phone uses when Flow is added to the home screen.
export const manifest: Partial<ManifestOptions> = {
  name: 'Flow',
  short_name: 'Flow',
  description: 'Learn a language from sets of real sentences.',
  lang: 'en',
  start_url: '.',
  scope: '.',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
