import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the same build works at a domain root, under /repo-name/, and inside the iPhone app.
  base: './',
  build: { target: 'es2022' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Forge',
        short_name: 'Forge',
        description: 'Workouts, food and Apple Health in one place.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#111215',
        theme_color: '#111215',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Everything is stored on the phone, including the barcode reader, so the app opens with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        navigateFallbackDenylist: [/\.ics$/],
        importScripts: ['push.js'],
      },
    }),
  ],
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
})
