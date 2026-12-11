/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// GitHub Pages sirve el sitio en https://<usuario>.github.io/plano-ya/,
// por eso los assets tienen que salir con ese prefijo.
export default defineConfig({
  base: '/plano-ya/',
  build: {
    // Rutas relativas a la raíz del repo (desde donde corre npm run build).
    rolldownOptions: {
      input: {
        main: 'index.html',
        // Página de prueba manual de la sesión AR (T1.4), para abrirla directo desde el celu:
        // https://gerolelan.github.io/plano-ya/src/ar/webxr/prueba.html
        pruebaAr: 'src/ar/webxr/prueba.html',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
