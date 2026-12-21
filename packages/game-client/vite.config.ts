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
  },
});
