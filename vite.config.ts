/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// GitHub Pages sirve el sitio en https://<usuario>.github.io/plano-ya/,
// por eso los assets tienen que salir con ese prefijo.
export default defineConfig({
  base: '/plano-ya/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
