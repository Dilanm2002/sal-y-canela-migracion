import { expect } from '@playwright/test';

/** Funciones comunes de las pruebas en el navegador (cuentas creadas por backend/scripts/e2e-servidor.mjs). */
export const API = 'http://127.0.0.1:3101/api/v1';
/** Contraseña de las cuentas de prueba: la genera playwright.config.js en cada ejecución (no está en el código). */
export const PASSWORD = process.env.E2E_PASSWORD;
if (!PASSWORD) throw new Error('Falta E2E_PASSWORD: ejecuta las pruebas con «npx playwright test».');

/** Login por el formulario, como una persona. */
export async function entrar(page, usuario) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Correo o usuario' }).fill(usuario);
  await page.getByRole('textbox', { name: 'Contraseña', exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/**
 * Token por la API, cada vez desde una IP distinta: la API admite 5 logins por minuto y por IP
 * (protección contra fuerza bruta) y todas las pruebas salen del mismo equipo.
 */
export async function tokenDe(request, usuario) {
  const ip = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
  const r = await request.post(`${API}/auth/login`, { headers: { 'X-Forwarded-For': ip }, data: { usuario, password: PASSWORD } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()).token;
}

/** Abre la sesión con el token (el formulario de login ya se prueba con el cliente). */
export async function entrarComo(page, request, usuario) {
  const token = await tokenDe(request, usuario);
  await page.addInitScript((t) => sessionStorage.setItem('salycanela_token', t), token);
}
