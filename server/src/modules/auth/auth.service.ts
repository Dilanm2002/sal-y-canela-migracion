import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import type { FastifyInstance } from 'fastify';
import { exec, one, tx } from '../../db/pool.js';
import { crearSesion, duracionSesionMs, hashToken, revocarSesion, revocarSesionesDeUsuario, rolesDe } from './session.service.js';
import { esRolValido, Rol, rolPrincipal, scopesDe, type AuthUser } from './scopes.js';

const BCRYPT_ROUNDS = 10; // mismo costo que gen_salt('bf') en producción — los hashes existentes son compatibles

export interface UsuarioPublico {
  id: string;
  usuario: string;
  nombre: string;
  apellido: string;
  email: string | null;
  telefono: string | null;
  activo: boolean;
  roles: Rol[];
  rolActivo: Rol;
  scope: string[];
}

interface FilaUsuario {
  usu_id: string;
  usu_usuario: string;
  usu_nombre: string;
  usu_apellido: string | null;
  usu_email: string | null;
  usu_telefono: string | null;
  usu_activo: boolean;
}

const SELECT_USUARIO = `SELECT usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_activo FROM usuarios`;

async function toPublic(u: FilaUsuario): Promise<UsuarioPublico> {
  const roles = await rolesDe(u.usu_id);
  const rolActivo = rolPrincipal(roles);
  return {
    id: u.usu_id,
    usuario: u.usu_usuario,
    nombre: u.usu_nombre,
    apellido: u.usu_apellido ?? '',
    email: u.usu_email,
    telefono: u.usu_telefono,
    activo: u.usu_activo,
    roles,
    rolActivo,
    scope: scopesDe(rolActivo),
  };
}

interface Ctx {
  ip?: string;
  userAgent?: string;
}

export class AuthService {
  constructor(private readonly app: FastifyInstance) {}

  private async emitirToken(u: FilaUsuario, ctx: Ctx) {
    const pub = await toPublic(u);
    const jti = randomUUID();
    const payload: AuthUser = {
      sub: u.usu_id,
      nombre: pub.nombre,
      email: pub.email,
      roles: pub.roles,
      rolActivo: pub.rolActivo,
      scope: pub.scope,
      jti,
    };
    const token = this.app.jwt.sign(payload, { expiresIn: '12h' });
    const expiraEn = new Date(Date.now() + duracionSesionMs());
    await crearSesion(jti, u.usu_id, token, expiraEn, ctx.ip, ctx.userAgent);
    return { token, expiraEn: expiraEn.toISOString(), usuario: pub };
  }

  async register(dto: { usuario: string; email?: string; nombre: string; apellido?: string; telefono?: string; password: string }, ctx: Ctx) {
    if (dto.password.length < 4) throw this.app.httpErrors.badRequest('La contraseña debe tener al menos 4 caracteres.');
    if (await one('SELECT 1 FROM usuarios WHERE usu_usuario = $1', [dto.usuario])) {
      throw this.app.httpErrors.conflict('El nombre de usuario ya existe.');
    }
    if (dto.email && (await one('SELECT 1 FROM usuarios WHERE lower(usu_email) = lower($1)', [dto.email]))) {
      throw this.app.httpErrors.conflict('El correo ya está registrado.');
    }
    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const usuId = await tx(async (c) => {
      const { rows } = await c.query<{ usu_id: string }>(
        `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING usu_id`,
        [dto.usuario, dto.nombre, dto.apellido ?? '', dto.email ?? null, dto.telefono ?? null, hash],
      );
      const id = rows[0].usu_id;
      await c.query(
        `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
         SELECT 'usrol' || substr(md5(random()::text), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = 'usuario'`,
        [id],
      );
      return id;
    });
    return this.emitirToken((await this.fila(usuId))!, ctx);
  }

  /** Mismo mensaje de error si el usuario no existe o la contraseña está mal — no se enumeran cuentas (SEG, patrón DescubreEC). */
  async login(dto: { usuario: string; password: string }, ctx: Ctx) {
    const cred = await one<{ usu_id: string; usu_password: string; usu_activo: boolean }>(
      `SELECT usu_id, usu_password, usu_activo FROM usuarios WHERE usu_usuario = $1 OR lower(usu_email) = lower($1)`,
      [dto.usuario],
    );
    if (!cred || !(await bcrypt.compare(dto.password, cred.usu_password))) {
      throw this.app.httpErrors.unauthorized('Usuario o contraseña incorrectos.');
    }
    if (!cred.usu_activo) throw this.app.httpErrors.forbidden('Tu cuenta está desactivada. Contacta al administrador.');
    return this.emitirToken((await this.fila(cred.usu_id))!, ctx);
  }

  /**
   * Login con Google: valida el access_token CONTRA Supabase (nunca se confía
   * en lo que diga el cliente) y crea/usa la cuenta de cliente — mismo patrón
   * que auth.service.ts de DescubreEC, que a su vez está modelado sobre el
   * flujo que Sal y Canela ya usa hoy vía Supabase Auth.
   */
  async loginGoogle(accessToken: string, ctx: Ctx) {
    const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw this.app.httpErrors.badRequest('El inicio de sesión con Google no está configurado.');
    const g: any = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    const proveedores: string[] = g?.app_metadata?.providers ?? [g?.app_metadata?.provider];
    const email: string | undefined = g?.email?.trim().toLowerCase();
    if (!g || !email || !g.email_confirmed_at || !proveedores.includes('google')) {
      throw this.app.httpErrors.unauthorized('No se pudo validar tu cuenta de Google. Intenta de nuevo.');
    }

    const existente = await one<{ usu_id: string; usu_activo: boolean }>(
      'SELECT usu_id, usu_activo FROM usuarios WHERE lower(usu_email) = $1',
      [email],
    );
    let usuId: string;
    if (existente) {
      if (!existente.usu_activo) throw this.app.httpErrors.forbidden('Tu cuenta está desactivada. Contacta al administrador.');
      usuId = existente.usu_id;
    } else {
      const nombre = g.user_metadata?.full_name || g.user_metadata?.name || email.split('@')[0];
      const hash = await bcrypt.hash(randomUUID() + randomUUID(), BCRYPT_ROUNDS); // nadie la conoce: entra solo con Google
      usuId = await tx(async (c) => {
        const { rows } = await c.query<{ usu_id: string }>(
          `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_email, usu_password)
           VALUES ($1, $2, $3, $4) RETURNING usu_id`,
          [email.split('@')[0] + '_' + randomUUID().slice(0, 6), nombre, email, hash],
        );
        const id = rows[0].usu_id;
        await c.query(
          `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
           SELECT 'usrol' || substr(md5(random()::text), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = 'usuario'`,
          [id],
        );
        return id;
      });
    }
    return this.emitirToken((await this.fila(usuId))!, ctx);
  }

  async logout(user: AuthUser) {
    if (user.jti) await revocarSesion(user.jti);
  }

  async me(usuId: string): Promise<UsuarioPublico> {
    const u = await this.fila(usuId);
    if (!u || !u.usu_activo) throw this.app.httpErrors.unauthorized('Tu sesión ya no es válida.');
    return toPublic(u);
  }

  /** Cambiar el rol activo de la sesión (botón "Cambiar a Mesero" actual) — emite un JWT nuevo. */
  async switchRole(user: AuthUser, rol: string, ctx: Ctx) {
    if (!esRolValido(rol) || !user.roles.includes(rol as Rol)) {
      throw this.app.httpErrors.badRequest('No tienes ese rol asignado.');
    }
    if (user.jti) await revocarSesion(user.jti); // la sesión vieja ya no sirve
    const u = (await this.fila(user.sub))!;
    const pub = await toPublic(u);
    const jti = randomUUID();
    const payload: AuthUser = { sub: u.usu_id, nombre: pub.nombre, email: pub.email, roles: pub.roles, rolActivo: rol as Rol, scope: scopesDe(rol as Rol), jti };
    const token = this.app.jwt.sign(payload, { expiresIn: '12h' });
    const expiraEn = new Date(Date.now() + duracionSesionMs());
    await crearSesion(jti, u.usu_id, token, expiraEn, ctx.ip, ctx.userAgent);
    return { token, expiraEn: expiraEn.toISOString(), usuario: { ...pub, rolActivo: rol as Rol, scope: scopesDe(rol as Rol) } };
  }

  async changePassword(user: AuthUser, actual: string, nueva: string) {
    const r = await one<{ usu_password: string }>('SELECT usu_password FROM usuarios WHERE usu_id = $1', [user.sub]);
    if (!r || !(await bcrypt.compare(actual, r.usu_password))) throw this.app.httpErrors.badRequest('La contraseña actual no es correcta.');
    if (nueva.length < 4) throw this.app.httpErrors.badRequest('La contraseña debe tener al menos 4 caracteres.');
    await exec('UPDATE usuarios SET usu_password = $1 WHERE usu_id = $2', [await bcrypt.hash(nueva, BCRYPT_ROUNDS), user.sub]);
    await revocarSesionesDeUsuario(user.sub, user.jti); // cierra las otras sesiones, deja la actual
  }

  private async fila(id: string): Promise<FilaUsuario | null> {
    return one<FilaUsuario>(`${SELECT_USUARIO} WHERE usu_id = $1`, [id]);
  }
}
