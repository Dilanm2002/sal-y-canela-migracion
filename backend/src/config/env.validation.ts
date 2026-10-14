/**
 * Validación de variables de entorno al arrancar (fail-fast, igual que DescubreEC).
 * Si algo crítico falta o tiene un valor inseguro, la API no inicia.
 *
 * Variables (ver .env.example):
 *   NODE_ENV, PORT, DATABASE_URL, DB_SSL, DB_POOL_MAX, DB_MIGRATIONS_RUN, DB_SYNC,
 *   PUBLIC_URL, FRONTEND_URL, JWT_SECRET, JWT_EXPIRES_IN, SEED_ON_START, ENABLE_DOCS,
 *   LOG_REQUESTS, LOG_API_DB, TRUST_PROXY, RESEND_API_KEY, VAPID_PUBLIC_KEY,
 *   VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *   TEST_DATABASE_URL, E2E_LOGS.
 */
const EJEMPLOS_INSEGUROS = ['cambia-este-secreto', 'cambiar-por-un-valor', 'dev-secret-cambiar', 'changeme', 'secret', 'your-secret'];

export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  const errores: string[] = [];
  const get = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
  const prod = get('NODE_ENV') === 'production';

  const jwt = get('JWT_SECRET');
  if (!jwt) errores.push('JWT_SECRET es obligatorio.');
  else if (jwt.length < 32) errores.push('JWT_SECRET debe tener al menos 32 caracteres.');
  else if (EJEMPLOS_INSEGUROS.some((e) => jwt.toLowerCase().includes(e))) errores.push('JWT_SECRET tiene un valor de ejemplo; genera uno aleatorio.');

  const db = get('DATABASE_URL');
  if (!db) errores.push('DATABASE_URL es obligatorio.');
  else if (prod && /@(localhost|127\.0\.0\.1)[:/]/.test(db)) errores.push('DATABASE_URL apunta a localhost en producción.');

  const pool = get('DB_POOL_MAX');
  if (pool && !/^[1-9]\d{0,2}$/.test(pool)) errores.push('DB_POOL_MAX debe ser un entero entre 1 y 999.');

  const sbUrl = get('SUPABASE_URL');
  const sbKey = get('SUPABASE_SERVICE_ROLE_KEY');
  if (!!sbUrl !== !!sbKey) errores.push('SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY deben definirse juntas.');
  // La clave de servidor debe ser la secreta (service_role), nunca la pública (anon / sb_publishable_…)
  if (sbKey && (sbKey.startsWith('sb_publishable_') || /"role"\s*:\s*"anon"/.test(decodeJwtPayload(sbKey)))) {
    errores.push('SUPABASE_SERVICE_ROLE_KEY contiene la clave pública (anon); usa la clave secreta.');
  }

  // Web Push: las dos claves VAPID van juntas
  if (!!get('VAPID_PUBLIC_KEY') !== !!get('VAPID_PRIVATE_KEY')) {
    errores.push('VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY deben definirse juntas.');
  }

  if (prod && get('DB_SYNC') === 'true') errores.push('DB_SYNC=true no está permitido en producción: usa migraciones.');
  if (prod && get('SEED_ON_START') !== 'false') {
    errores.push('SEED_ON_START debe ser false en producción (el seed crea usuarios con contraseñas conocidas).');
  }

  if (errores.length) {
    throw new Error(`Configuración inválida:\n - ${errores.join('\n - ')}`);
  }
  return env;
}

function decodeJwtPayload(token: string): string {
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  try {
    return Buffer.from(parts[1], 'base64url').toString('utf8');
  } catch {
    return '';
  }
}
