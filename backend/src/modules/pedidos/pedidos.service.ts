import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser, Rol, SCOPES, tieneScope } from '../../common/auth/scopes';
import { ACCIONES, BitacoraService } from '../../common/db/bitacora.service';
import { CatalogosService } from '../../common/db/catalogos.service';
import { DbService, genId, HOY_EC, Sql } from '../../common/db/db.service';
import { EmailService } from '../../common/email/email.service';
import { horaEc, hoyEc } from '../../common/utils/fechas';
import { TEXTO_HORARIO, estaAbierto, pedidosSinHorario } from '../../common/utils/horario';
import { PushService } from '../push/push.module';
import { RealtimeService } from '../realtime/realtime.service';
import { AnularDto, CobrarDto, DividirDto, EmailReceiptDto } from './dto/acciones-pedido.dto';
import { ActualizarItemsDto, CrearPedidoDto, ItemPedidoDto } from './dto/crear-pedido.dto';
import {
  agruparDivision,
  cantidadesPorPlato,
  divisionEsTotal,
  errorCambio,
  esMismaPersona,
  faltanteDeStock,
  mensajeMesaOcupada,
  nombreInvitadoPara,
  pagosCuadran,
  htmlNotaSegura,
  numeroNota,
  sumaNetaPagos,
} from './pedido.calculos';
import { aPedido, aPedidos, esParaLlevar, ItemPedidoFila, Pedido, PedidoFila } from './pedido.mapper';
import { esErrorPg } from '../../common/filters/problem-details.filter';
import { esCategoriaInterna, precioLinea, sopasDeLineas, subtotalLinea } from './reglas/reglas-pedido';
import { esSeudonimo, MULTA_SEUDONIMO } from './reglas/seudonimos';

/** Espera antes de avisarle al mesero de una multa (el pedido ya le mostró que salió bien). */
const AVISO_MULTA_MS = 5000;

/** «+2 Americano, −1 Batido» entre dos resúmenes de líneas; si solo cambiaron detalles: «detalles de los platos». */
export function difLineas(antes: Record<string, number>, despues: Record<string, number>): string {
  const partes: string[] = [];
  for (const n of new Set([...Object.keys(antes), ...Object.keys(despues)])) {
    const d = (despues[n] ?? 0) - (antes[n] ?? 0);
    if (d) partes.push(`${d > 0 ? '+' : '−'}${Math.abs(d)} ${n}`);
  }
  return partes.length ? partes.join(', ') : 'detalles de los platos (opciones, ingredientes o para llevar)';
}

// ── SQL reutilizable ─────────────────────────────────────────────────────────

/** Forma de `Pedido` (03 §17.7). `extra` agrega factura, pagos y quién anuló (cobrados/historial). */
function selectPedido(extra = false): string {
  return `
SELECT p.ped_id, p.mes_id, m.mes_numero, p.usu_id, u.usu_nombre AS nombre_usuario, u.usu_email AS email_usuario, p.ped_nombre_invitado,
       (p.ped_para_llevar OR p.ped_nombre_invitado = 'Para llevar' OR p.ped_nombre_invitado LIKE 'PL:%') AS es_para_llevar,
       COALESCE(p.ped_creado_rol, CASE WHEN p.usu_id IS NULL THEN 'invitado' ELSE 'usuario' END) AS rol,
       p.ped_estado, p.ped_fecha, p.ped_hora, p.ped_created_at, p.ped_subtotal, p.ped_total,
       p.ped_despachado, p.ped_prioridad, p.ped_cobrado_en, p.ped_anulado_en, p.ped_motivo_anulacion,
       COALESCE((to_jsonb(p)->>'ped_sopas_despachadas')::int, 0) AS ped_sopas_despachadas,
       (to_jsonb(p)->>'ped_sopas_en')::timestamptz AS ped_sopas_en,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'detped_id', d.detped_id, 'plat_id', d.plat_id, 'plat_nombre', COALESCE(pl.plat_nombre,'Ítem'), 'plat_imagen', pl.plat_imagen,
           'cat_nombre', c.cat_nombre, 'cantidad', d.detped_cantidad, 'precio_unit', d.detped_precio_unit, 'subtotal', d.detped_subtotal,
           'para_llevar', d.detped_para_llevar,
           'exclusiones', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.ing_id, 'nombre', i.ing_nombre))
                                      FROM det_exclusiones e JOIN ingredientes i ON i.ing_id = e.ing_id WHERE e.detped_id = d.detped_id), '[]'::jsonb),
           'opciones', COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo_id', o.grupo_id, 'grupo_nombre', o.grupo_nombre, 'opcion_id', o.opcion_id, 'opcion_nombre', o.opcion_nombre))
                                   FROM det_opciones_elegidas o WHERE o.detped_id = d.detped_id), '[]'::jsonb)
         ) ORDER BY d.detped_id)
         FROM detalle_pedidos d LEFT JOIN platos pl ON pl.plat_id = d.plat_id LEFT JOIN categorias c ON c.cat_id = pl.cat_id
        WHERE d.ped_id = p.ped_id), '[]'::jsonb) AS items,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('usu_id', h.hist_usuario, 'nombre', trim(concat_ws(' ', uh.usu_nombre, uh.usu_apellido)),
                                                     'fecha', h.hist_fecha, 'detalle', h.hist_motivo) ORDER BY h.hist_fecha)
                   FROM historial_pedido h LEFT JOIN usuarios uh ON uh.usu_id = h.hist_usuario
                  WHERE h.ped_id = p.ped_id AND h.hist_estado_anterior = h.hist_estado_nuevo AND h.hist_usuario IS NOT NULL), '[]'::jsonb) AS modificaciones,
       (SELECT h.hist_motivo FROM historial_pedido h WHERE h.ped_id = p.ped_id AND h.hist_estado_anterior = 'division' LIMIT 1) AS cuenta_dividida${
          extra
            ? `,
       f.fact_id, f.fact_numero, f.fact_email,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('metodo_id', pg.metodo_id, 'metodo_nombre', mp.metodo_nombre,
                                                     'pago_monto', pg.pago_monto, 'pago_cambio', pg.pago_cambio) ORDER BY pg.pago_fecha)
                   FROM pagos pg JOIN metodos_pago mp ON mp.metodo_id = pg.metodo_id WHERE pg.fact_id = f.fact_id), '[]'::jsonb) AS pagos,
       ua.usu_nombre AS anulado_por_nombre,
       trim(concat_ws(' ', uc.usu_nombre, uc.usu_apellido)) AS cobrado_por_nombre,
       (SELECT CASE WHEN bool_or(r.rol_nombre = 'cajero') THEN 'cajero' WHEN bool_or(r.rol_nombre = 'administrador') THEN 'administrador' END
          FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = p.ped_cobrado_por) AS cobrado_por_rol`
            : ''
        }
FROM pedidos p
LEFT JOIN mesas m ON m.mes_id = p.mes_id
LEFT JOIN usuarios u ON u.usu_id = p.usu_id${
    extra
      ? `
LEFT JOIN LATERAL (SELECT fact_id, fact_numero, fact_email FROM facturas WHERE ped_id = p.ped_id ORDER BY fact_fecha DESC LIMIT 1) f ON true
LEFT JOIN usuarios ua ON ua.usu_id = p.ped_anulado_por
LEFT JOIN usuarios uc ON uc.usu_id = p.ped_cobrado_por`
      : ''
  }`;
}

const SELECT_PEDIDO = selectPedido(false);
const SELECT_PEDIDO_CAJA = selectPedido(true);

/** Totales del pedido = Σ detped_subtotal (IVA 0, RIMPE). 03 §5.1. */
const SQL_RECALCULAR = `
UPDATE pedidos p SET ped_subtotal = COALESCE(t.sub,0), ped_total = COALESCE(t.sub,0)
FROM (SELECT sum(detped_subtotal) AS sub FROM detalle_pedidos WHERE ped_id = $1) t
WHERE p.ped_id = $1
RETURNING p.ped_subtotal, p.ped_total`;

/**
 * Bloqueo de filas de `productos` SIEMPRE en orden de plat_id (evita interbloqueos 40P01):
 * el UPDATE … FROM de reponer las tomaría en orden físico y el descuento en orden de plat_id.
 * Se llama antes de reponer/descontar con la unión de platos de las líneas viejas y nuevas.
 */
const SQL_BLOQUEAR_PRODUCTOS = `
SELECT 1 FROM productos
 WHERE plat_id = ANY($1::text[])
    OR plat_id IN (SELECT plat_id FROM detalle_pedidos WHERE ped_id = ANY($2::text[]))
 ORDER BY plat_id
   FOR UPDATE`;

/**
 * Repone el stock de todas las líneas de los pedidos dados (anular, reemplazo, edición).
 * Agrupa por plato para que dos líneas del mismo plato sumen (un `UPDATE … FROM detalle_pedidos`
 * directo solo aplicaría una). Si el plato se había agotado (stock ≤ 0) y vuelve a tener unidades,
 * se marca disponible otra vez: el descuento lo había apagado automáticamente (D4).
 */
const SQL_REPONER_STOCK = `
UPDATE productos pr
   SET prod_stock = pr.prod_stock + d.cant,
       prod_disponible = CASE WHEN pr.prod_stock <= 0 AND pr.prod_stock + d.cant > 0 THEN true ELSE pr.prod_disponible END,
       prod_updated_at = now()
  FROM (SELECT plat_id, sum(detped_cantidad)::int AS cant FROM detalle_pedidos WHERE ped_id = ANY($1::text[]) GROUP BY plat_id) d
 WHERE pr.plat_id = d.plat_id`;

/** Descuento de stock (regla literal del estático, D4), un solo UPDATE para todos los platos. */
const SQL_DESCONTAR_STOCK = `
UPDATE productos pr
   SET prod_stock = GREATEST(0, pr.prod_stock - d.cant),
       prod_disponible = (GREATEST(0, pr.prod_stock - d.cant) > 0),
       prod_updated_at = now()
  FROM unnest($1::text[], $2::int[]) AS d(plat_id, cant)
 WHERE pr.plat_id = d.plat_id`;

// ── Tipos internos ───────────────────────────────────────────────────────────

interface PlatoCatalogo {
  plat_id: string;
  plat_nombre: string;
  plat_precio: string;
  cat_nombre: string | null;
}

interface Catalogo {
  platos: Map<string, PlatoCatalogo>;
  ingredientes: Map<string, string>; // ing_id → ing_nombre
  descuentos: Map<string, number>; // `${plat_id}|${ing_id}` → descuento al quitarlo
}

interface PedidoBloqueado {
  ped_id: string;
  ped_estado: string;
  usu_id: string | null;
  mes_id: string | null;
  ped_para_llevar: boolean;
  ped_nombre_invitado: string | null;
}

/** Multa aplicada al crear el pedido: la pantalla la muestra de inmediato en un pop-up. */
export interface MultaAplicada {
  /** Aviso guardado (null si no se pudo guardar: el pop-up se muestra igual). */
  notif_id: string | null;
  notif_titulo: string;
  notif_mensaje: string;
}

export interface CrearPedidoRespuesta {
  pedId: string;
  ped_subtotal: string;
  ped_total: string;
  multa?: MultaAplicada;
}

export interface CobrarRespuesta {
  factId: string;
  factNumero: string;
  cobradoEn: Date;
}

const ACTIVOS = ['pendiente', 'en_proceso'];

@Injectable()
export class PedidosService {
  private readonly logger = new Logger('Pedidos');

  constructor(
    private readonly db: DbService,
    private readonly rt: RealtimeService,
    private readonly catalogos: CatalogosService,
    private readonly email: EmailService,
    private readonly bitacora: BitacoraService,
    private readonly push: PushService,
  ) {}

  // ── Lectura ────────────────────────────────────────────────────────────────

  /** Pedidos activos de hoy (cocina, caja, mesero). 03 §17.7. */
  async activos(): Promise<Pedido[]> {
    const rows = await this.db.query<PedidoFila>(
      `${SELECT_PEDIDO}
       WHERE p.ped_estado = ANY($1::text[]) AND p.ped_fecha >= ${HOY_EC}
       ORDER BY p.ped_prioridad DESC, p.ped_created_at ASC`,
      [ACTIVOS],
    );
    return aPedidos(rows);
  }

  /** Perfil del cliente: sus pedidos pendientes y los últimos 50 cobrados. */
  async mios(u: AuthUser): Promise<{ pendientes: Pedido[]; cobrados: Pedido[] }> {
    // El personal (mesero, cajero…) ve también los que registró y se anularon: es su constancia de trabajo
    const cerrados = u.rolActivo === Rol.USUARIO ? ['cobrado'] : ['cobrado', 'anulado'];
    const [pendientes, cobrados] = await Promise.all([
      this.db.query<PedidoFila>(
        `${SELECT_PEDIDO} WHERE p.usu_id = $1 AND p.ped_estado = ANY($2::text[]) ORDER BY p.ped_created_at DESC`,
        [u.sub, ACTIVOS],
      ),
      this.db.query<PedidoFila>(
        `${SELECT_PEDIDO} WHERE p.usu_id = $1 AND p.ped_estado = ANY($2::text[])
          ORDER BY COALESCE(p.ped_cobrado_en, p.ped_anulado_en) DESC NULLS LAST, p.ped_created_at DESC LIMIT 50`,
        [u.sub, cerrados],
      ),
    ]);
    return { pendientes: aPedidos(pendientes), cobrados: aPedidos(cobrados) };
  }

  /** Cobrados de un día (por `ped_fecha`, 05 §0), con factura y pagos. */
  async cobrados(fecha = hoyEc()): Promise<Pedido[]> {
    const rows = await this.db.query<PedidoFila>(
      `${SELECT_PEDIDO_CAJA}
       WHERE p.ped_estado = 'cobrado' AND p.ped_fecha = $1
       ORDER BY p.ped_cobrado_en DESC NULLS LAST, p.ped_created_at DESC`,
      [fecha],
    );
    return aPedidos(rows);
  }

  /** Historial de un día: cobrados y anulados (05 §10). */
  async historial(fecha = hoyEc()): Promise<Pedido[]> {
    const rows = await this.db.query<PedidoFila>(
      `${SELECT_PEDIDO_CAJA}
       WHERE p.ped_estado IN ('cobrado','anulado') AND p.ped_fecha = $1
       ORDER BY COALESCE(p.ped_cobrado_en, p.ped_anulado_en) DESC NULLS LAST, p.ped_created_at DESC`,
      [fecha],
    );
    return aPedidos(rows);
  }

  /** Un pedido con la forma de §17.7 (404 si no existe). */
  async obtener(id: string, sql: Sql = this.db): Promise<Pedido> {
    const row = await sql.one<PedidoFila>(`${SELECT_PEDIDO} WHERE p.ped_id = $1`, [id]);
    if (!row) throw new NotFoundException('Pedido no encontrado.');
    return aPedido(row);
  }

  // ── Crear (03 §17.3) ───────────────────────────────────────────────────────

  async crear(dto: CrearPedidoDto, u?: AuthUser): Promise<CrearPedidoRespuesta> {
    const nombre = dto.nombre ?? dto.nombreInvitado;
    if (!u && !nombre) throw new BadRequestException('Como invitado, indica un nombre para identificar tu pedido.');
    const paraLlevar = !!dto.paraLlevar;
    const esPersonal = !!u && tieneScope(u, SCOPES.PEDIDOS_LEER);
    // Los clientes solo piden en el horario de atención; el personal puede tomar pedidos a cualquier hora
    if (!esPersonal && !pedidosSinHorario() && !estaAbierto()) {
      throw new ConflictException({
        message: `Ahora estamos cerrados. Recibimos pedidos ${TEXTO_HORARIO} (hora de Ecuador).`,
        code: 'FUERA_DE_HORARIO',
      });
    }
    const nombreGuardado = nombreInvitadoPara({ paraLlevar, nombre, clienteNombre: dto.clienteNombre, usuarioNombre: u?.nombre, hayUsuario: !!u });

    const r = await this.db.tx(async (tx) => {
      // 2. Mesa. Se bloquea su fila (FOR NO KEY UPDATE: no choca con las FK de pedidos) para que
      //    dos pedidos simultáneos a la misma mesa se atiendan uno detrás del otro.
      let mesa: { mes_id: string; mes_numero: number } | null = null;
      if (!paraLlevar && dto.mesa) {
        mesa = await tx.one('SELECT mes_id, mes_numero FROM mesas WHERE mes_numero = $1 FOR NO KEY UPDATE', [dto.mesa]);
        if (!mesa) throw new BadRequestException(`No se encontró la mesa ${dto.mesa}.`);
      } else if (!paraLlevar && dto.mesId) {
        mesa = await tx.one('SELECT mes_id, mes_numero FROM mesas WHERE mes_id = $1 FOR NO KEY UPDATE', [dto.mesId]);
        if (!mesa) throw new BadRequestException('No se encontró la mesa indicada.');
      }
      const mesId = mesa?.mes_id ?? null;

      // 3. Reemplazo del pendiente previo (03 §17.3 paso 3, 05 §4.1.2). Con mesa: el personal
      //    reemplaza el pendiente de la mesa; un cliente o un invitado solo el suyo («mismaPersona»
      //    del estático) y, si la mesa tiene el pedido de otra persona, 409 en vez de un segundo
      //    pendiente. Sin mesa: el cliente reemplaza su pendiente sin mesa.
      let previos: { ped_id: string; usu_id: string | null; ped_nombre_invitado?: string | null }[] = [];
      if (mesa) {
        const pendientes = await tx.query<{ ped_id: string; usu_id: string | null; ped_nombre_invitado: string | null; ped_creado_rol: string | null }>(
          `SELECT ped_id, usu_id, ped_nombre_invitado, ped_creado_rol FROM pedidos
            WHERE mes_id = $1 AND ped_estado = 'pendiente' AND ped_fecha >= ${HOY_EC} ORDER BY ped_id FOR UPDATE`,
          [mesa.mes_id],
        );
        const quien = { esPersonal, usuId: u?.sub, nombreInvitado: nombreGuardado };
        if (pendientes.some((p) => !esMismaPersona(p, quien))) throw new ConflictException(mensajeMesaOcupada(mesa.mes_numero));
        previos = pendientes;
        // Un cliente ocupa una sola mesa a la vez: si no, podría dejar varias mesas «ocupadas» con pedidos pequeños
        if (u?.rolActivo === Rol.USUARIO) {
          const otra = await tx.one<{ mes_numero: number }>(
            `SELECT m.mes_numero FROM pedidos p JOIN mesas m ON m.mes_id = p.mes_id
              WHERE p.usu_id = $1 AND p.mes_id <> $2 AND p.ped_estado = 'pendiente' AND p.ped_fecha >= ${HOY_EC} LIMIT 1`,
            [u.sub, mesa.mes_id],
          );
          if (otra) {
            throw new ConflictException(`Ya tienes un pedido pendiente en la mesa ${otra.mes_numero}. Para agregar platos, pídelos en esa misma mesa.`);
          }
        }
      } else if (u?.rolActivo === Rol.USUARIO) {
        previos = await tx.query(
          `SELECT ped_id, usu_id FROM pedidos WHERE usu_id = $1 AND mes_id IS NULL AND ped_estado = 'pendiente' ORDER BY ped_id FOR UPDATE`,
          [u.sub],
        );
      }
      const reemplazados = previos.map((p) => p.ped_id);
      // Un solo bloqueo ordenado de los platos viejos y nuevos antes de reponer y descontar
      await this.bloquearProductos(tx, dto.items.map((i) => i.plat_id), reemplazados);
      if (reemplazados.length) await this.eliminarPedidos(tx, reemplazados);

      // 4–5. Precios y stock (valida y descuenta, D4)
      const catalogo = await this.cargarCatalogo(tx, dto.items, esPersonal);
      await this.validarYDescontarStock(tx, dto.items, catalogo);

      // 6. Cabecera
      const pedId = await genId(tx, 'seq_ped', 'ped');
      await tx.exec(
        `INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total,
                              ped_para_llevar, ped_creado_rol, ped_fecha, ped_hora)
         VALUES ($1, $2, $3, $4, 'pendiente', 0, 0, 0, $5, $6, $7, $8)`,
        [
          pedId,
          mesId,
          u?.sub ?? null,
          nombreGuardado,
          paraLlevar,
          // «Tomado por»: el rol de la pantalla desde la que se pidió (si la persona lo tiene)
          (dto.comoRol && u?.roles.includes(dto.comoRol as Rol) ? dto.comoRol : u?.rolActivo) ?? 'invitado',
          hoyEc(),
          horaEc(),
        ],
      );

      // 7–8. Líneas y totales
      await this.insertarLineas(tx, pedId, dto.items, paraLlevar, catalogo);
      const tot = await this.recalcularTotales(tx, pedId);
      return { pedId, ...tot, reemplazados, previos, mesaNumero: mesa?.mes_numero ?? null };
    });

    // 9. Después del COMMIT
    // (los clientes solo reciben los eventos de sus propios pedidos: RealtimeService.difundir)
    for (const prev of r.previos) this.rt.difundir('orders:changed', { pedId: prev.ped_id, tipo: 'editado' }, prev.usu_id);
    this.rt.difundir('orders:changed', { pedId: r.pedId, tipo: 'creado' }, u?.sub);
    this.rt.difundir('stock:changed', { pedId: r.pedId });
    // Si el mesero rehace el pedido de la mesa con el mismo nombre no es una falta nueva
    const nombreCliente = paraLlevar ? dto.nombre : dto.clienteNombre;
    const repetido = r.previos.some((p) => (p.ped_nombre_invitado ?? '').trim().toLowerCase() === (nombreCliente ?? '').trim().toLowerCase());
    const rolPedido = dto.comoRol && u?.roles.includes(dto.comoRol as Rol) ? dto.comoRol : u?.rolActivo;
    const multa = u && rolPedido === Rol.MESERO && !repetido && esSeudonimo(nombreCliente)
      ? await this.multarSeudonimo(u, r.pedId, nombreCliente!, r.mesaNumero)
      : null;
    return { pedId: r.pedId, ped_subtotal: r.ped_subtotal, ped_total: r.ped_total, ...(multa ? { multa } : {}) };
  }

  /**
   * El mesero escribió un seudónimo en vez del nombre del cliente: descuento de MULTA_SEUDONIMO (entra a
   * su nómina, RRHH › Descuentos) y una notificación en su campanita que lo manda a su perfil, donde está
   * el detalle (el motivo del descuento). Si el aviso no se puede guardar, la multa sigue. Es posterior al
   * COMMIT: un problema aquí nunca puede tumbar un pedido tomado.
   */
  private async multarSeudonimo(u: AuthUser, pedId: string, nombre: string, mesa: number | null): Promise<MultaAplicada | null> {
    try {
      const donde = mesa ? `Mesa ${mesa}` : 'Para llevar';
      await this.db.exec(
        `INSERT INTO descuentos_empleado (usu_id, desc_monto, desc_motivo, desc_fecha)
         SELECT $1::text, $2::numeric, $3::text, ${HOY_EC} WHERE EXISTS (SELECT 1 FROM empleados WHERE usu_id = $1::text)`,
        [u.sub, MULTA_SEUDONIMO, `Seudónimo en pedido: «${nombre}» (${donde})`],
      );
      const titulo = `Has sido multado con $${MULTA_SEUDONIMO.toFixed(2)}`;
      const mensaje = `Motivo: en el pedido de ${donde} escribiste «${nombre}» en lugar del nombre del cliente. Pregúntale su nombre y escríbelo. Se descontará de tu pago.`;
      let notifId: string | null = null;
      try {
        const n = await this.db.one<{ notif_id: string }>(
          `INSERT INTO notificaciones (usu_id, notif_titulo, notif_mensaje, notif_tipo) VALUES ($1, $2, $3, 'alerta') RETURNING notif_id`,
          [u.sub, titulo, mensaje],
        );
        notifId = n?.notif_id ?? null;
      } catch (e) {
        this.logger.warn(`Multa del pedido ${pedId} sin aviso guardado: ${(e as Error).message}`);
      }
      await this.bitacora.registrar(u.sub, 'MULTA_SEUDONIMO', 'pedidos', pedId, { nombre, monto: MULTA_SEUDONIMO });
      // Sus otros dispositivos y el celular bloqueado se enteran poco después
      setTimeout(() => {
        this.rt.aUsuario(u.sub, 'notifications:new', { tipo: 'multa' });
        this.push.aUsuario(u.sub, titulo, mensaje).catch(() => {});
      }, AVISO_MULTA_MS).unref();
      return { notif_id: notifId, notif_titulo: titulo, notif_mensaje: mensaje };
    } catch (e) {
      this.logger.error(`No se pudo registrar la multa del pedido ${pedId}: ${(e as Error).message}`);
      return null;
    }
  }

  // ── Editar líneas (03 §17.8) ───────────────────────────────────────────────

  async actualizarItems(id: string, dto: ActualizarItemsDto, u: AuthUser): Promise<Pedido | { pedId: string; eliminado: true }> {
    const { eliminado, dueno } = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (ped.ped_estado !== 'pendiente') throw new ConflictException('El pedido ya no está pendiente.');
      this.exigirPropio(u, ped);

      if (!dto.items.length) {
        await this.eliminarPedidos(tx, [id]);
        return { eliminado: true, dueno: ped.usu_id };
      }

      const antes = await this.resumenLineas(tx, id);
      const previas = (await tx.query<{ detped_id: string }>('SELECT detped_id FROM detalle_pedidos WHERE ped_id = $1', [id])).map(
        (l) => l.detped_id,
      );
      await this.bloquearProductos(tx, dto.items.map((i) => i.plat_id), [id]);
      await tx.exec(SQL_REPONER_STOCK, [[id]]);
      const catalogo = await this.cargarCatalogo(tx, dto.items, tieneScope(u, SCOPES.PEDIDOS_LEER));
      await this.validarYDescontarStock(tx, dto.items, catalogo);
      await this.insertarLineas(tx, id, dto.items, esParaLlevar(ped), catalogo);
      await this.borrarLineas(tx, previas);
      await this.recalcularTotales(tx, id);
      await tx.exec('UPDATE pedidos SET ped_despachado = false WHERE ped_id = $1', [id]);
      await this.registrarModificacion(tx, id, ped.ped_estado, u.sub, `Editó: ${difLineas(antes, await this.resumenLineas(tx, id))}`);
      return { eliminado: false, dueno: ped.usu_id };
    });

    this.rt.difundir('orders:changed', { pedId: id, tipo: 'editado' }, dueno);
    this.rt.difundir('stock:changed', { pedId: id });
    return eliminado ? { pedId: id, eliminado: true } : this.obtener(id);
  }

  /** Líneas del pedido agrupadas por plato: { «Americano»: 3, … } (para describir una edición). */
  private async resumenLineas(tx: Sql, pedId: string): Promise<Record<string, number>> {
    const filas = await tx.query<{ nombre: string; cant: number }>(
      `SELECT COALESCE(pl.plat_nombre, 'Ítem') AS nombre, sum(d.detped_cantidad)::int AS cant
         FROM detalle_pedidos d LEFT JOIN platos pl ON pl.plat_id = d.plat_id
        WHERE d.ped_id = $1 GROUP BY 1`,
      [pedId],
    );
    return Object.fromEntries(filas.map((f) => [f.nombre, Number(f.cant)]));
  }

  /**
   * Constancia de quién modificó un pedido (no cambia el estado): fila en historial_pedido con el
   * mismo estado antes y después, el usuario y el detalle. La API la expone en `modificaciones`.
   */
  private async registrarModificacion(tx: Sql, pedId: string, estado: string, usuId: string, detalle: string) {
    await tx.exec(
      `INSERT INTO historial_pedido (ped_id, hist_estado_anterior, hist_estado_nuevo, hist_usuario, hist_motivo)
       VALUES ($1, $2, $2, $3, $4)`,
      [pedId, estado, usuId, detalle.slice(0, 500)],
    );
  }

  // ── Flags (05 §4.3) ────────────────────────────────────────────────────────

  async prioridad(id: string, prioridad: boolean, u: AuthUser): Promise<Pedido> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (ped.ped_estado !== 'pendiente') throw new ConflictException('Solo se puede marcar la prioridad de un pedido pendiente.');
      this.exigirPersonal(u);
      await tx.exec('UPDATE pedidos SET ped_prioridad = $1 WHERE ped_id = $2', [prioridad, id]);
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'editado' }, dueno);
    return this.obtener(id);
  }

  async despachado(id: string, despachado: boolean, u: AuthUser): Promise<Pedido> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (!ACTIVOS.includes(ped.ped_estado)) throw new ConflictException('El pedido ya fue cobrado o anulado.');
      this.exigirPersonal(u);
      // Despachado = ya salió de cocina: la prioridad deja de tener sentido y se quita sola
      await tx.exec(
        'UPDATE pedidos SET ped_despachado = $1, ped_prioridad = CASE WHEN $1 THEN false ELSE ped_prioridad END WHERE ped_id = $2',
        [despachado, id],
      );
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'editado' }, dueno);
    return this.obtener(id);
  }

  async cambiarMesa(id: string, numero: number, u: AuthUser): Promise<Pedido> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (esParaLlevar(ped)) throw new BadRequestException('Un pedido "para llevar" no tiene número de mesa.');
      if (ped.ped_estado !== 'pendiente') throw new ConflictException('Solo se puede cambiar la mesa de un pedido pendiente.');
      this.exigirPropio(u, ped);
      // Fila de la mesa destino bloqueada: dos cambios simultáneos a la misma mesa se serializan
      const mesa = await tx.one<{ mes_id: string }>('SELECT mes_id FROM mesas WHERE mes_numero = $1 FOR NO KEY UPDATE', [numero]);
      if (!mesa) throw new BadRequestException(`No se encontró la mesa ${numero}.`);
      if (mesa.mes_id === ped.mes_id) return ped.usu_id;
      const ocupada = await tx.one(
        `SELECT 1 FROM pedidos WHERE mes_id = $1 AND ped_estado = 'pendiente' AND ped_fecha >= ${HOY_EC} AND ped_id <> $2 LIMIT 1`,
        [mesa.mes_id, id],
      );
      if (ocupada) throw new ConflictException(`La mesa ${numero} ya tiene un pedido activo.`);
      await tx.exec('UPDATE pedidos SET mes_id = $1 WHERE ped_id = $2', [mesa.mes_id, id]);
      const vieja = ped.mes_id ? await tx.one<{ n: number }>('SELECT mes_numero AS n FROM mesas WHERE mes_id = $1', [ped.mes_id]) : null;
      await this.registrarModificacion(tx, id, ped.ped_estado, u.sub, `Cambió de ${vieja ? `mesa ${vieja.n}` : 'sin mesa'} a mesa ${numero}`);
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'editado' }, dueno);
    return this.obtener(id);
  }

  /**
   * Cocina: cuántas sopas del pedido ya salieron. `despachadas` es el total que salió (normalmente
   * todas las del pedido; 0 o el valor anterior para deshacer). No puede pasar de las que lleva.
   */
  async sopas(id: string, despachadas: number): Promise<Pedido> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (!ACTIVOS.includes(ped.ped_estado)) throw new ConflictException('El pedido ya fue cobrado o anulado.');
      const fila = await tx.one<{ items: ItemPedidoFila[] }>(`SELECT items FROM (${SELECT_PEDIDO} WHERE p.ped_id = $1) x`, [id]);
      const total = sopasDeLineas(fila?.items ?? []);
      if (despachadas > total) throw new BadRequestException(`Este pedido lleva ${total} ${total === 1 ? 'sopa' : 'sopas'}.`);
      try {
        await tx.exec(
          'UPDATE pedidos SET ped_sopas_despachadas = $1, ped_sopas_en = CASE WHEN $1 > 0 THEN now() ELSE NULL END WHERE ped_id = $2',
          [despachadas, id],
        );
      } catch (e) {
        if (esErrorPg(e) && e.code === '42703') throw new ConflictException('Falta aplicar la migración 004 (sopas despachadas) en la base.');
        throw e;
      }
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'estado' }, dueno);
    return this.obtener(id);
  }

  async cambiarEstado(id: string, estado: 'pendiente' | 'en_proceso'): Promise<Pedido> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await this.bloquear(tx, id);
      if (!ACTIVOS.includes(ped.ped_estado)) throw new ConflictException('El pedido ya fue cobrado o anulado.');
      await tx.exec('UPDATE pedidos SET ped_estado = $1 WHERE ped_id = $2', [estado, id]);
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'estado' }, dueno);
    return this.obtener(id);
  }

  // ── Cobrar (03 §5.3) ───────────────────────────────────────────────────────

  async cobrar(id: string, dto: CobrarDto, u: AuthUser): Promise<CobrarRespuesta> {
    const mixto = !!dto.pagos?.length;
    const metodos = await this.catalogos.metodos();
    for (const m of mixto ? dto.pagos!.map((p) => p.metodo_id) : [dto.metodoId ?? 'met001']) {
      if (!metodos.has(m)) throw new BadRequestException(`metodoId: el método de pago ${m} no existe.`);
    }

    const r = await this.db.tx(async (tx) => {
      const ped = await tx.one<{ ped_id: string; ped_estado: string; usu_id: string | null; ped_subtotal: string; ped_iva: string; ped_total: string }>(
        'SELECT ped_id, ped_estado, usu_id, ped_subtotal, ped_iva, ped_total FROM pedidos WHERE ped_id = $1 FOR UPDATE',
        [id],
      );
      if (!ped) throw new NotFoundException('Pedido no encontrado.');
      if (!ACTIVOS.includes(ped.ped_estado)) throw new ConflictException('El pedido ya fue cobrado o anulado.');
      const lineas = await tx.one<{ n: number }>('SELECT count(*)::int AS n FROM detalle_pedidos WHERE ped_id = $1', [id]);
      if (!lineas?.n) throw new ConflictException('El pedido no tiene ítems para cobrar.');
      const pagos = mixto
        ? dto.pagos!.map((p) => ({ metodo_id: p.metodo_id, monto: p.monto, cambio: p.cambio ?? 0 }))
        : [{ metodo_id: dto.metodoId ?? 'met001', monto: dto.monto ?? Number(ped.ped_total), cambio: dto.cambio ?? 0 }];
      // Solo el efectivo da cambio y nunca más que lo recibido (un neto negativo descuadra el cierre)
      const errCambio = errorCambio(pagos);
      if (errCambio) throw new BadRequestException(errCambio);
      // Simple o mixto: lo recibido menos el cambio debe ser exactamente el total (un monto
      // menor dejaría una factura cobrada por menos de lo que vale el pedido)
      if (!pagosCuadran(pagos, ped.ped_total)) {
        throw new BadRequestException(
          mixto
            ? `La suma de los pagos (${sumaNetaPagos(pagos).toFixed(2)}) no coincide con el total del pedido (${ped.ped_total}).`
            : `El monto recibido menos el cambio (${sumaNetaPagos(pagos).toFixed(2)}) no coincide con el total del pedido (${ped.ped_total}).`,
        );
      }

      const factId = await genId(tx, 'seq_fact', 'fact');
      const factNumero = (await tx.one<{ n: string }>('SELECT gen_fact_numero() AS n'))!.n;
      await tx.exec(
        `INSERT INTO facturas (fact_id, ped_id, usu_id, fact_numero, fact_subtotal, fact_iva, fact_total, fact_estado, fact_email)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'emitida',$8)`,
        [factId, ped.ped_id, ped.usu_id, factNumero, ped.ped_subtotal, ped.ped_iva, ped.ped_total, dto.email ?? null],
      );
      await tx.exec(
        `INSERT INTO detalle_facturas (fact_id, plat_id, detfact_descripcion, detfact_cantidad, detfact_precio_unit, detfact_subtotal)
         SELECT $1, d.plat_id,
                COALESCE(p.plat_nombre,'Ítem') || CASE WHEN d.detped_para_llevar THEN ' (Para Llevar)' ELSE '' END,
                d.detped_cantidad, d.detped_precio_unit, d.detped_subtotal
           FROM detalle_pedidos d LEFT JOIN platos p ON p.plat_id = d.plat_id
          WHERE d.ped_id = $2`,
        [factId, id],
      );

      for (const p of pagos) {
        await tx.exec('INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio) VALUES ($1,$2,$3,$4)', [factId, p.metodo_id, p.monto, p.cambio]);
      }

      const cob = await tx.one<{ ped_cobrado_en: Date }>(
        `UPDATE pedidos SET ped_estado = 'cobrado', ped_cobrado_en = now(), ped_cobrado_por = $1 WHERE ped_id = $2 RETURNING ped_cobrado_en`,
        [u.sub, id],
      );
      return { factId, factNumero, cobradoEn: cob!.ped_cobrado_en, dueno: ped.usu_id };
    });

    this.rt.difundir('orders:changed', { pedId: id, tipo: 'cobrado' }, r.dueno);
    return { factId: r.factId, factNumero: r.factNumero, cobradoEn: r.cobradoEn };
  }

  // ── Dividir (03 §5.4) ──────────────────────────────────────────────────────

  async dividir(id: string, dto: DividirDto, u: AuthUser): Promise<{ pedIdOriginal: string; pedIdNuevo: string }> {
    const seleccion = agruparDivision(dto.items);

    const { nuevoId, dueno } = await this.db.tx(async (tx) => {
      const ped = await tx.one<{
        ped_id: string; ped_estado: string; mes_id: string | null; usu_id: string | null; ped_nombre_invitado: string | null;
        ped_para_llevar: boolean; ped_creado_rol: string | null; ped_prioridad: boolean; ped_fecha: string; ped_hora: string;
      }>('SELECT * FROM pedidos WHERE ped_id = $1 FOR UPDATE', [id]);
      if (!ped) throw new NotFoundException('Pedido no encontrado.');
      if (ped.ped_estado !== 'pendiente') throw new ConflictException('Pedido no disponible para dividir.');
      this.exigirPropio(u, ped);

      const lineas = await tx.query<{ detped_id: string; plat_id: string; detped_cantidad: number; detped_precio_unit: string; detped_para_llevar: boolean }>(
        'SELECT detped_id, plat_id, detped_cantidad, detped_precio_unit, detped_para_llevar FROM detalle_pedidos WHERE ped_id = $1 ORDER BY detped_id FOR UPDATE',
        [id],
      );
      const porId = new Map(lineas.map((l) => [l.detped_id, l]));
      const ajena = seleccion.find((s) => !porId.has(s.detpedId));
      if (ajena) throw new BadRequestException(`La línea ${ajena.detpedId} no pertenece a este pedido.`);
      if (divisionEsTotal(lineas, seleccion)) {
        throw new BadRequestException('No se puede separar todo el pedido: cóbralo completo.');
      }

      // El pedido hijo conserva fecha/hora del original (reportes y caja filtran por ped_fecha, D10)
      const nuevo = await genId(tx, 'seq_ped', 'ped');
      await tx.exec(
        `INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total,
                              ped_para_llevar, ped_creado_rol, ped_prioridad, ped_fecha, ped_hora)
         VALUES ($1,$2,$3,$4,'pendiente',0,0,0,$5,$6,$7,$8,$9)`,
        [nuevo, ped.mes_id, ped.usu_id, ped.ped_nombre_invitado, ped.ped_para_llevar, ped.ped_creado_rol, ped.ped_prioridad, ped.ped_fecha, ped.ped_hora],
      );

      for (const item of seleccion) {
        const linea = porId.get(item.detpedId)!;
        if (linea.detped_cantidad <= item.cantidad) {
          await tx.exec('UPDATE detalle_pedidos SET ped_id = $1 WHERE detped_id = $2', [nuevo, linea.detped_id]);
          continue;
        }
        const nuevaLineaId = await genId(tx, 'seq_detped', 'detped');
        const precio = Number(linea.detped_precio_unit);
        await tx.exec(
          `INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [nuevaLineaId, nuevo, linea.plat_id, item.cantidad, linea.detped_precio_unit, subtotalLinea(item.cantidad, precio), linea.detped_para_llevar],
        );
        await tx.exec(
          `INSERT INTO det_exclusiones (excl_id, detped_id, ing_id)
           SELECT gen_prefijo('seq_excl','excl'), $1, ing_id FROM det_exclusiones WHERE detped_id = $2`,
          [nuevaLineaId, linea.detped_id],
        );
        await tx.exec(
          `INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre)
           SELECT $1, grupo_id, grupo_nombre, opcion_id, opcion_nombre FROM det_opciones_elegidas WHERE detped_id = $2`,
          [nuevaLineaId, linea.detped_id],
        );
        const restante = linea.detped_cantidad - item.cantidad;
        await tx.exec('UPDATE detalle_pedidos SET detped_cantidad = $1, detped_subtotal = $2 WHERE detped_id = $3', [
          restante,
          subtotalLinea(restante, precio),
          linea.detped_id,
        ]);
      }

      await this.recalcularTotales(tx, id);
      await this.recalcularTotales(tx, nuevo);
      // Constancia de la cuenta dividida: las dos partes quedan unidas por el pedido raíz (si el
      // original ya venía de otra división, se conserva esa raíz). Se lee en `cuenta_dividida`.
      const raiz = (await tx.one<{ r: string }>(
        `SELECT hist_motivo AS r FROM historial_pedido WHERE ped_id = $1 AND hist_estado_anterior = 'division' LIMIT 1`, [id],
      ))?.r ?? id;
      for (const pid of raiz === id ? [id, nuevo] : [nuevo]) {
        await tx.exec(
          `INSERT INTO historial_pedido (ped_id, hist_estado_anterior, hist_estado_nuevo, hist_usuario, hist_motivo)
           VALUES ($1, 'division', 'pendiente', $2, $3)`,
          [pid, u.sub, raiz],
        );
      }
      return { nuevoId: nuevo, dueno: ped.usu_id };
    });

    this.rt.difundir('orders:changed', { pedId: id, tipo: 'dividido', nuevoId }, dueno);
    return { pedIdOriginal: id, pedIdNuevo: nuevoId };
  }

  // ── Anular (03 §5.5) ───────────────────────────────────────────────────────

  async anular(id: string, dto: AnularDto, u: AuthUser): Promise<{ ok: true }> {
    const dueno = await this.db.tx(async (tx) => {
      const ped = await tx.one<{ ped_estado: string; usu_id: string | null }>('SELECT ped_estado, usu_id FROM pedidos WHERE ped_id = $1 FOR UPDATE', [id]);
      if (!ped) throw new NotFoundException('Pedido no encontrado.');
      if (ped.ped_estado === 'cobrado') throw new ConflictException('No se puede anular un pedido ya cobrado.');
      if (ped.ped_estado === 'anulado') throw new ConflictException('El pedido ya está anulado.');
      await this.bloquearProductos(tx, [], [id]);
      await tx.exec(SQL_REPONER_STOCK, [[id]]);
      await tx.exec(
        `UPDATE pedidos SET ped_estado = 'anulado', ped_anulado_en = now(), ped_anulado_por = $1, ped_motivo_anulacion = $2 WHERE ped_id = $3`,
        [u.sub, dto.motivo ?? null, id],
      );
      return ped.usu_id;
    });
    this.rt.difundir('orders:changed', { pedId: id, tipo: 'anulado' }, dueno);
    this.rt.difundir('stock:changed', { pedId: id });
    return { ok: true };
  }

  // ── Nota de venta por correo (03 §5.6) ─────────────────────────────────────

  async enviarNota(id: string, dto: EmailReceiptDto, u: AuthUser, ip?: string): Promise<{ ok: true }> {
    // Solo pedidos cobrados; el número de nota sale de su factura, no del cliente
    const fact = await this.db.one<{ ped_estado: string; fact_numero: string | null }>(
      `SELECT p.ped_estado, f.fact_numero FROM pedidos p
         LEFT JOIN LATERAL (SELECT fact_numero FROM facturas WHERE ped_id = p.ped_id ORDER BY fact_fecha DESC LIMIT 1) f ON true
        WHERE p.ped_id = $1`,
      [id],
    );
    if (!fact) throw new NotFoundException('Pedido no encontrado.');
    if (fact.ped_estado !== 'cobrado' || !fact.fact_numero) throw new ConflictException('Solo se puede enviar la nota de un pedido cobrado.');
    if (!htmlNotaSegura(dto.html)) {
      throw new BadRequestException('html: la nota no puede incluir enlaces, imágenes, scripts ni formularios.');
    }
    const numNota = numeroNota(fact.fact_numero);
    // La nota debe ser la de este pedido (su número sale de la factura): no un texto cualquiera
    if (!dto.html.includes(numNota)) throw new BadRequestException(`html: la nota no corresponde a este pedido (${numNota}).`);
    try {
      await this.email.enviarNotaVenta(dto.email, dto.html, numNota);
    } catch (e) {
      throw new BadGatewayException((e as Error).message);
    }
    await this.bitacora.registrar(u.sub, ACCIONES.EMAIL_NOTA, 'pedidos', id, { email: dto.email, numNota }, ip);
    return { ok: true };
  }

  // ── Ayudantes (siempre con el `tx` de la transacción) ───────────────────────

  /** Bloquea el pedido (FOR UPDATE) y devuelve lo necesario para validar; 404 si no existe. */
  private async bloquear(tx: Sql, id: string): Promise<PedidoBloqueado> {
    const ped = await tx.one<PedidoBloqueado>(
      'SELECT ped_id, ped_estado, usu_id, mes_id, ped_para_llevar, ped_nombre_invitado FROM pedidos WHERE ped_id = $1 FOR UPDATE',
      [id],
    );
    if (!ped) throw new NotFoundException('Pedido no encontrado.');
    return ped;
  }

  /**
   * El rol `usuario` (cliente) también tiene `pedidos:crear`: sin `pedidos:leer` (personal) solo
   * puede tocar sus propios pedidos.
   */
  private exigirPropio(u: AuthUser, ped: { usu_id: string | null }) {
    if (!tieneScope(u, SCOPES.PEDIDOS_LEER) && ped.usu_id !== u.sub) {
      throw new ForbiddenException('Solo puedes modificar tus propios pedidos.');
    }
  }

  /** Prioridad y despachado son de cocina y del salón: un cliente no puede adelantar su pedido en la cola. */
  private exigirPersonal(u: AuthUser) {
    if (!tieneScope(u, SCOPES.PEDIDOS_LEER)) throw new ForbiddenException('Solo el personal puede cambiar la prioridad o el despacho de un pedido.');
  }

  /** Precios y categorías de los platos (activos) y nombres de las exclusiones. 400 si falta algo. */
  private async cargarCatalogo(tx: Sql, items: ItemPedidoDto[], personal: boolean): Promise<Catalogo> {
    const platIds = [...new Set(items.map((i) => i.plat_id))];
    const filas = await tx.query<PlatoCatalogo>(
      `SELECT p.plat_id, p.plat_nombre, p.plat_precio, c.cat_nombre
         FROM platos p LEFT JOIN categorias c ON c.cat_id = p.cat_id
        WHERE p.plat_id = ANY($1::text[]) AND p.plat_activo`,
      [platIds],
    );
    const platos = new Map(filas.map((f) => [f.plat_id, f]));
    // Las categorías internas («Extra») son solo del personal: para un cliente es como si no existieran
    const faltante = platIds.find((pid) => !platos.has(pid) || (!personal && esCategoriaInterna(platos.get(pid)!.cat_nombre)));
    if (faltante) throw new BadRequestException(`El plato ${faltante} no existe o está inactivo.`);

    const ingIds = [...new Set(items.flatMap((i) => i.exclusiones ?? []))];
    const ingredientes = new Map<string, string>();
    const descuentos = new Map<string, number>();
    if (ingIds.length) {
      const ings = await tx.query<{ ing_id: string; ing_nombre: string }>(
        'SELECT ing_id, ing_nombre FROM ingredientes WHERE ing_id = ANY($1::text[])',
        [ingIds],
      );
      for (const i of ings) ingredientes.set(i.ing_id, i.ing_nombre);
      const sinIng = ingIds.find((iid) => !ingredientes.has(iid));
      if (sinIng) throw new BadRequestException(`El ingrediente ${sinIng} no existe.`);
      // Solo se puede quitar lo que el plato lleva (si no, se podría pedir «sin sopa» en cualquier plato y bajar su precio)
      const propios = await tx.query<{ plat_id: string; ing_id: string; pi_descuento: string | null }>(
        'SELECT plat_id, ing_id, pi_descuento FROM plato_ingredientes WHERE plat_id = ANY($1::text[]) AND ing_id = ANY($2::text[])',
        [platIds, ingIds],
      );
      const pares = new Set(propios.map((r) => `${r.plat_id}|${r.ing_id}`));
      for (const r of propios) descuentos.set(`${r.plat_id}|${r.ing_id}`, Number(r.pi_descuento) || 0);
      for (const item of items) {
        const ajeno = (item.exclusiones ?? []).find((iid) => !pares.has(`${item.plat_id}|${iid}`));
        if (ajeno) {
          throw new BadRequestException(
            `«${ingredientes.get(ajeno)}» no es parte de ${platos.get(item.plat_id)!.plat_nombre}. Quita el plato de tu orden y vuelve a agregarlo.`,
          );
        }
      }
    }
    return { platos, ingredientes, descuentos };
  }

  /** Bloquea en orden de plat_id los productos de `platIds` y de las líneas de `pedIds` (ver SQL_BLOQUEAR_PRODUCTOS). */
  private async bloquearProductos(tx: Sql, platIds: string[], pedIds: string[]): Promise<void> {
    if (!platIds.length && !pedIds.length) return;
    await tx.query(SQL_BLOQUEAR_PRODUCTOS, [[...new Set(platIds)], pedIds]);
  }

  /** D4: bloquea las filas de `productos`, valida contra la suma por plato y descuenta. */
  private async validarYDescontarStock(tx: Sql, items: ItemPedidoDto[], cat: Catalogo): Promise<void> {
    const cantidades = cantidadesPorPlato(items);
    const ids = [...cantidades.keys()].sort();
    const productos = await tx.query<{ plat_id: string; prod_stock: number; prod_disponible: boolean }>(
      'SELECT plat_id, prod_stock, prod_disponible FROM productos WHERE plat_id = ANY($1::text[]) ORDER BY plat_id FOR UPDATE',
      [ids],
    );
    const nombres = new Map([...cat.platos.values()].map((p) => [p.plat_id, p.plat_nombre]));
    const error = faltanteDeStock(cantidades, productos, nombres);
    if (error) throw new ConflictException(error);
    if (productos.length) {
      const conFila = productos.map((p) => p.plat_id);
      await tx.exec(SQL_DESCONTAR_STOCK, [conFila, conFila.map((pid) => cantidades.get(pid) ?? 0)]);
    }
  }

  /** Inserta las líneas con precio del servidor (regla de la sopa y descuento por ingrediente quitado) y sus exclusiones/opciones. */
  private async insertarLineas(tx: Sql, pedId: string, items: ItemPedidoDto[], paraLlevarPedido: boolean, cat: Catalogo): Promise<void> {
    for (const item of items) {
      const plato = cat.platos.get(item.plat_id)!;
      const exclIds = [...new Set(item.exclusiones ?? [])];
      const paraLlevar = paraLlevarPedido || !!item.para_llevar;
      const precio = precioLinea(
        { precio: Number(plato.plat_precio), categoria: plato.cat_nombre },
        exclIds.map((iid) => ({ id: iid, nombre: cat.ingredientes.get(iid), descuento: cat.descuentos.get(`${item.plat_id}|${iid}`) ?? 0 })),
        paraLlevar,
      );
      const detpedId = await genId(tx, 'seq_detped', 'detped');
      await tx.exec(
        `INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [detpedId, pedId, item.plat_id, item.cantidad, precio, subtotalLinea(item.cantidad, precio), paraLlevar],
      );
      if (exclIds.length) {
        await tx.exec(
          `INSERT INTO det_exclusiones (excl_id, detped_id, ing_id)
           SELECT gen_prefijo('seq_excl','excl'), $1, x FROM unnest($2::text[]) AS x
           ON CONFLICT DO NOTHING`,
          [detpedId, exclIds],
        );
      }
      const opciones = (item.opciones ?? []).filter((o) => o.grupo_nombre && o.opcion_nombre);
      if (opciones.length) {
        await tx.exec(
          `INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre)
           SELECT $1, g, gn, o, onm FROM unnest($2::uuid[], $3::text[], $4::uuid[], $5::text[]) AS t(g, gn, o, onm)`,
          [
            detpedId,
            opciones.map((o) => o.grupo_id ?? null),
            opciones.map((o) => o.grupo_nombre),
            opciones.map((o) => o.opcion_id ?? null),
            opciones.map((o) => o.opcion_nombre),
          ],
        );
      }
    }
  }

  /** Borra líneas por detped_id (primero exclusiones y opciones). */
  private async borrarLineas(tx: Sql, detpedIds: string[]): Promise<void> {
    if (!detpedIds.length) return;
    await tx.exec('DELETE FROM det_exclusiones WHERE detped_id = ANY($1::text[])', [detpedIds]);
    await tx.exec('DELETE FROM det_opciones_elegidas WHERE detped_id = ANY($1::text[])', [detpedIds]);
    await tx.exec('DELETE FROM detalle_pedidos WHERE detped_id = ANY($1::text[])', [detpedIds]);
  }

  /** Repone stock y borra pedidos pendientes completos (reemplazo al crear y lista vacía en §17.8). */
  private async eliminarPedidos(tx: Sql, pedIds: string[]): Promise<void> {
    await this.bloquearProductos(tx, [], pedIds);
    await tx.exec(SQL_REPONER_STOCK, [pedIds]);
    const lineas = await tx.query<{ detped_id: string }>('SELECT detped_id FROM detalle_pedidos WHERE ped_id = ANY($1::text[])', [pedIds]);
    await this.borrarLineas(
      tx,
      lineas.map((l) => l.detped_id),
    );
    await tx.exec(`DELETE FROM pedidos WHERE ped_id = ANY($1::text[]) AND ped_estado = 'pendiente'`, [pedIds]);
  }

  private async recalcularTotales(tx: Sql, pedId: string): Promise<{ ped_subtotal: string; ped_total: string }> {
    const r = await tx.one<{ ped_subtotal: string; ped_total: string }>(SQL_RECALCULAR, [pedId]);
    return r ?? { ped_subtotal: '0.00', ped_total: '0.00' };
  }
}
