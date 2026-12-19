import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          const normalized = id.replaceAll('\\', '/');
          if (!normalized.includes('/node_modules/')) return;
          if (normalized.includes('/node_modules/pdfjs-dist/')) return 'pdfjs';
          if (normalized.includes('/node_modules/katex/')) return 'katex';
          if (normalized.includes('/node_modules/plyr/')) return 'plyr';
          if (normalized.includes('/node_modules/lucide-react/')) return 'lucide';
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/react-router/') ||
            normalized.includes('/node_modules/react-router-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.E2E_API_TARGET || 'http://127.0.0.1:8080',
        changeOrigin: true,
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
