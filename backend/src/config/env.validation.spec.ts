import { randomBytes } from 'crypto';
import { validateEnv } from './env.validation';

const base = () => ({ JWT_SECRET: randomBytes(24).toString('hex'), DATABASE_URL: 'postgresql://u:p@db.example.com:5432/x' });

describe('validateEnv', () => {
  it('acepta una configuración mínima válida', () => {
    expect(() => validateEnv(base())).not.toThrow();
  });

  it('exige JWT_SECRET de al menos 32 caracteres', () => {
    expect(() => validateEnv({ ...base(), JWT_SECRET: 'corto' })).toThrow(/32 caracteres/);
    expect(() => validateEnv({ ...base(), JWT_SECRET: undefined })).toThrow(/JWT_SECRET es obligatorio/);
  });

  it('rechaza secretos de ejemplo', () => {
    expect(() => validateEnv({ ...base(), JWT_SECRET: 'dev-secret-cambiar-en-produccion-min-32-caracteres!!' })).toThrow(/valor de ejemplo/);
  });

  it('exige DATABASE_URL y prohíbe localhost en producción', () => {
    expect(() => validateEnv({ ...base(), DATABASE_URL: '' })).toThrow(/DATABASE_URL es obligatorio/);
    expect(() =>
      validateEnv({ ...base(), NODE_ENV: 'production', SEED_ON_START: 'false', DATABASE_URL: 'postgres://a:b@localhost:5555/x' }),
    ).toThrow(/localhost/);
  });

  it('en producción exige SEED_ON_START=false', () => {
    expect(() => validateEnv({ ...base(), NODE_ENV: 'production' })).toThrow(/SEED_ON_START/);
    expect(() => validateEnv({ ...base(), NODE_ENV: 'production', SEED_ON_START: 'false' })).not.toThrow();
  });

  it('las claves VAPID y las de Supabase van en pareja', () => {
    expect(() => validateEnv({ ...base(), VAPID_PUBLIC_KEY: 'x' })).toThrow(/VAPID/);
    expect(() => validateEnv({ ...base(), SUPABASE_URL: 'https://x.supabase.co' })).toThrow(/SUPABASE/);
    expect(() => validateEnv({ ...base(), SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_x' })).toThrow(/anon/);
  });

  it('valida DB_POOL_MAX', () => {
    expect(() => validateEnv({ ...base(), DB_POOL_MAX: 'diez' })).toThrow(/DB_POOL_MAX/);
  });
});
