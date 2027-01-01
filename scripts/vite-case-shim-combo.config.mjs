import path from 'node:path';
import { createRequire } from 'node:module';

const WEB_DIR = 'c:\\almeaago\\almeaa-qf-combo-1231\\apps\\web';
const ANALYTICS_DIR = path.join(WEB_DIR, 'src', 'features', 'classroom', 'components', 'analytics');
const require = createRequire(path.join(WEB_DIR, 'package.json'));
const react = require('@vitejs/plugin-react');

// External test-only config shim for Windows case-collision (since #730 is intentionally excluded from combo #726+#728+#731)
export default {
  root: WEB_DIR,
  plugins: [
    {
      name: 'almeaa-win32-exact-case-shim-combo',
      enforce: 'pre',
      resolveId(source) {
        if (source === './ClassroomProfessionalEvidence') {
          return path.join(ANALYTICS_DIR, 'ClassroomProfessionalEvidence.tsx');
        }
        return null;
      },
    },
    react(),
  ],
  server: {
    host: '127.0.0.1',
    port: 14231,
    strictPort: true,
    fs: {
      allow: [WEB_DIR, 'c:\\almeaago\\almeaa-lesson-e2e-1231\\apps\\web\\node_modules'],
    },
    proxy: {
      '/api': { target: 'http://127.0.0.1:18231', changeOrigin: false },
      '/ws': { target: 'ws://127.0.0.1:18231', ws: true, changeOrigin: false },
    },
  },
};
