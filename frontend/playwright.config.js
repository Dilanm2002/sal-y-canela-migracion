import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

// Contraseña de las cuentas de prueba: aleatoria en cada ejecución (nunca escrita en el código).
// La heredan el servidor de pruebas (webServer) y las pruebas; se puede fijar con E2E_PASSWORD.
process.env.E2E_PASSWORD ||= `Qa-${randomBytes(12).toString('base64url')}-7x`;

/**
 * Pruebas en el navegador (`npm run test:e2e`): la web compilada contra la API real sobre un
 * PostgreSQL en memoria (backend/scripts/e2e-servidor.mjs). No toca Neon ni producción.
 * Requisitos: `npm ci` y `npm run build` en backend/.
 */
const API = 'http://127.0.0.1:3101';
const WEB = 'http://localhost:4174';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // el flujo es una sola historia: pedir → cocina → cobrar → cerrar caja
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB,
    locale: 'es-EC',
    timezoneId: 'America/Guayaquil',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node ../backend/scripts/e2e-servidor.mjs',
      url: `${API}/health`,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Compilación aparte (dist-e2e) que apunta a la API de prueba y no aplica el horario de atención
      command: 'npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4174 --strictPort',
      url: WEB,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: { VITE_API_URL: `${API}/api/v1`, VITE_PEDIDOS_SIN_HORARIO: 'true' },
    },
  ],
});
