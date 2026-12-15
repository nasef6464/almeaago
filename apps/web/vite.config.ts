import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.E2E_API_TARGET || 'http://127.0.0.1:8080',
        changeOrigin: true,
        // Classroom live stream is a WebSocket under /api; without ws:true
        // the dev proxy never upgrades and pages fall back to polling.
        ws: true,
        configure: (proxy) => {
          proxy.on('error', (err, _req, res) => {
            if ('writeHead' in res && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Backend unreachable in mocked CI mode', message: err.message }));
            }
          });
        },
      },
      '/health': {
        target: process.env.E2E_API_TARGET || 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
});
