import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

const HA_TARGET = 'http://homeassistant.local:8123';
const LAYOUT_FILE = path.resolve(__dirname, 'data', 'house-layout.json');
const APPLE_TOUCH_ICON_FILE = path.resolve(__dirname, 'assets', 'apple-touch-icon.png');
const APP_BUILD_ID = String(Date.now());

function buildVersionPlugin(): Plugin {
  return {
    name: 'storybook-build-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ build: APP_BUILD_ID }),
      });
    },
  };
}

function inlineAppleTouchIconPlugin(): Plugin {
  return {
    name: 'inline-apple-touch-icon',
    transformIndexHtml(html) {
      const cleanedHtml = html.replace(
        /<link\b[^>]*\brel=["']apple-touch-icon(?:-precomposed)?["'][^>]*>\s*/gi,
        ''
      );
      const base64 = fs.readFileSync(APPLE_TOUCH_ICON_FILE).toString('base64');
      return {
        html: cleanedHtml,
        tags: [
          {
            tag: 'link',
            attrs: {
              rel: 'apple-touch-icon',
              sizes: '180x180',
              href: `data:image/png;base64,${base64}`,
            },
            injectTo: 'head',
          },
        ],
      };
    },
  };
}

function layoutPersistencePlugin(): Plugin {
  return {
    name: 'house-layout-persistence',
    configureServer(server) {
      server.middlewares.use('/api/layout', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'GET') {
          try {
            if (fs.existsSync(LAYOUT_FILE)) {
              const raw = fs.readFileSync(LAYOUT_FILE, 'utf-8');
              res.statusCode = 200;
              res.end(raw);
            } else {
              res.statusCode = 200;
              res.end(JSON.stringify({ exists: false }));
            }
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              fs.mkdirSync(path.dirname(LAYOUT_FILE), { recursive: true });
              fs.writeFileSync(LAYOUT_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
              res.statusCode = 200;
              res.end(JSON.stringify({ ok: true }));
            } catch (err) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: String(err) }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID),
  },
  plugins: [
    react(),
    tailwindcss(),
    layoutPersistencePlugin(),
    inlineAppleTouchIconPlugin(),
    buildVersionPlugin(),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    watch: {
      ignored: [/house-layout\.json$/, /tsconfig\.tsbuildinfo$/],
    },
    proxy: {
      '/ha-api': {
        target: HA_TARGET,
        changeOrigin: true,
        ws: true,
        rewrite: (p) => p.replace(/^\/ha-api/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('Origin', HA_TARGET);
          });
          proxy.on('proxyReqWs', (proxyReq) => {
            proxyReq.setHeader('Origin', HA_TARGET);
          });
        },
      },
    },
  },
});
