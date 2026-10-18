import { Injectable } from '@nestjs/common';
import { PRIORIDAD } from '../../common/auth/scopes';
import { DbService } from '../../common/db/db.service';
import { DatosPeriodo, ModificacionPedido, PedidoAnulado, PedidoCobrado, PedidoCuadre, r2, resumenCuadre } from './reportes.calculos';

/**
 * Reportes (03 §10 + 05 §8). Todo es lectura. Las vistas `v_*` existen en la base y no se tocan.
 * Los montos `numeric` salen como string ("12.50"), igual que en el backend Fastify; los pagos
 * dentro de json_agg se castean a texto para mantener ese mismo contrato.
 */

/** Pagos de las facturas de un pedido `p` (json array, en orden de registro). */
const PAGOS_DE_PEDIDO = `COALESCE((
    SELECT json_agg(json_build_object(
             'metodo_id', pg.metodo_id,
             'metodo_nombre', mp.metodo_nombre,
             'pago_monto', pg.pago_monto::text,
             'pago_cambio', pg.pago_cambio::text) ORDER BY pg.pago_fecha, pg.pago_id)
    FROM facturas fx
    JOIN pagos pg ON pg.fact_id = fx.fact_id
    LEFT JOIN metodos_pago mp ON mp.metodo_id = pg.metodo_id
    WHERE fx.ped_id = p.ped_id), '[]'::json)`;

/**
 * Rol principal (prioridad de scopes.ts) del usuario cuyo id está en `col`, desde `usuario_rol`
 * (la columna legada `usuarios.usu_rol` está desactualizada en producción). La lista sale de una
 * constante del código, no del usuario.
 */
const rolPrincipalDe = (col: string) => `(SELECT r.rol_nombre FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
    WHERE ur.usu_id = ${col}
    ORDER BY array_position(ARRAY[${PRIORIDAD.map((x) => `'${x}'`).join(',')}]::text[], r.rol_nombre) NULLS LAST LIMIT 1)`;

/** Nombre visible de un usuario `alias` (nombre + apellido). */
const nombreDe = (alias: string) => `NULLIF(trim(${alias}.usu_nombre || ' ' || COALESCE(${alias}.usu_apellido, '')), '')`;

const SQL_COBRADOS = `
  SELECT p.ped_id, p.ped_total, p.ped_fecha, p.ped_cobrado_en, p.ped_nombre_invitado, p.usu_id,
         ${nombreDe('u')} AS nombre_usuario, p.ped_creado_rol, p.ped_para_llevar, m.mes_numero,
         COALESCE((
           SELECT json_agg(json_build_object(
                    'cantidad', d.detped_cantidad,
                    'subtotal', d.detped_subtotal::text,
                    'plat_nombre', pl.plat_nombre,
                    'cat_nombre', c.cat_nombre) ORDER BY d.detped_id)
           FROM detalle_pedidos d
           JOIN platos pl ON pl.plat_id = d.plat_id
           LEFT JOIN categorias c ON c.cat_id = pl.cat_id
           WHERE d.ped_id = p.ped_id), '[]'::json) AS items,
         (SELECT f.fact_numero FROM facturas f WHERE f.ped_id = p.ped_id ORDER BY f.fact_fecha DESC LIMIT 1) AS fact_numero,
         ${PAGOS_DE_PEDIDO} AS pagos,
         p.ped_cobrado_por, ${nombreDe('uc')} AS cobrado_por_nombre,
         (SELECT CASE WHEN bool_or(r.rol_nombre = 'cajero') THEN 'cajero' WHEN bool_or(r.rol_nombre = 'administrador') THEN 'administrador' END
            FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = p.ped_cobrado_por) AS cobrado_por_rol
  FROM pedidos p
  LEFT JOIN mesas m ON m.mes_id = p.mes_id
  LEFT JOIN usuarios u ON u.usu_id = p.usu_id
  LEFT JOIN usuarios uc ON uc.usu_id = p.ped_cobrado_por
  WHERE p.ped_estado = 'cobrado' AND p.ped_fecha BETWEEN $1 AND $2
  ORDER BY p.ped_cobrado_en DESC NULLS LAST, p.ped_id DESC`;

const SQL_ANULADOS = `
  SELECT p.ped_id, p.ped_total, p.ped_fecha, p.ped_anulado_en, p.ped_motivo_anulacion, p.ped_nombre_invitado,
         p.usu_id, ${nombreDe('u')} AS nombre_usuario, p.ped_para_llevar, p.ped_anulado_por,
         ${nombreDe('ua')} AS anulado_por_nombre, m.mes_numero
  FROM pedidos p
  LEFT JOIN mesas m ON m.mes_id = p.mes_id
  LEFT JOIN usuarios u ON u.usu_id = p.usu_id
  LEFT JOIN usuarios ua ON ua.usu_id = p.ped_anulado_por
  WHERE p.ped_estado = 'anulado' AND p.ped_fecha BETWEEN $1 AND $2
  ORDER BY p.ped_anulado_en DESC NULLS LAST, p.ped_id DESC`;

/**
 * Ediciones de pedidos en el período (por la fecha de la edición, hora de Ecuador): filas de
 * historial_pedido con el mismo estado antes y después (registrarModificacion en pedidos.service).
 */
const SQL_MODIFICACIONES = `
  SELECT p.ped_id, h.hist_fecha AS fecha, h.hist_motivo AS detalle, h.hist_usuario AS usu_id,
         ${nombreDe('uh')} AS modificado_por_nombre, p.usu_id AS tomado_por_id, ${nombreDe('u')} AS tomado_por_nombre,
         p.ped_estado, p.ped_para_llevar, p.ped_nombre_invitado, m.mes_numero
  FROM historial_pedido h
  JOIN pedidos p ON p.ped_id = h.ped_id
  LEFT JOIN mesas m ON m.mes_id = p.mes_id
  LEFT JOIN usuarios u ON u.usu_id = p.usu_id
  LEFT JOIN usuarios uh ON uh.usu_id = h.hist_usuario
  WHERE h.hist_estado_anterior = h.hist_estado_nuevo AND h.hist_usuario IS NOT NULL
    AND (h.hist_fecha AT TIME ZONE 'America/Guayaquil')::date BETWEEN $1 AND $2
  ORDER BY h.hist_fecha DESC
  LIMIT 500`;

const SQL_CUADRE_PEDIDOS = `
  SELECT p.ped_id, p.ped_estado, p.ped_total, p.ped_hora, p.ped_nombre_invitado, p.ped_para_llevar,
         p.usu_id, ${nombreDe('u')} AS creador_nombre, p.ped_creado_rol,
         p.ped_cobrado_por, ${nombreDe('uc')} AS cobrado_por_nombre, ${rolPrincipalDe('p.ped_cobrado_por')} AS cobrado_por_rol,
         p.ped_cobrado_en, p.ped_anulado_por, ${nombreDe('ua')} AS anulado_por_nombre,
         m.mes_numero, ${PAGOS_DE_PEDIDO} AS pagos
  FROM pedidos p
  LEFT JOIN mesas m ON m.mes_id = p.mes_id
  LEFT JOIN usuarios u ON u.usu_id = p.usu_id
  LEFT JOIN usuarios uc ON uc.usu_id = p.ped_cobrado_por
  LEFT JOIN usuarios ua ON ua.usu_id = p.ped_anulado_por
  WHERE p.ped_fecha = $1
  ORDER BY p.ped_hora, p.ped_id`;

@Injectable()
export class ReportesService {
  constructor(private readonly db: DbService) {}

  // ─── Los 8 heredados de 03 §10 ──────────────────────────────────────────────────────────────

  ventasDiarias(desde: string, hasta: string) {
    return this.db.query('SELECT * FROM v_ventas_diarias WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC', [desde, hasta]);
  }

  gastosDiarios(desde: string, hasta: string) {
    return this.db.query('SELECT * FROM v_gastos_diarios WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC', [desde, hasta]);
  }

  resultadoDiario(desde: string, hasta: string) {
    return this.db.query('SELECT * FROM v_resultado_diario WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC', [desde, hasta]);
  }

  topPlatos() {
    return this.db.query('SELECT * FROM v_top_platos LIMIT 20');
  }

  utilidadMensual() {
    return this.db.query('SELECT * FROM v_utilidad_mensual');
  }

  cuadreCaja(desde: string, hasta: string) {
    return this.db.query('SELECT * FROM v_resumen_caja WHERE cierre_fecha BETWEEN $1 AND $2 ORDER BY cierre_fecha DESC', [desde, hasta]);
  }

  /**
   * Ventas por hora del día (06–23) en hora de Ecuador (03 §10). El SQL "literal" de 03 falla en
   * Postgres (42803: el HAVING no reconoce la expresión agrupada por posición); el filtro de horas
   * pasa al WHERE sobre una subconsulta, con el mismo resultado.
   */
  ventasPorHora(desde: string, hasta: string) {
    return this.db.query(
      `SELECT x.hora, count(*)::int AS num_facturas, COALESCE(sum(x.fact_total),0) AS total
       FROM (SELECT extract(hour from (f.fact_fecha AT TIME ZONE 'America/Guayaquil'))::int AS hora, f.fact_total
             FROM facturas f
             WHERE (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date BETWEEN $1 AND $2) x
       WHERE x.hora BETWEEN 6 AND 23
       GROUP BY x.hora
       ORDER BY x.hora`,
      [desde, hasta],
    );
  }

  // ─── NUEVOS (05 §8) ─────────────────────────────────────────────────────────────────────────

  /**
   * GET /reports/periodo (05 §8.2): cobrados con ítems, factura y pagos; anulados con quién anuló;
   * gastos del negocio (efectivo + transferencia) y externos (informativos). Filtra por `ped_fecha`.
   */
  async periodo(desde: string, hasta: string): Promise<DatosPeriodo> {
    const [cobrados, anulados, g, modificaciones] = await Promise.all([
      this.db.query<PedidoCobrado>(SQL_COBRADOS, [desde, hasta]),
      this.db.query<PedidoAnulado>(SQL_ANULADOS, [desde, hasta]),
      this.db.one<{ negocio: string; externos: string }>(
        `SELECT COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago IN ('efectivo','transferencia')), 0) AS negocio,
                COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'externo'), 0) AS externos
         FROM gastos WHERE gast_fecha BETWEEN $1 AND $2`,
        [desde, hasta],
      ),
      this.db.query<ModificacionPedido>(SQL_MODIFICACIONES, [desde, hasta]),
    ]);
    return { desde, hasta, cobrados, anulados, gastos: { negocio: r2(g?.negocio), externos: r2(g?.externos) }, modificaciones };
  }

  /**
   * GET /reports/cuadre (05 §8.9): todos los pedidos del día (cualquier estado) por `ped_hora`,
   * gastos del día por método, la fila de `cierres_caja` (o null) y el resumen ya calculado.
   */
  async cuadre(fecha: string) {
    const [pedidos, gastos, cierre] = await Promise.all([
      this.db.query<PedidoCuadre & Record<string, unknown>>(SQL_CUADRE_PEDIDOS, [fecha]),
      this.db.query<{ gast_monto: string; gast_metodo_pago: string }>(
        'SELECT gast_id, gast_monto, gast_metodo_pago, gast_descripcion, gast_hora FROM gastos WHERE gast_fecha = $1 ORDER BY gast_hora, gast_id',
        [fecha],
      ),
      this.db.one(
        `SELECT c.*, ${nombreDe('u')} AS cerrado_por_nombre
         FROM cierres_caja c LEFT JOIN usuarios u ON u.usu_id = c.cierre_usu_id
         WHERE c.cierre_fecha = $1`,
        [fecha],
      ),
    ]);
    return { fecha, pedidos, gastos, cierre: cierre ?? null, resumen: resumenCuadre(pedidos, gastos) };
  }
}
