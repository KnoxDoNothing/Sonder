import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { existsSync } from 'node:fs';

const MODEL_PATH = '/models/pose_landmarker_lite.task';
const OFFICIAL_MODEL_PATH = '/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

export default defineConfig({
  // In development the model is served from our own address: when the file was not downloaded at build time (offline, blocked),
  // Vite fetches Google's file server-side, so the browser never makes a cross-origin request (no CORS involved).
  server: {
    proxy: {
      [MODEL_PATH]: {
        target: 'https://storage.googleapis.com',
        changeOrigin: true,
        timeout: 20_000,
        rewrite: () => OFFICIAL_MODEL_PATH,
        bypass: () => (existsSync(path.resolve(import.meta.dirname, 'public', 'models', 'pose_landmarker_lite.task')) ? MODEL_PATH : undefined),
      },
    },
  },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'WifeShot',
        short_name: 'WifeShot',
        description: '讓不會拍照的老公，也能把老婆拍成女主角。',
        lang: 'zh-Hant',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#FAF5EC',
        theme_color: '#FAF5EC',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], navigateFallback: '/index.html' },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/**/*.test.ts'],
  },
});
