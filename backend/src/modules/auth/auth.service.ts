import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { marcarCambioPassword, SQL_DEBE_CAMBIAR } from '../../common/auth/cambio-password';
import { AuthUser, Rol, scopesDe } from '../../common/auth/scopes';
import { ContextoSesion, SessionService } from '../../common/auth/session.service';
import { ACCIONES, BitacoraService } from '../../common/db/bitacora.service';
import { DbService, Sql } from '../../common/db/db.service';
import { RealtimeService } from '../realtime/realtime.service';
import { tipoError } from '../../common/errors/problem-types';
import { ChangePasswordDto, LoginDto, RegisterDto } from './dto/auth.dto';

/** Intentos fallidos seguidos por cuenta antes de suspender el acceso, y cuánto dura la suspensión. */
export const LOGIN_MAX_INTENTOS = 4;
export const LOGIN_BLOQUEO_MS = 4 * 60_000;
/** Fallos desde cualquier red (suma de todas las IP) antes de suspender la cuenta entera. */
export const LOGIN_MAX_INTENTOS_CUENTA = 20;

/** Mismo costo que gen_salt('bf') de producción: los hashes $2a$ existentes siguen sirviendo. */
const BCRYPT_ROUNDS = 10;
const MSG_DESACTIVADA = 'Tu cuenta está desactivada. Contacta al administrador.';

/**
 * Hash de una contraseña que nadie conoce: si el usuario no existe, el login compara contra él
 * igual, para que el tiempo de respuesta no revele qué cuentas existen.
 */
const HASH_FICTICIO = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

/**
 * Login por usuario o correo. Si el identificador coincide con el correo de una cuenta y con el
 * nombre de usuario de otra, gana el correo: así nadie bloquea el acceso de otra persona
 * registrándose con su correo como nombre de usuario.
 */
const SQL_CREDENCIALES = `
  SELECT usu_id, usu_password, usu_activo FROM usuarios
   WHERE usu_usuario = $1 OR lower(usu_email) = lower($1)
   ORDER BY (lower(usu_email) = lower($1)) DESC NULLS LAST, usu_id
   LIMIT 1`;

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
  /** Entró con una contraseña temporal del administrador: debe crear una nueva antes de seguir. */
  debeCambiarPassword: boolean;
}

interface FilaUsuario {
  usu_id: string;
  usu_usuario: string;
  usu_nombre: string;
  usu_apellido: string | null;
  usu_email: string | null;
  usu_telefono: string | null;
  usu_activo: boolean;
  debe_cambiar: boolean;
}

const SELECT_USUARIO = `SELECT usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_activo, ${SQL_DEBE_CAMBIAR} AS debe_cambiar FROM usuarios u`;
const SQL_ROL_USUARIO = `
  INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
  SELECT 'usrol' || substr(md5(random()::text), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = 'usuario'`;

/** Lo que se usa de GET {SUPABASE_URL}/auth/v1/user (el resto de la respuesta se ignora). */
interface UsuarioSupabase {
  email?: string;
  email_confirmed_at?: string | null;
  app_metadata?: { provider?: string; providers?: string[] };
  user_metadata?: { full_name?: string; name?: string };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DbService,
    private readonly sesiones: SessionService,
    private readonly bitacora: BitacoraService,
    private readonly config: ConfigService,
    private readonly rt: RealtimeService,
  ) {}

  /** `{ token, expiraEn, usuario }` (03 §4.4). El rol activo sale de la sesión emitida. */
  private async emitirToken(usuId: string, ctx: ContextoSesion, rolActivo?: Rol) {
    const { token, expiraEn, user } = await this.sesiones.emitir(usuId, { ...ctx, rolActivo });
    const fila = await this.fila(usuId);
    return { token, expiraEn: expiraEn.toISOString(), usuario: this.publico(fila!, user.roles, user.rolActivo) };
  }

  private publico(u: FilaUsuario, roles: Rol[], rolActivo: Rol): UsuarioPublico {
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
      debeCambiarPassword: !!u.debe_cambiar,
    };
  }

  private fila(id: string, sql: Sql = this.db) {
    return sql.one<FilaUsuario>(`${SELECT_USUARIO} WHERE usu_id = $1`, [id]);
  }

  /** Usuario interno para un cliente que se registra solo con su correo: «parte-local_xxxxxx», único. */
  private async usuarioDesdeCorreo(email: string): Promise<string> {
    const base = email.split('@')[0].normalize('NFD').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40) || 'cliente';
    for (let i = 0; i < 5; i++) {
      const candidato = `${base}_${randomUUID().slice(0, 6)}`;
      if (!(await this.db.one('SELECT 1 FROM usuarios WHERE usu_usuario = $1', [candidato]))) return candidato;
    }
    return `cliente_${randomUUID().slice(0, 12)}`;
  }

  async register(dto: RegisterDto, ctx: ContextoSesion) {
    if (dto.email && (await this.db.one('SELECT 1 FROM usuarios WHERE lower(usu_email) = lower($1) OR lower(usu_usuario) = lower($1)', [dto.email]))) {
      throw new ConflictException('El correo ya está registrado.');
    }
    // Sin usuario (registro del sitio): se genera uno interno; el cliente entra con su correo
    const usuario = dto.usuario ?? (await this.usuarioDesdeCorreo(dto.email));
    // El usuario no puede ser el correo de otra cuenta (el DTO ya rechaza '@'; esto cubre mayúsculas)
    if (dto.usuario && (await this.db.one('SELECT 1 FROM usuarios WHERE usu_usuario = $1 OR lower(usu_email) = lower($1)', [usuario]))) {
      throw new ConflictException('El nombre de usuario ya existe.');
    }
    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const usuId = await this.db.tx(async (tx) => {
      const r = await tx.one<{ usu_id: string }>(
        `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING usu_id`,
        [usuario, dto.nombre, dto.apellido ?? '', dto.email ?? null, dto.telefono ?? null, hash],
      );
      await tx.exec(SQL_ROL_USUARIO, [r!.usu_id]);
      return r!.usu_id;
    });
    return this.emitirToken(usuId, ctx);
  }

  /**
   * Fallos seguidos, en dos niveles (exista o no la cuenta, igual trato: no se enumeran):
   * - cuenta + conexión (IP): a los LOGIN_MAX_INTENTOS se suspende ESA conexión. Quien prueba
   *   contraseñas desde su red se bloquea a sí mismo, sin dejar fuera al dueño de la cuenta;
   * - cuenta, desde cualquier red: a los LOGIN_MAX_INTENTOS_CUENTA se suspende la cuenta entera
   *   (un ataque repartido entre muchas IPs tampoco puede seguir probando).
   * En memoria: la API corre en una sola instancia; un reinicio los limpia.
   */
  private readonly fallos = new Map<string, { n: number; hasta: number }>();

  private bloqueo(clave: string): void {
    const f = this.fallos.get(clave);
    if (!f?.hasta) return;
    const resta = f.hasta - Date.now();
    if (resta <= 0) { this.fallos.delete(clave); return; }
    const seg = Math.ceil(resta / 1000);
    throw new HttpException({
      type: tipoError('login-bloqueado'),
      title: 'Acceso suspendido',
      detail: `Superaste los ${LOGIN_MAX_INTENTOS} intentos. Por seguridad, espera ${Math.ceil(seg / 60)} min para volver a intentar.`,
      code: 'LOGIN_BLOQUEADO',
      reintentarEn: seg,
    }, HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Suma un fallo a `clave`; al llegar a `max` la suspende. Devuelve los fallos acumulados. */
  private sumarFallo(clave: string, max: number): number {
    const n = (this.fallos.get(clave)?.n ?? 0) + 1;
    this.fallos.set(clave, { n, hasta: n >= max ? Date.now() + LOGIN_BLOQUEO_MS : 0 });
    return n;
  }

  private registrarFallo(claveIp: string, claveCuenta: string): never {
    if (this.fallos.size > 10_000) this.fallos.clear(); // tope de memoria ante abuso
    this.sumarFallo(claveCuenta, LOGIN_MAX_INTENTOS_CUENTA);
    const n = this.sumarFallo(claveIp, LOGIN_MAX_INTENTOS);
    this.bloqueo(claveCuenta);
    this.bloqueo(claveIp);
    throw new UnauthorizedException({
      type: tipoError(401),
      title: 'No autorizado',
      detail: 'Usuario o contraseña incorrectos.',
      code: 'CREDENCIALES_INVALIDAS',
      intentosRestantes: LOGIN_MAX_INTENTOS - n,
    });
  }

  /** Mismo mensaje si el usuario no existe o la contraseña está mal: no se enumeran cuentas. */
  async login(dto: LoginDto, ctx: ContextoSesion) {
    const cred = await this.db.one<{ usu_id: string; usu_password: string; usu_activo: boolean }>(SQL_CREDENCIALES, [dto.usuario]);
    // La misma cuenta con su usuario o con su correo cuenta como una sola
    const claveCuenta = `${cred?.usu_id ?? dto.usuario.trim().toLowerCase()}|*`;
    const claveIp = `${claveCuenta.slice(0, -1)}${ctx.ip ?? ''}`;
    // Suspendida: ni siquiera se revisa la contraseña (así no se puede seguir probando)
    this.bloqueo(claveCuenta);
    this.bloqueo(claveIp);
    // Siempre se ejecuta bcrypt (hash ficticio si no hay cuenta): mismo tiempo exista o no
    const ok = await bcrypt.compare(dto.password, cred?.usu_password || HASH_FICTICIO);
    if (!cred || !cred.usu_password || !ok) {
      await this.bitacora.registrar(null, ACCIONES.LOGIN_FALLIDO, 'usuarios', null, { usuario: dto.usuario }, ctx.ip);
      this.registrarFallo(claveIp, claveCuenta);
    }
    this.fallos.delete(claveIp);
    this.fallos.delete(claveCuenta);
    if (!cred.usu_activo) throw new ForbiddenException(MSG_DESACTIVADA);
    await this.db.exec('UPDATE usuarios SET usu_ultimo_login = now() WHERE usu_id = $1', [cred.usu_id]);
    const r = await this.emitirToken(cred.usu_id, ctx);
    await this.bitacora.registrar(cred.usu_id, ACCIONES.LOGIN, 'usuarios', cred.usu_id, undefined, ctx.ip);
    return r;
  }

  /** Google vía Supabase Auth: el access_token se valida contra Supabase, nunca se confía en el cliente. */
  async loginGoogle(accessToken: string, ctx: ContextoSesion) {
    const url = this.config.get<string>('SUPABASE_URL')?.replace(/\/$/, '');
    const key = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) throw new BadRequestException('El inicio de sesión con Google no está configurado.');
    const g: UsuarioSupabase | null = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => (r.ok ? (r.json() as Promise<UsuarioSupabase>) : null))
      .catch(() => null);
    const proveedores: string[] = g?.app_metadata?.providers ?? (g?.app_metadata?.provider ? [g.app_metadata.provider] : []);
    const email: string | undefined = g?.email?.trim().toLowerCase();
    if (!g || !email || !g.email_confirmed_at || !proveedores.includes('google')) {
      throw new UnauthorizedException('No se pudo validar tu cuenta de Google. Intenta de nuevo.');
    }

    const existente = await this.db.one<{ usu_id: string; usu_activo: boolean; usu_google: boolean }>(
      'SELECT usu_id, usu_activo, usu_google FROM usuarios WHERE lower(usu_email) = $1',
      [email],
    );
    let usuId: string;
    if (existente) {
      if (!existente.usu_activo) throw new ForbiddenException(MSG_DESACTIVADA);
      usuId = existente.usu_id;
      // Las cuentas del personal las crea el administrador con su correo: entran solo con usuario y
      // contraseña (si no, un clic en «Google» les borraría la contraseña y cerraría la caja abierta)
      const personal = await this.db.one<{ x: number }>(
        `SELECT 1 AS x FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = $1 AND r.rol_nombre <> 'usuario' LIMIT 1`,
        [usuId],
      );
      if (personal && !existente.usu_google) {
        throw new ForbiddenException('Las cuentas del personal entran con su usuario y contraseña, no con Google.');
      }
      if (!existente.usu_google) {
        // Cuenta creada con contraseña y un correo que nunca se verificó: quien la registró pudo no
        // ser el dueño del correo. Google sí lo verificó, así que el dueño real toma la cuenta: se
        // invalida la contraseña anterior y se cierran todas las sesiones abiertas con ella.
        const hash = await bcrypt.hash(randomUUID() + randomUUID(), BCRYPT_ROUNDS);
        await this.db.tx(async (tx) => {
          await tx.exec('UPDATE usuarios SET usu_password = $1, usu_google = true WHERE usu_id = $2', [hash, usuId]);
          await this.sesiones.revocarTodas(usuId, undefined, tx);
        });
        this.rt.sesionRevocada(usuId);
        this.rt.cerrarSesionesDe(usuId);
      }
    } else {
      const nombre = g.user_metadata?.full_name || g.user_metadata?.name || email.split('@')[0];
      const hash = await bcrypt.hash(randomUUID() + randomUUID(), BCRYPT_ROUNDS); // nadie la conoce: entra solo con Google
      usuId = await this.db.tx(async (tx) => {
        const r = await tx.one<{ usu_id: string }>(
          'INSERT INTO usuarios (usu_usuario, usu_nombre, usu_email, usu_password, usu_google) VALUES ($1, $2, $3, $4, true) RETURNING usu_id',
          [`${email.split('@')[0]}_${randomUUID().slice(0, 6)}`, nombre, email, hash],
        );
        await tx.exec(SQL_ROL_USUARIO, [r!.usu_id]);
        return r!.usu_id;
      });
    }
    await this.db.exec('UPDATE usuarios SET usu_ultimo_login = now() WHERE usu_id = $1', [usuId]);
    return this.emitirToken(usuId, ctx);
  }

  async logout(user: AuthUser, ip?: string) {
    await this.sesiones.revocar(user.jti);
    this.rt.cerrarSesion(user.jti); // el WebSocket abierto con este token deja de recibir eventos
    await this.bitacora.registrar(user.sub, ACCIONES.LOGOUT, 'usuarios', user.sub, undefined, ip);
  }

  async me(user: AuthUser): Promise<UsuarioPublico> {
    const u = await this.fila(user.sub);
    if (!u || !u.usu_activo) throw new UnauthorizedException('Tu sesión ya no es válida.');
    return this.publico(u, user.roles, user.rolActivo);
  }

  /** "Cambiar a Mesero": revoca la sesión actual y emite otra con ese rol activo (D2). */
  async switchRole(user: AuthUser, rol: Rol, ctx: ContextoSesion) {
    if (!user.roles.includes(rol)) throw new BadRequestException('No tienes ese rol asignado.');
    await this.sesiones.revocar(user.jti);
    this.rt.cerrarSesion(user.jti); // el frontend reabre el WebSocket con el token nuevo
    const r = await this.emitirToken(user.sub, ctx, rol);
    await this.bitacora.registrar(user.sub, ACCIONES.SWITCH_ROLE, 'usuarios', user.sub, { de: user.rolActivo, a: rol }, ctx.ip);
    return r;
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto, ip?: string) {
    const r = await this.db.one<{ usu_password: string }>('SELECT usu_password FROM usuarios WHERE usu_id = $1', [user.sub]);
    if (!r || !(await bcrypt.compare(dto.actual, r.usu_password))) {
      throw new BadRequestException('La contraseña actual no es correcta.');
    }
    await this.db.exec('UPDATE usuarios SET usu_password = $1 WHERE usu_id = $2', [await bcrypt.hash(dto.nueva, BCRYPT_ROUNDS), user.sub]);
    await marcarCambioPassword(this.db, user.sub, false); // ya no es la temporal
    await this.sesiones.revocarTodas(user.sub, user.jti); // cierra las otras sesiones, deja la actual
    this.rt.cerrarSesionesDe(user.sub, user.jti); // y sus WebSockets
    await this.bitacora.registrar(user.sub, ACCIONES.CAMBIO_PASSWORD, 'usuarios', user.sub, undefined, ip);
  }
}
