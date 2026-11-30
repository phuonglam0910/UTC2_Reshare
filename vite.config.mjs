import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  appType: 'mpa',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3000'
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3000'
    }
  },
  build: {
    rollupOptions: {
      input: {
        dashboard: resolve(root, 'dashboard.html'),
        home: resolve(root, 'index.html'),
        itemExchange: resolve(root, 'item-exchange.html'),
        login: resolve(root, 'login.html'),
        lostFound: resolve(root, 'lost-found.html')
      }
    }
  }
});
