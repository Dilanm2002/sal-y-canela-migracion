import type { FastifyInstance } from 'fastify';
import { exec, many, one } from '../../db/pool.js';
import { difundir } from '../../realtime/hub.js';

export class CatalogoService {
  constructor(private readonly app: FastifyInstance) {}

  // ── Categorías ──────────────────────────────────────────────────────────
  categorias() {
    return many('SELECT cat_id, cat_nombre, cat_descripcion, cat_color FROM categorias ORDER BY cat_nombre');
  }

  async crearCategoria(nombre: string, color?: string) {
    const id = await genId('seq_cat', 'cat');
    await exec('INSERT INTO categorias (cat_id, cat_nombre, cat_color) VALUES ($1,$2,$3)', [id, nombre, color ?? '#7A5640']);
    return one('SELECT * FROM categorias WHERE cat_id = $1', [id]);
  }

  // ── Ingredientes ────────────────────────────────────────────────────────
  ingredientes() {
    return many('SELECT ing_id, ing_nombre, ing_descripcion, ing_es_alergeno FROM ingredientes ORDER BY ing_nombre');
  }

  // ── Mesas ───────────────────────────────────────────────────────────────
  mesas() {
    return many('SELECT mes_id, mes_numero, mes_capacidad, mes_estado FROM mesas ORDER BY mes_numero');
  }

  async cambiarEstadoMesa(mesId: string, estado: string) {
    if (!['libre', 'ocupada', 'reservada'].includes(estado)) throw this.app.httpErrors.badRequest('Estado de mesa no válido.');
    const r = await one('UPDATE mesas SET mes_estado = $1 WHERE mes_id = $2 RETURNING *', [estado, mesId]);
    if (!r) throw this.app.httpErrors.notFound('Mesa no encontrada.');
    return r;
  }

  // ── Platos (catálogo vendible, con stock) ──────────────────────────────
  platos() {
    return many(
      `SELECT p.plat_id, p.cat_id, c.cat_nombre, p.plat_nombre, p.plat_descripcion, p.plat_precio, p.plat_imagen,
              p.plat_tag, p.plat_destacado, p.plat_activo, p.plat_permite_excluir,
              COALESCE(pr.prod_stock, 0) AS stock, COALESCE(pr.prod_disponible, true) AS disponible
       FROM platos p
       LEFT JOIN categorias c ON c.cat_id = p.cat_id
       LEFT JOIN productos pr ON pr.plat_id = p.plat_id
       WHERE p.plat_activo
       ORDER BY c.cat_nombre, p.plat_nombre`,
    );
  }

  async ingredientesDePlato(platId: string) {
    return many(
      `SELECT i.ing_id, i.ing_nombre, pi.pi_descuento
       FROM plato_ingredientes pi JOIN ingredientes i ON i.ing_id = pi.ing_id
       WHERE pi.plat_id = $1 ORDER BY i.ing_nombre`,
      [platId],
    );
  }

  async crearPlato(dto: {
    catId?: string; nombre: string; descripcion?: string; precio: number; imagen?: string;
    tag?: string; destacado?: boolean; permiteExcluir?: boolean; stockInicial?: number;
  }) {
    if (!dto.nombre?.trim() || !(dto.precio >= 0)) throw this.app.httpErrors.badRequest('Nombre y precio son obligatorios.');
    const platId = await genId('seq_plat', 'plat');
    await exec(
      `INSERT INTO platos (plat_id, cat_id, plat_nombre, plat_descripcion, plat_precio, plat_imagen, plat_tag, plat_destacado, plat_permite_excluir)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [platId, dto.catId ?? null, dto.nombre, dto.descripcion ?? null, dto.precio, dto.imagen ?? '', dto.tag ?? '', dto.destacado ?? false, dto.permiteExcluir ?? false],
    );
    const prodId = await genId('seq_prod', 'prod');
    await exec('INSERT INTO productos (prod_id, plat_id, prod_stock) VALUES ($1,$2,$3)', [prodId, platId, dto.stockInicial ?? 0]);
    difundir('products:changed', { platId, tipo: 'creado' });
    return one('SELECT * FROM platos WHERE plat_id = $1', [platId]);
  }

  async actualizarPlato(platId: string, dto: Partial<{ nombre: string; descripcion: string; precio: number; imagen: string; tag: string; destacado: boolean; activo: boolean; permiteExcluir: boolean }>) {
    const sets: string[] = [];
    const vals: any[] = [];
    const push = (col: string, v: any) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if (dto.nombre !== undefined) push('plat_nombre', dto.nombre);
    if (dto.descripcion !== undefined) push('plat_descripcion', dto.descripcion);
    if (dto.precio !== undefined) push('plat_precio', dto.precio);
    if (dto.imagen !== undefined) push('plat_imagen', dto.imagen);
    if (dto.tag !== undefined) push('plat_tag', dto.tag);
    if (dto.destacado !== undefined) push('plat_destacado', dto.destacado);
    if (dto.activo !== undefined) push('plat_activo', dto.activo);
    if (dto.permiteExcluir !== undefined) push('plat_permite_excluir', dto.permiteExcluir);
    if (!sets.length) return one('SELECT * FROM platos WHERE plat_id = $1', [platId]);
    vals.push(platId);
    const r = await one(`UPDATE platos SET ${sets.join(', ')} WHERE plat_id = $${vals.length} RETURNING *`, vals);
    if (!r) throw this.app.httpErrors.notFound('Plato no encontrado.');
    difundir('products:changed', { platId, tipo: 'actualizado' });
    return r;
  }

  /** Baja lógica (igual que hoy: plat_activo=false, no se borra por el historial de pedidos que lo referencia). */
  async eliminarPlato(platId: string) {
    const r = await one('UPDATE platos SET plat_activo = false WHERE plat_id = $1 RETURNING plat_id', [platId]);
    if (!r) throw this.app.httpErrors.notFound('Plato no encontrado.');
  }

  async ajustarStock(platId: string, stock: number, disponible?: boolean) {
    const r = await one(
      `UPDATE productos SET prod_stock = $1, prod_disponible = COALESCE($2, prod_disponible) WHERE plat_id = $3 RETURNING *`,
      [stock, disponible ?? null, platId],
    );
    if (!r) throw this.app.httpErrors.notFound('Producto no encontrado (¿el plato tiene fila en productos?).');
    difundir('stock:changed', { platId, stock, disponible });
    return r;
  }

  // ── Menú del día ────────────────────────────────────────────────────────
  menuDia(fecha: string) {
    return one('SELECT * FROM menu_dia WHERE mendia_fecha = $1', [fecha]);
  }

  async guardarMenuDia(fecha: string, dto: Record<string, string | null>) {
    await exec(
      `INSERT INTO menu_dia (mendia_fecha, mendia_sopa_texto, mendia_plato_fuerte_texto, mendia_ensalada_texto, mendia_jugo_texto)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (mendia_fecha) DO UPDATE SET
         mendia_sopa_texto=EXCLUDED.mendia_sopa_texto, mendia_plato_fuerte_texto=EXCLUDED.mendia_plato_fuerte_texto,
         mendia_ensalada_texto=EXCLUDED.mendia_ensalada_texto, mendia_jugo_texto=EXCLUDED.mendia_jugo_texto`,
      [fecha, dto.sopa ?? null, dto.platoFuerte ?? null, dto.ensalada ?? null, dto.jugo ?? null],
    );
    return this.menuDia(fecha);
  }
}

async function genId(seq: string, prefijo: string): Promise<string> {
  const r = await one<{ gen_prefijo: string }>(`SELECT gen_prefijo($1,$2)`, [seq, prefijo]);
  return r!.gen_prefijo;
}
