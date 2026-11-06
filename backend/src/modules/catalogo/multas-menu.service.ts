import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { DbService, Sql } from '../../common/db/db.service';
import { esErrorPg } from '../../common/filters/problem-details.filter';
import { hoyEc } from '../../common/utils/fechas';
import { RealtimeService } from '../realtime/realtime.service';
import { diasVencidos, MULTA_MENU_DIA, textoDia } from './multas-menu.reglas';

/** Cada cuánto se revisa (y al arrancar: Render apaga la API cuando no hay tráfico). */
const REVISAR_CADA_MS = 60 * 60_000;

/**
 * Multa por menú del día sin registrar (multas-menu.reglas.ts). Revisa cada día hábil una sola vez,
 * cuando vence su plazo: si no hay menú, descuenta MULTA_MENU_DIA a cada empleado activo que marcó
 * entrada ese día (RRHH › Descuentos → nómina, reportes y Excel) y le deja un aviso. El día queda en
 * `multas_menu_dia`, así una multa que el administrador quite no vuelve a aparecer. Sin esa tabla
 * (migración 003 pendiente) no multa a nadie.
 */
@Injectable()
export class MultasMenuService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('MultasMenu');
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly db: DbService, private readonly rt: RealtimeService) {}

  onApplicationBootstrap() {
    if (process.env.MULTAS_MENU_AUTO === 'false') return; // pruebas: se llama a revisar() a mano
    this.timers.push(setTimeout(() => void this.revisar(), 15_000).unref());
    this.timers.push(setInterval(() => void this.revisar(), REVISAR_CADA_MS).unref());
  }

  onApplicationShutdown() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  private ultima = 0;
  private enCurso: Promise<number> | null = null;

  /**
   * Antes de mostrar nómina, descuentos o «Mi trabajo»: así las multas aparecen aunque Render haya
   * apagado la API y el reloj horario no haya corrido. Como mucho una vez por minuto.
   */
  async alDia(): Promise<void> {
    if (process.env.MULTAS_MENU_AUTO === 'false' || Date.now() - this.ultima < 60_000) return;
    await this.revisar();
  }

  /** Revisa los días vencidos que falten. Devuelve cuántas multas aplicó. Nunca lanza. */
  revisar(hoy = hoyEc(), desde?: string, graciaDesde?: string): Promise<number> {
    // Dos pedidos a la vez comparten la misma revisión
    this.enCurso ??= this.revisarAhora(hoy, desde, graciaDesde).finally(() => { this.enCurso = null; this.ultima = Date.now(); });
    return this.enCurso;
  }

  private async revisarAhora(hoy: string, desde?: string, graciaDesde?: string): Promise<number> {
    let total = 0;
    try {
      const dias = diasVencidos(hoy, desde, graciaDesde);
      if (!dias.length) return 0;
      const hechos = new Set(
        (await this.db.query<{ f: string }>(`SELECT to_char(mmd_fecha, 'YYYY-MM-DD') AS f FROM multas_menu_dia WHERE mmd_fecha >= $1`, [dias[0]])).map((x) => x.f),
      );
      for (const fecha of dias) if (!hechos.has(fecha)) total += await this.revisarDia(fecha);
    } catch (e) {
      if (esErrorPg(e) && e.code === '42P01') this.logger.warn('Falta la tabla multas_menu_dia (migración 003): no se aplican multas por menú.');
      else this.logger.error(`No se pudieron revisar las multas por menú: ${(e as Error).message}`);
    }
    return total;
  }

  private async revisarDia(fecha: string): Promise<number> {
    const multados = await this.db.tx(async (tx) => {
      // Una sola vez por día, aunque dos revisiones coincidan: quien inserta la fila, revisa
      const nuevo = await tx.one<{ mmd_fecha: string }>(
        `INSERT INTO multas_menu_dia (mmd_fecha, mmd_con_menu)
         VALUES ($1, EXISTS (SELECT 1 FROM menu_dia WHERE mendia_fecha = $1))
         ON CONFLICT (mmd_fecha) DO NOTHING RETURNING mmd_fecha`,
        [fecha],
      );
      if (!nuevo) return [];
      if (await tx.one('SELECT 1 AS x FROM menu_dia WHERE mendia_fecha = $1', [fecha])) return [];
      const motivo = `Menú del día sin registrar el ${textoDia(fecha)}`;
      const filas = await tx.query<{ usu_id: string }>(
        `INSERT INTO descuentos_empleado (usu_id, desc_monto, desc_motivo, desc_fecha)
         SELECT DISTINCT a.usu_id, $2::numeric, $3::text, $1::date
           FROM asistencias a
           JOIN empleados e ON e.usu_id = a.usu_id AND e.emp_activo
           JOIN usuarios u ON u.usu_id = a.usu_id AND u.usu_activo
          WHERE a.asis_fecha = $1 AND a.asis_entrada IS NOT NULL
         RETURNING usu_id`,
        [fecha, MULTA_MENU_DIA, motivo],
      );
      await tx.exec('UPDATE multas_menu_dia SET mmd_multados = $2 WHERE mmd_fecha = $1', [fecha, filas.length]);
      return filas.map((f) => f.usu_id);
    });
    if (multados.length) {
      this.logger.log(`Menú del ${fecha} sin registrar: ${multados.length} multa(s) de $${MULTA_MENU_DIA.toFixed(2)}.`);
      await this.avisar(this.db, multados, fecha);
    }
    return multados.length;
  }

  /** Aviso a cada multado (pop-up al entrar); si no se puede guardar, la multa queda igual. */
  private async avisar(sql: Sql, usuIds: string[], fecha: string) {
    const titulo = `Has sido multado con $${MULTA_MENU_DIA.toFixed(2)}`;
    const mensaje = `Motivo: no se registró el menú del día del ${textoDia(fecha)} (había plazo hasta el día hábil siguiente). Se descontará de tu pago.`;
    for (const usuId of usuIds) {
      try {
        await sql.exec(`INSERT INTO notificaciones (usu_id, notif_titulo, notif_mensaje, notif_tipo) VALUES ($1, $2, $3, 'alerta')`, [usuId, titulo, mensaje]);
        this.rt.aUsuario(usuId, 'notifications:new', { tipo: 'multa' });
      } catch (e) {
        this.logger.warn(`Multa por menú sin aviso guardado para ${usuId}: ${(e as Error).message}`);
      }
    }
  }
}
