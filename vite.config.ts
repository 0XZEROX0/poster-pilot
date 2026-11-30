/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative base so the same build works on GitHub Pages, Firebase Hosting or any other host.
  base: './',
  // Firebase's pipelines-only regex engine is left out (see src/re2js-stub.ts).
  resolve: { alias: { re2js: fileURLToPath(new URL('./src/re2js-stub.ts', import.meta.url)) } },
  test: { include: ['tests/**/*.test.ts'] },
  build: {
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.png', 'favicon-32.png', 'apple-touch-icon.png', 'static-mark.png', 'static-logo.png'],
      manifest: {
        name: 'Static OS',
        short_name: 'Static OS',
        description: "Static's workspace: prices, PC builds and quotations, offers and posters.",
        theme_color: '#283890',
        background_color: '#f3f5f9',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
