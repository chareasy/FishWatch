import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // GitHub Pages serves this project from https://<user>.github.io/FishWatch/,
  // so production asset URLs need the repository prefix. Dev keeps the root
  // base so the local server and Playwright tests still run at 127.0.0.1:5188/.
  base: command === 'build' ? '/FishWatch/' : '/',
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4188,
    strictPort: true,
  },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
}));
