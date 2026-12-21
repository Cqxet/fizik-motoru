import { defineConfig } from 'vitest/config';

// Tek kök yapılandırma: bütün paket testleri Node ortamında çalışır.
// Bu bilinçli bir tercih: fizik çekirdeğinin tarayıcı olmadan çalıştığını
// her test koşusu zaten kanıtlamış olur.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/*/test/**/*.test.ts', 'tools/*/test/**/*.test.ts'],
  },
});
