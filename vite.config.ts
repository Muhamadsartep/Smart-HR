import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
// Note: basicSsl removed — self-signed certs break mobile browser fetch requests

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon-192.png', 'icon-512.png', 'logo.png'],
        manifest: {
          name: 'Shahd HR',
          short_name: 'Shahd HR',
          description: 'Shahd HR - Employee and Attendance Management System',
          theme_color: '#0f172a',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
            { src: 'logo.png', sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024, // Increased to 15MB for large images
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
    build: {
      // Target ES2017 + Chrome 64 so Android 7-10 WebViews (Chrome 53-75 era)
      // can parse the bundle without crashing on unsupported syntax.
      target: ['es2017', 'chrome64'],
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/leaflet/') || id.includes('node_modules/react-leaflet/')) {
              return 'leaflet-vendor';
            }
            if (id.includes('node_modules/xlsx/')) {
              return 'xlsx-vendor';
            }
            if (id.includes('node_modules/html5-qrcode/')) {
              return 'html5-qrcode-vendor';
            }
          }
        }
      }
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
          // Port 1414 — matches PORT= in server/.env
          target: 'http://localhost:1414',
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
          target: 'http://localhost:1414',
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});