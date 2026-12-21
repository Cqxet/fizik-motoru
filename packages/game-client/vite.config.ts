import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    strictPort: false,
    // Aşama 7'de fizik bir Web Worker'a taşındığında SharedArrayBuffer
    // gerekebilir; bu durumda COOP/COEP başlıkları burada açılacak.
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        dyno: resolve(import.meta.dirname, 'dyno.html'),
        vehicle: resolve(import.meta.dirname, 'vehicle.html'),
        garage: resolve(import.meta.dirname, 'garage.html'),
      },
    },
  },
});
