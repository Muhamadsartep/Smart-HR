import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      basicSsl(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon-192.png', 'icon-512.png'],
        manifest: {
          name: 'Field Worker Tracker',
          short_name: 'FieldTrack',
          description: 'GPS-based attendance and clock-in/out for road construction field workers',
          theme_color: '#0f172a',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 10_485_760,
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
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
      host: true,
      port: 5173, // جیاوازە بۆ ئەوەی پێکدادان دروست نەبێت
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
          target: 'http://127.0.0.1:5000', // باک-ئێند لەسەر پۆرتی 5000 کار دەکات
          changeOrigin: true,
          secure: false,
          configure: (proxy, _options) => {
            proxy.on('proxyReq', (proxyReq, req, _res) => {
              const cookieHeader = req.headers.cookie;
              if (cookieHeader && typeof cookieHeader === 'string' && cookieHeader.length > 2000) {
                const cookies = cookieHeader.split(';').map(c => c.trim());
                const uniqueCookies = new Map();
                for (const c of cookies) {
                  const [key, ...valParts] = c.split('=');
                  if (!uniqueCookies.has(key)) {
                    uniqueCookies.set(key, valParts.join('='));
                  }
                }
                const cleaned = Array.from(uniqueCookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
                proxyReq.setHeader('cookie', cleaned);
              }
              if (req.url && req.url.includes('/auth/login')) {
                proxyReq.removeHeader('cookie');
              }
            });
          }
        },
        '/uploads': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
      },
    },
  };
});