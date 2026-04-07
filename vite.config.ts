import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['garmyan-medical-city.jpg'],
        manifest: {
          name: 'Garmyan Medical City HRIS',
          short_name: 'GMC HR',
          description: 'Hospital HR & Payroll ERP — شاری پزیشکی گەرمیان',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/',
          icons: [
            { src: 'garmyan-medical-city.jpg', sizes: '192x192', type: 'image/jpeg' },
            { src: 'garmyan-medical-city.jpg', sizes: '512x512', type: 'image/jpeg', purpose: 'any maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg}'],
          runtimeCaching: [
            {
              urlPattern: /^https?:\/\/.*\/api\/.*/,
              handler: 'NetworkFirst',
              options: { cacheName: 'api-cache', expiration: { maxAgeSeconds: 300 } },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: ['jspdf', 'jspdf-autotable', 'xlsx'],
    },
    server: {
      host: '0.0.0.0',
      port: 5000,
      strictPort: true,
      allowedHosts: true,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
      },
      watch: {
        ignored: (filePath: string) => {
          const rel = filePath.replace(process.cwd(), '');
          return !rel.startsWith('/src') && !rel.startsWith('/public') && rel !== '';
        },
      },
      hmr: {
        host: process.env.REPLIT_DEV_DOMAIN || 'localhost',
        clientPort: 5000,
        protocol: 'wss',
      },
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
