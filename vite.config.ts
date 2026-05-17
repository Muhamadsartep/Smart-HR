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
          name: 'HR & Payroll SaaS',
          short_name: 'HRIS',
          description: 'Multi-Tenant HR & Payroll Management System',
          theme_color: '#0f172a',
          background_color: '#ffffff',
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
          maximumFileSizeToCacheInBytes: 10485760, // 10MB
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
        '@assets': path.resolve(__dirname, 'src/assets/images'),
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
      watch: {
        ignored: (filePath: string) => {
          const rel = filePath.replace(process.cwd(), '');
          return !rel.startsWith('/src') && !rel.startsWith('/public') && rel !== '';
        },
      },
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
