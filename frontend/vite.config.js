import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Navegadores soportados (MOV-016): el código usa dvh, :focus-visible, min(), aspect-ratio,
 * env(safe-area-inset-*) e imágenes WebP, así que se declara el mínimo de forma explícita.
 * Safari 16.4 (iOS 16.4, marzo 2023) es el piso real en iPhone; Chrome 111 en Android.
 */
const NAVEGADORES = ['es2022', 'safari16.4', 'ios16.4', 'chrome111', 'edge111', 'firefox114'];

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    target: NAVEGADORES,
    cssTarget: ['safari16.4', 'ios16.4', 'chrome111', 'edge111', 'firefox114'],
    // xlsx-js-style (exportar reportes) supera 500 kB, pero se carga con import() solo cuando
    // se usa: no está en la ruta crítica de ninguna página.
    chunkSizeWarningLimit: 1400,
  },
});
