import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

// The original sample (with spaces in its name) stays in the repo as the input for "npm run optimize:sample",
// but the site only uses the clean copy in /notes/samples. Do not ship the 15 MB original twice.
const dropSpacedOriginal = () => {
  let outDir = 'dist';
  return {
    name: 'drop-spaced-original-sample',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    closeBundle() {
      fs.rmSync(path.join(outDir, 'notes/cbsemaths/Sample 10th Cbse Maths E-book.pdf'), { force: true });
      fs.rmSync(path.join(outDir, 'notes/matricmaths'), { recursive: true, force: true });
    },
  };
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // A standalone web dev server uses the same reachable API as the mobile app.
  // Set API_PROXY_TARGET for explicit local candidate-backend testing.
  const apiTarget = env.API_PROXY_TARGET || 'https://no-1-vetrri-academy.onrender.com';
  const configureProxy = (proxy) => {
    // Browser requests are same-origin to Vite. Forward server-to-server without
    // a browser Origin, so an occupied dev port does not break upstream CORS.
    proxy.on('proxyReq', (request) => request.removeHeader('origin'));
    proxy.on('proxyReqWs', (request) => request.removeHeader('origin'));
  };
  return {
  build: {
    rollupOptions: {
      input: {
        app: path.resolve(process.cwd(), 'index.html'),
        designSystem: path.resolve(process.cwd(), 'design-system.html'),
      },
    },
  },
  plugins: [react(), dropSpacedOriginal()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        configure: configureProxy,
      },
      '/socket.io': {
        target: apiTarget,
        ws: true,
        changeOrigin: true,
        configure: configureProxy,
      },
    },
  },
  };
})
