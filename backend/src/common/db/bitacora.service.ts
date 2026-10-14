import { Injectable, Logger } from '@nestjs/common';
import { DbService, Sql } from './db.service';

/**
 * Acciones que se registran a mano (D11). Los triggers `t_audit_*` del esquema ya escriben
 * `audit_log` en INSERT/UPDATE/DELETE de pedidos, facturas, pagos, gastos, usuarios, productos,
 * empleados y reservas: NO registres eso otra vez, solo los eventos que ningún trigger ve.
 */
export const ACCIONES = {
  LOGIN: 'LOGIN',
  LOGIN_FALLIDO: 'LOGIN_FALLIDO',
  LOGOUT: 'LOGOUT',
  SWITCH_ROLE: 'SWITCH_ROLE',
  CAMBIO_PASSWORD: 'CAMBIO_PASSWORD',
  CIERRE_CAJA: 'CIERRE_CAJA',
  EMAIL_NOTA: 'EMAIL_NOTA',
} as const;
export type Accion = (typeof ACCIONES)[keyof typeof ACCIONES];

/** Claves que nunca se guardan en el detalle. */
const SENSIBLES = /^(password|actual|nueva|token|access_token|usu_password|html)$/i;

/** Auditoría en la tabla `audit_log`. Nunca interrumpe la operación principal. */
@Injectable()
export class BitacoraService {
  private readonly logger = new Logger('Bitacora');

  constructor(private readonly db: DbService) {}

  async registrar(
    usuId: string | null | undefined,
    accion: Accion | string,
    entidad: string,
    entidadId: string | number | null,
    detalle?: Record<string, unknown>,
    ip?: string | null,
    sql: Sql = this.db,
  ): Promise<void> {
    try {
      await sql.query(
        'INSERT INTO audit_log (usu_id, accion, entidad, entidad_id, detalle, ip) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          usuId ?? null,
          accion.slice(0, 60),
          entidad.slice(0, 60),
          entidadId == null ? null : String(entidadId),
          detalle ? JSON.stringify(limpiar(detalle)) : null,
          ip ? ip.slice(0, 45) : null,
        ],
      );
    } catch (e) {
      this.logger.warn(`No se pudo registrar ${accion} ${entidad}: ${(e as Error).message}`);
    }
  }
}

function limpiar(detalle: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(detalle).map(([k, v]) => [k, SENSIBLES.test(k) ? '(omitido)' : v]));
}
