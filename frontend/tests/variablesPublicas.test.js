import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secretosEnVariablesPublicas } from '../vite-variables-publicas.js';

const jwt = (payload) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;

test('las variables públicas normales pasan', () => {
  assert.deepEqual(secretosEnVariablesPublicas({
    VITE_API_URL: 'https://api.ejemplo.com/api/v1',
    VITE_SUPABASE_URL: 'https://x.supabase.co',
    VITE_SUPABASE_ANON_KEY: jwt({ role: 'anon' }), // pública por diseño
    DATABASE_URL: 'postgresql://u:p@host/db', // no es VITE_: no llega al navegador
  }), []);
});

test('un secreto en una VITE_* detiene el build', () => {
  const p = secretosEnVariablesPublicas({
    VITE_SUPABASE_KEY: jwt({ role: 'service_role' }),
    VITE_JWT_SECRET: 'abc',
    VITE_DB: 'postgresql://app:clave@host/db',
    VITE_PAGOS: 'sk_live_123',
  });
  assert.equal(p.length, 4);
  assert.match(p.join('\n'), /service_role/);
});
