import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { many, tx } from '../../db/pool.js';
import { difundir } from '../../realtime/hub.js';
import type { AuthUser } from '../auth/scopes.js';

interface ItemPedido {
  plat_id: string;
  cantidad: number;
  para_llevar?: boolean;
  exclusiones?: string[]; // ing_id[]
  opciones?: { grupo_nombre: string; opcion_nombre: string; grupo_id?: string; opcion_id?: string }[];
}

interface PagoMixto {
  metodo_id: string;
  monto: number;
  cambio?: number;
}

export class PedidosService {
  constructor(private readonly app: FastifyInstance) {}

  /**
   * Crea un pedido con sus líneas, exclusiones y opciones en una transacción.
   * Espejo de api_crear_pedido en BASE-DATOS-COMPLETA.sql — misma validación
   * (plato activo, cantidad > 0), misma generación de IDs (gen_prefijo, ya
   * probada) para no introducir un segundo esquema de numeración.
   */
  /**
   * `user` es undefined para un invitado sin login — está permitido a
   * propósito (§6/§16.3: "invitado | catálogo, crear pedido, contacto"), con
   * la única condición de que mande un nombre para identificar el pedido.
   */
  async crear(user: AuthUser | undefined, body: { mesId?: string; nombreInvitado?: string; paraLlevar?: boolean; items: ItemPedido[] }) {
    if (!body.items?.length) throw this.app.httpErrors.badRequest('El pedido debe tener al menos un ítem.');
    if (!user && !body.nombreInvitado?.trim()) {
      throw this.app.httpErrors.badRequest('Como invitado, indica un nombre para identificar tu pedido.');
    }

    return tx(async (c) => {
      const pedId = await genId(c, 'seq_ped', 'ped');
      await c.query(
        `INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total, ped_para_llevar, ped_creado_rol)
         VALUES ($1, $2, $3, $4, 'pendiente', 0, 0, 0, $5, $6)`,
        [pedId, body.mesId ?? null, user?.sub ?? null, body.nombreInvitado ?? null, body.paraLlevar ?? false, user?.rolActivo ?? 'invitado'],
      );

      for (const item of body.items) {
        if (item.cantidad <= 0) throw this.app.httpErrors.badRequest('Cantidad inválida.');
        const plato = await c.query<{ plat_precio: string }>(
          'SELECT plat_precio FROM platos WHERE plat_id = $1 AND plat_activo',
          [item.plat_id],
        );
        if (!plato.rows.length) throw this.app.httpErrors.badRequest(`El plato ${item.plat_id} no existe o está inactivo.`);
        const precio = Number(plato.rows[0].plat_precio);
        const subtotal = Math.round(item.cantidad * precio * 100) / 100;

        const detpedId = await genId(c, 'seq_detped', 'detped');
        await c.query(
          `INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [detpedId, pedId, item.plat_id, item.cantidad, precio, subtotal, item.para_llevar ?? false],
        );

        for (const ingId of item.exclusiones ?? []) {
          const exclId = await genId(c, 'seq_excl', 'excl');
          await c.query(`INSERT INTO det_exclusiones (excl_id, detped_id, ing_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [exclId, detpedId, ingId]);
        }
        for (const op of item.opciones ?? []) {
          if (!op.grupo_nombre || !op.opcion_nombre) continue;
          await c.query(
            `INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre) VALUES ($1,$2,$3,$4,$5)`,
            [detpedId, op.grupo_id ?? null, op.grupo_nombre, op.opcion_id ?? null, op.opcion_nombre],
          );
        }
      }

      await recalcularTotales(c, pedId);
      const { rows } = await c.query('SELECT ped_subtotal, ped_total FROM pedidos WHERE ped_id = $1', [pedId]);
      return { pedId, ...rows[0] };
    }).then((r) => {
      difundir('orders:changed', { pedId: r.pedId, tipo: 'creado' });
      return r;
    });
  }

  /** Pedidos activos (pendiente/en_proceso) con sus líneas — cocina, caja, mesero. */
  async listarActivos() {
    return many(
      `SELECT p.ped_id, p.mes_id, p.ped_nombre_invitado, p.ped_estado, p.ped_fecha, p.ped_hora,
              p.ped_subtotal, p.ped_total, p.ped_para_llevar, p.ped_prioridad, p.ped_creado_rol,
              COALESCE(jsonb_agg(jsonb_build_object(
                'detped_id', d.detped_id, 'plat_nombre', coalesce(pl.plat_nombre,'Ítem'),
                'cantidad', d.detped_cantidad, 'para_llevar', d.detped_para_llevar
              )) FILTER (WHERE d.detped_id IS NOT NULL), '[]'::jsonb) AS items
       FROM pedidos p
       LEFT JOIN detalle_pedidos d ON d.ped_id = p.ped_id
       LEFT JOIN platos pl ON pl.plat_id = d.plat_id
       WHERE p.ped_estado IN ('pendiente','en_proceso')
       GROUP BY p.ped_id
       ORDER BY p.ped_prioridad DESC, p.ped_created_at ASC`,
    );
  }

  /**
   * Cobro atómico — espejo exacto de la función cobrar_pedido (ya corregida
   * y probada en BASE-DATOS-COMPLETA.sql: el bug de p_ped.ped_id de la
   * migración anterior). Pedido → factura `FACT-######` + detalle + 1..N
   * pagos, en una sola transacción con FOR UPDATE para que dos cobros
   * simultáneos del mismo pedido no dupliquen la factura.
   */
  async cobrar(user: AuthUser, pedId: string, body: { metodoId?: string; monto?: number; cambio?: number; email?: string; pagos?: PagoMixto[] }) {
    return tx(async (c) => {
      const { rows: pedRows } = await c.query('SELECT * FROM pedidos WHERE ped_id = $1 FOR UPDATE', [pedId]);
      const ped = pedRows[0];
      if (!ped) throw this.app.httpErrors.notFound('Pedido no encontrado.');
      if (!['pendiente', 'en_proceso'].includes(ped.ped_estado)) {
        throw this.app.httpErrors.conflict('El pedido ya fue cobrado o anulado.');
      }

      const factId = await genId(c, 'seq_fact', 'fact');
      const { rows: numRows } = await c.query<{ gen_fact_numero: string }>('SELECT gen_fact_numero()');
      const factNumero = numRows[0].gen_fact_numero;

      await c.query(
        `INSERT INTO facturas (fact_id, ped_id, usu_id, fact_numero, fact_subtotal, fact_iva, fact_total, fact_estado, fact_email)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'emitida',$8)`,
        [factId, ped.ped_id, ped.usu_id, factNumero, ped.ped_subtotal, ped.ped_iva, ped.ped_total, body.email ?? null],
      );

      await c.query(
        `INSERT INTO detalle_facturas (fact_id, plat_id, detfact_descripcion, detfact_cantidad, detfact_precio_unit, detfact_subtotal)
         SELECT $1, d.plat_id,
                COALESCE(p.plat_nombre,'Ítem') || CASE WHEN d.detped_para_llevar THEN ' (Para Llevar)' ELSE '' END,
                d.detped_cantidad, d.detped_precio_unit, d.detped_subtotal
         FROM detalle_pedidos d LEFT JOIN platos p ON p.plat_id = d.plat_id
         WHERE d.ped_id = $2`,
        [factId, pedId],
      );

      if (body.pagos?.length) {
        const sumaNeta = body.pagos.reduce((s, p) => s + p.monto - (p.cambio ?? 0), 0);
        if (Math.round(sumaNeta * 100) !== Math.round(Number(ped.ped_total) * 100)) {
          throw this.app.httpErrors.badRequest(`La suma de los pagos (${sumaNeta.toFixed(2)}) no coincide con el total del pedido (${ped.ped_total}).`);
        }
        for (const p of body.pagos) {
          await c.query('INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio) VALUES ($1,$2,$3,$4)', [factId, p.metodo_id, p.monto, p.cambio ?? 0]);
        }
      } else {
        const monto = body.monto ?? Number(ped.ped_total);
        await c.query('INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio) VALUES ($1,$2,$3,$4)', [
          factId, body.metodoId ?? 'met001', monto, body.cambio ?? 0,
        ]);
      }

      await c.query(`UPDATE pedidos SET ped_estado = 'cobrado', ped_cobrado_en = now(), ped_cobrado_por = $1 WHERE ped_id = $2`, [user.sub, pedId]);

      return { factId, factNumero };
    }).then((r) => {
      difundir('orders:changed', { pedId, tipo: 'cobrado' });
      return r;
    });
  }

  /**
   * Divide un pedido pendiente: mueve las líneas elegidas (completas o
   * parciales) a un pedido nuevo — espejo de dividir_pedido. No cobra, solo
   * reparte el pedido en dos para poder cobrarlos por separado.
   */
  async dividir(user: AuthUser, pedId: string, items: { detpedId: string; cantidad: number }[]) {
    return tx(async (c) => {
      const { rows: pedRows } = await c.query('SELECT * FROM pedidos WHERE ped_id = $1 FOR UPDATE', [pedId]);
      const ped = pedRows[0];
      if (!ped || ped.ped_estado !== 'pendiente') throw this.app.httpErrors.conflict('Pedido no disponible para dividir.');

      const nuevoId = await genId(c, 'seq_ped', 'ped');
      await c.query(
        `INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total, ped_para_llevar, ped_creado_rol, ped_prioridad)
         VALUES ($1,$2,$3,$4,'pendiente',0,0,0,$5,$6,$7)`,
        [nuevoId, ped.mes_id, ped.usu_id, ped.ped_nombre_invitado, ped.ped_para_llevar, ped.ped_creado_rol, ped.ped_prioridad],
      );

      for (const item of items) {
        const { rows } = await c.query('SELECT * FROM detalle_pedidos WHERE detped_id = $1 AND ped_id = $2 FOR UPDATE', [item.detpedId, pedId]);
        const linea = rows[0];
        if (!linea) continue;

        if (linea.detped_cantidad <= item.cantidad) {
          await c.query('UPDATE detalle_pedidos SET ped_id = $1 WHERE detped_id = $2', [nuevoId, linea.detped_id]);
        } else {
          const nuevaLineaId = await genId(c, 'seq_detped', 'detped');
          const subtotal = Math.round(item.cantidad * Number(linea.detped_precio_unit) * 100) / 100;
          await c.query(
            `INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [nuevaLineaId, nuevoId, linea.plat_id, item.cantidad, linea.detped_precio_unit, subtotal, linea.detped_para_llevar],
          );
          await c.query(
            'INSERT INTO det_exclusiones (excl_id, detped_id, ing_id) SELECT gen_prefijo(\'seq_excl\',\'excl\'), $1, ing_id FROM det_exclusiones WHERE detped_id = $2',
            [nuevaLineaId, linea.detped_id],
          );
          await c.query(
            'INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre) SELECT $1, grupo_id, grupo_nombre, opcion_id, opcion_nombre FROM det_opciones_elegidas WHERE detped_id = $2',
            [nuevaLineaId, linea.detped_id],
          );
          const restante = linea.detped_cantidad - item.cantidad;
          const subtotalRestante = Math.round(restante * Number(linea.detped_precio_unit) * 100) / 100;
          await c.query('UPDATE detalle_pedidos SET detped_cantidad = $1, detped_subtotal = $2 WHERE detped_id = $3', [restante, subtotalRestante, linea.detped_id]);
        }
      }

      await recalcularTotales(c, pedId);
      await recalcularTotales(c, nuevoId);
      return { pedIdOriginal: pedId, pedIdNuevo: nuevoId };
    }).then((r) => {
      difundir('orders:changed', { pedId, tipo: 'dividido', nuevoId: r.pedIdNuevo });
      return r;
    });
  }

  /** Anula un pedido pendiente y repone el stock — espejo de anular_pedido. */
  async anular(user: AuthUser, pedId: string, motivo?: string) {
    return tx(async (c) => {
      const { rows } = await c.query('SELECT ped_estado FROM pedidos WHERE ped_id = $1 FOR UPDATE', [pedId]);
      if (!rows.length) throw this.app.httpErrors.notFound('Pedido no encontrado.');
      if (rows[0].ped_estado === 'cobrado') throw this.app.httpErrors.conflict('No se puede anular un pedido ya cobrado.');
      if (rows[0].ped_estado === 'anulado') throw this.app.httpErrors.conflict('El pedido ya está anulado.');

      await c.query(
        `UPDATE productos pr SET prod_stock = prod_stock + d.detped_cantidad
         FROM detalle_pedidos d WHERE d.ped_id = $1 AND pr.plat_id = d.plat_id`,
        [pedId],
      );
      await c.query(
        `UPDATE pedidos SET ped_estado='anulado', ped_anulado_en=now(), ped_anulado_por=$1, ped_motivo_anulacion=$2 WHERE ped_id=$3`,
        [user.sub, motivo ?? null, pedId],
      );
    }).then(() => {
      difundir('orders:changed', { pedId, tipo: 'anulado' });
      difundir('stock:changed', { pedId });
    });
  }
}

async function genId(c: pg.PoolClient, seq: string, prefijo: string): Promise<string> {
  const { rows } = await c.query<{ gen_prefijo: string }>('SELECT gen_prefijo($1, $2)', [seq, prefijo]);
  return rows[0].gen_prefijo;
}

async function recalcularTotales(c: pg.PoolClient, pedId: string) {
  await c.query(
    `UPDATE pedidos p SET ped_subtotal = COALESCE(t.sub,0), ped_total = COALESCE(t.sub,0)
     FROM (SELECT sum(detped_subtotal) AS sub FROM detalle_pedidos WHERE ped_id = $1) t
     WHERE p.ped_id = $1`,
    [pedId],
  );
}
