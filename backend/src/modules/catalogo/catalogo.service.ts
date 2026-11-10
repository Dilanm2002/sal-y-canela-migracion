import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { esCategoriaInterna } from '../pedidos/reglas/reglas-pedido';
import { DbService, HOY_EC, Params, Sql } from '../../common/db/db.service';
import { titleCase } from '../../common/utils/transform';
import { RealtimeService } from '../realtime/realtime.service';
import {
  codigoPlato,
  COLOR_CATEGORIA_DEFAULT,
  GrupoOpcionesEntrada,
  gruposValidos,
  mismoNombre,
  nombresUnicos,
  STOCK_INICIAL_DEFAULT,
} from './catalogo.reglas';
import { ActualizarPlatoDto, AjustarStockDto, CrearCategoriaDto, CrearPlatoDto } from './dto/catalogo.dto';

/**
 * GET /platos ampliado (03 §17.4): una sola consulta con stock, ingredientes y grupos de opciones.
 * `grupo_orden` y `opcion_orden` existen en el esquema (verificado en staging). Se agrega
 * `plat_created_at` (el frontend lo usa para el distintivo "Nuevo", 05 §3.1).
 * Lleva `%WHERE%`: se reemplaza por el filtro de cada uso (listado o un plato).
 */
const SELECT_PLATOS = `
SELECT p.plat_id, p.cat_id, c.cat_nombre, c.cat_color, p.plat_nombre, p.plat_descripcion, p.plat_precio, p.plat_imagen,
       p.plat_tag, p.plat_codigo, p.plat_destacado, p.plat_activo, p.plat_permite_excluir, p.plat_created_at,
       COALESCE(pr.prod_stock, 0) AS stock, COALESCE(pr.prod_disponible, true) AS disponible,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('ing_id', i.ing_id, 'ing_nombre', i.ing_nombre, 'pi_descuento', pi.pi_descuento) ORDER BY i.ing_nombre)
                   FROM plato_ingredientes pi JOIN ingredientes i ON i.ing_id = pi.ing_id
                  WHERE pi.plat_id = p.plat_id), '[]'::jsonb) AS ingredientes,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo_id', g.grupo_id, 'grupo_nombre', g.grupo_nombre,
                   'opciones', COALESCE((SELECT jsonb_agg(jsonb_build_object('opcion_id', o.opcion_id, 'opcion_nombre', o.opcion_nombre) ORDER BY o.opcion_orden)
                                          FROM grupo_opciones o WHERE o.grupo_id = g.grupo_id), '[]'::jsonb)) ORDER BY g.grupo_orden)
                   FROM plato_grupos_opciones g WHERE g.plat_id = p.plat_id), '[]'::jsonb) AS grupos_opciones
FROM platos p
LEFT JOIN categorias c ON c.cat_id = p.cat_id
LEFT JOIN productos pr ON pr.plat_id = p.plat_id
%WHERE%`;

const SQL_PLATOS = SELECT_PLATOS.replace('%WHERE%', 'WHERE ($1::boolean OR p.plat_activo)\nORDER BY c.cat_nombre, p.plat_nombre');
const SQL_PLATO = SELECT_PLATOS.replace('%WHERE%', 'WHERE p.plat_id = $1');

/** Serializa altas/renombres de platos para que la validación de nombre duplicado no tenga carreras. */
const LOCK_NOMBRES_PLATO = `SELECT pg_advisory_xact_lock(hashtext('salycanela:platos:nombre'))`;
const LOCK_NOMBRES_CATEGORIA = `SELECT pg_advisory_xact_lock(hashtext('salycanela:categorias:nombre'))`;

/** Columnas de `platos` que acepta el PATCH (campo del DTO → columna). */
const COLUMNAS_PLATO: [keyof ActualizarPlatoDto, string][] = [
  ['descripcion', 'plat_descripcion'],
  ['precio', 'plat_precio'],
  ['imagen', 'plat_imagen'],
  ['tag', 'plat_tag'],
  ['destacado', 'plat_destacado'],
  ['permiteExcluir', 'plat_permite_excluir'],
  ['activo', 'plat_activo'],
];

interface Categoria {
  cat_id: string;
  cat_nombre: string;
}

export type PlatoCatalogo = Record<string, unknown> & { plat_id: string; stock: number; disponible: boolean };

@Injectable()
export class CatalogoService {
  constructor(
    private readonly db: DbService,
    private readonly rt: RealtimeService,
  ) {}

  // ── Categorías ──────────────────────────────────────────────────────────

  categorias() {
    return this.db.query('SELECT cat_id, cat_nombre, cat_descripcion, cat_color FROM categorias ORDER BY cat_nombre');
  }

  /** No hay UNIQUE en `cat_nombre`: el duplicado (sin mayúsculas ni tildes) se valida aquí. */
  async crearCategoria(dto: CrearCategoriaDto) {
    return this.db.tx(async (tx) => {
      await tx.exec(LOCK_NOMBRES_CATEGORIA);
      const existentes = await tx.query<Categoria>('SELECT cat_id, cat_nombre FROM categorias');
      if (existentes.some((c) => mismoNombre(c.cat_nombre, dto.nombre))) {
        throw new ConflictException('Ya existe una categoría con ese nombre.');
      }
      return tx.one('INSERT INTO categorias (cat_nombre, cat_color) VALUES ($1, $2) RETURNING *', [
        dto.nombre,
        dto.color ?? COLOR_CATEGORIA_DEFAULT,
      ]);
    });
  }

  // ── Ingredientes ────────────────────────────────────────────────────────

  ingredientes() {
    return this.db.query('SELECT ing_id, ing_nombre, ing_descripcion, ing_es_alergeno FROM ingredientes ORDER BY ing_nombre');
  }

  // ── Mesas ───────────────────────────────────────────────────────────────

  mesas() {
    return this.db.query('SELECT mes_id, mes_numero, mes_capacidad, mes_estado FROM mesas ORDER BY mes_numero');
  }

  /** Números de mesa con al menos un pedido pendiente (05 §4.3). */
  async mesasOcupadas(): Promise<number[]> {
    const filas = await this.db.query<{ mes_numero: number }>(
      // Solo los pendientes de HOY, igual que «Pedidos activos» y el estático: un pendiente olvidado
      // de otro día no deja la mesa ocupada para siempre
      `SELECT DISTINCT m.mes_numero FROM pedidos p JOIN mesas m ON m.mes_id = p.mes_id
        WHERE p.ped_estado = 'pendiente' AND p.ped_fecha >= ${HOY_EC} ORDER BY 1`,
    );
    return filas.map((f) => Number(f.mes_numero));
  }

  async cambiarEstadoMesa(mesId: string, estado: string) {
    const r = await this.db.one('UPDATE mesas SET mes_estado = $1 WHERE mes_id = $2 RETURNING *', [estado, mesId]);
    if (!r) throw new NotFoundException('Mesa no encontrada.');
    return r;
  }

  // ── Platos ──────────────────────────────────────────────────────────────

  /**
   * `?todos=true` (incluye inactivos) solo para quien tiene catalogo:escribir. Las categorías internas
   * («Extra») solo le llegan al personal (pedidos:leer); clientes y visitantes no las ven.
   */
  async platos(todos: boolean | undefined, user?: AuthUser) {
    if (todos && !user?.scope.includes(SCOPES.CATALOGO_ESCRIBIR)) {
      throw new ForbiddenException(`No tienes permisos suficientes (requiere: ${SCOPES.CATALOGO_ESCRIBIR}).`);
    }
    const filas = await this.db.query<PlatoCatalogo>(SQL_PLATOS, [!!todos]);
    const personal = !!user?.scope.includes(SCOPES.PEDIDOS_LEER);
    return personal ? filas : filas.filter((p) => !esCategoriaInterna(p.cat_nombre as string | null));
  }

  ingredientesDePlato(platId: string) {
    return this.db.query(
      `SELECT i.ing_id, i.ing_nombre, pi.pi_descuento
         FROM plato_ingredientes pi JOIN ingredientes i ON i.ing_id = pi.ing_id
        WHERE pi.plat_id = $1 ORDER BY i.ing_nombre`,
      [platId],
    );
  }

  /** POST /platos (03 §17.5): plato + productos + ingredientes + grupos, todo en una transacción. */
  async crearPlato(dto: CrearPlatoDto) {
    const plato = await this.db.tx(async (tx) => {
      const nombre = titleCase(dto.nombre);
      await this.validarNombreLibre(tx, nombre, null);
      const cat = await this.resolverCategoria(tx, dto.catId, dto.categoria);
      const fila = await tx.one<{ plat_id: string }>(
        `INSERT INTO platos (cat_id, plat_nombre, plat_descripcion, plat_precio, plat_imagen, plat_tag,
                             plat_destacado, plat_permite_excluir, plat_activo, plat_codigo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING plat_id`,
        [
          cat?.cat_id ?? null,
          nombre,
          dto.descripcion ?? null,
          dto.precio,
          dto.imagen ?? '',
          dto.tag ?? '',
          dto.destacado ?? false,
          dto.permiteExcluir ?? false,
          dto.activo ?? true,
          codigoPlato(cat?.cat_nombre),
        ],
      );
      const platId = fila!.plat_id;
      const stock = dto.stockInicial ?? STOCK_INICIAL_DEFAULT;
      await tx.exec('INSERT INTO productos (plat_id, prod_stock, prod_disponible) VALUES ($1, $2, $3)', [platId, stock, stock > 0]);
      if (dto.ingredientes) await this.reemplazarIngredientes(tx, platId, dto.ingredientes);
      if (dto.descuentosIngredientes) await this.fijarDescuentos(tx, platId, dto.descuentosIngredientes);
      if (dto.gruposOpciones) await this.reemplazarGrupos(tx, platId, dto.gruposOpciones);
      return (await tx.one<PlatoCatalogo>(SQL_PLATO, [platId]))!;
    });
    this.rt.difundir('products:changed', { platId: plato.plat_id, tipo: 'creado' });
    this.rt.difundir('stock:changed', { platId: plato.plat_id, stock: plato.stock, disponible: plato.disponible });
    return plato;
  }

  /**
   * PATCH /platos/:id: solo cambia lo que llega. `ingredientes` y `gruposOpciones` reemplazan la
   * lista completa (una lista vacía la deja vacía); `stockInicial` fija el stock del plato.
   */
  async actualizarPlato(platId: string, dto: ActualizarPlatoDto) {
    // `null` explícito pasa @IsOptional: en estos campos no hay «vacío» posible (nombre, precio, stock…)
    const nulo = (['nombre', 'precio', 'activo', 'stockInicial', 'destacado', 'permiteExcluir'] as const).find((c) => dto[c] === null);
    if (nulo) throw new BadRequestException(`${nulo} no puede ser null`);
    const r = await this.db.tx(async (tx) => {
      const actual = await tx.one<{ plat_nombre: string; plat_activo: boolean }>('SELECT plat_nombre, plat_activo FROM platos WHERE plat_id = $1 FOR UPDATE', [platId]);
      if (!actual) throw new NotFoundException('Plato no encontrado.');
      // Reactivar un plato eliminado: su nombre no puede chocar con otro plato activo creado después
      const reactivando = dto.activo === true && !actual.plat_activo;
      if (reactivando && dto.nombre === undefined) await this.validarNombreLibre(tx, actual.plat_nombre, platId);

      const p = new Params();
      const sets: string[] = [];
      if (dto.nombre !== undefined) {
        const nombre = titleCase(dto.nombre);
        if (reactivando || !mismoNombre(actual.plat_nombre, nombre)) await this.validarNombreLibre(tx, nombre, platId);
        sets.push(`plat_nombre = ${p.add(nombre)}`);
      }
      if (dto.catId !== undefined || dto.categoria !== undefined) {
        const cat = await this.resolverCategoria(tx, dto.catId, dto.categoria);
        sets.push(`cat_id = ${p.add(cat?.cat_id ?? null)}`);
      }
      for (const [campo, columna] of COLUMNAS_PLATO) {
        const v = dto[campo];
        if (v !== undefined) sets.push(`${columna} = ${p.add(campo === 'imagen' || campo === 'tag' ? (v ?? '') : v)}`);
      }
      if (sets.length) await tx.exec(`UPDATE platos SET ${sets.join(', ')} WHERE plat_id = ${p.add(platId)}`, p.values);

      let stockCambio = false;
      if (dto.stockInicial !== undefined) {
        await tx.exec(
          `INSERT INTO productos (plat_id, prod_stock, prod_disponible) VALUES ($1, $2, $3)
           ON CONFLICT (plat_id) DO UPDATE SET prod_stock = EXCLUDED.prod_stock, prod_disponible = EXCLUDED.prod_disponible`,
          [platId, dto.stockInicial, dto.stockInicial > 0],
        );
        stockCambio = true;
      }
      if (dto.ingredientes !== undefined) await this.reemplazarIngredientes(tx, platId, dto.ingredientes);
      if (dto.descuentosIngredientes !== undefined) await this.fijarDescuentos(tx, platId, dto.descuentosIngredientes);
      if (dto.gruposOpciones !== undefined) await this.reemplazarGrupos(tx, platId, dto.gruposOpciones);

      const huboCambios = sets.length > 0 || stockCambio || dto.ingredientes !== undefined || dto.descuentosIngredientes !== undefined || dto.gruposOpciones !== undefined;
      return { plato: (await tx.one<PlatoCatalogo>(SQL_PLATO, [platId]))!, huboCambios, stockCambio };
    });
    if (r.huboCambios) this.rt.difundir('products:changed', { platId, tipo: 'actualizado' });
    if (r.stockCambio) this.rt.difundir('stock:changed', { platId, stock: r.plato.stock, disponible: r.plato.disponible });
    return r.plato;
  }

  /** Baja lógica: el historial de pedidos sigue apuntando al plato. */
  async eliminarPlato(platId: string): Promise<void> {
    const r = await this.db.one('UPDATE platos SET plat_activo = false WHERE plat_id = $1 RETURNING plat_id', [platId]);
    if (!r) throw new NotFoundException('Plato no encontrado.');
    this.rt.difundir('products:changed', { platId, tipo: 'eliminado' });
  }

  async ajustarStock(platId: string, dto: AjustarStockDto) {
    const r = await this.db.one<{ prod_stock: number; prod_disponible: boolean }>(
      // Sin «disponible» explícito, la misma regla que la pantalla de Stock y el descuento automático:
      // 0 porciones → no disponible; reponer desde 0 → disponible otra vez; si no, se conserva
      `UPDATE productos SET prod_stock = $1,
              prod_disponible = COALESCE($2, CASE WHEN $1 <= 0 THEN false WHEN prod_stock <= 0 THEN true ELSE prod_disponible END)
        WHERE plat_id = $3 RETURNING *`,
      [dto.stock, dto.disponible ?? null, platId],
    );
    if (!r) throw new NotFoundException('Producto no encontrado (¿el plato tiene fila en productos?).');
    this.rt.difundir('stock:changed', { platId, stock: r.prod_stock, disponible: r.prod_disponible });
    return r;
  }

  // ── Ayudantes (dentro de la tx) ─────────────────────────────────────────

  /** 409 si otro plato activo ya usa ese nombre (comparado sin mayúsculas ni tildes, 05 §3.2.7). */
  private async validarNombreLibre(tx: Sql, nombre: string, excluirId: string | null) {
    await tx.exec(LOCK_NOMBRES_PLATO);
    const otros = await tx.query<{ plat_nombre: string }>(
      'SELECT plat_nombre FROM platos WHERE plat_activo AND plat_id <> $1',
      [excluirId ?? ''],
    );
    if (otros.some((o) => mismoNombre(o.plat_nombre, nombre))) throw new ConflictException('Ya existe un plato con ese nombre.');
  }

  /**
   * `catId` manda; si no, se busca la categoría por nombre (sin mayúsculas ni tildes) y, si no
   * existe, se crea (DEFAULT gen_prefijo('seq_cat','cat')). Sin ninguno de los dos → sin categoría.
   */
  private async resolverCategoria(tx: Sql, catId?: string, categoria?: string): Promise<Categoria | null> {
    if (catId) {
      const c = await tx.one<Categoria>('SELECT cat_id, cat_nombre FROM categorias WHERE cat_id = $1', [catId]);
      if (!c) throw new BadRequestException('La categoría indicada no existe.');
      return c;
    }
    const nombre = categoria?.trim();
    if (!nombre) return null;
    // Mismo candado que crearCategoria: dos altas a la vez no crean la misma categoría dos veces
    await tx.exec(LOCK_NOMBRES_CATEGORIA);
    const todas = await tx.query<Categoria>('SELECT cat_id, cat_nombre FROM categorias ORDER BY cat_id');
    const existente = todas.find((c) => mismoNombre(c.cat_nombre, nombre));
    if (existente) return existente;
    return tx.one<Categoria>('INSERT INTO categorias (cat_nombre) VALUES ($1) RETURNING cat_id, cat_nombre', [titleCase(nombre)]);
  }

  /**
   * Ingredientes por nombre (crea los que faltan). Conserva las filas de `plato_ingredientes` que
   * siguen (y su `pi_descuento`), borra las que ya no están e inserta las nuevas.
   */
  private async reemplazarIngredientes(tx: Sql, platId: string, nombres: string[]) {
    const unicos = nombresUnicos(nombres);
    const ids: string[] = [];
    if (unicos.length) {
      const existentes = await tx.query<{ ing_id: string; clave: string }>(
        `SELECT DISTINCT ON (lower(ing_nombre)) ing_id, lower(ing_nombre) AS clave
           FROM ingredientes WHERE lower(ing_nombre) = ANY($1::text[])
          ORDER BY lower(ing_nombre), ing_id`,
        [unicos.map((n) => n.toLowerCase())],
      );
      const porClave = new Map(existentes.map((e) => [e.clave, e.ing_id]));
      for (const n of unicos) {
        let id = porClave.get(n.toLowerCase());
        if (!id) {
          const nuevo = await tx.one<{ ing_id: string }>('INSERT INTO ingredientes (ing_nombre) VALUES ($1) RETURNING ing_id', [n]);
          id = nuevo!.ing_id;
          porClave.set(n.toLowerCase(), id);
        }
        if (!ids.includes(id)) ids.push(id);
      }
    }
    await tx.exec('DELETE FROM plato_ingredientes WHERE plat_id = $1 AND NOT (ing_id = ANY($2::text[]))', [platId, ids]);
    if (ids.length) {
      await tx.exec(
        `INSERT INTO plato_ingredientes (plat_id, ing_id)
         SELECT $1, x.ing_id FROM unnest($2::text[]) AS x(ing_id)
         ON CONFLICT (plat_id, ing_id) DO NOTHING`,
        [platId, ids],
      );
    }
  }

  /** Descuento al quitar cada ingrediente (por nombre, sin importar mayúsculas); los demás quedan en 0. */
  private async fijarDescuentos(tx: Sql, platId: string, lista: { nombre: string; monto: number }[]) {
    await tx.exec('UPDATE plato_ingredientes SET pi_descuento = 0 WHERE plat_id = $1', [platId]);
    const conMonto = lista.filter((d) => d.nombre?.trim() && Number(d.monto) > 0);
    if (!conMonto.length) return;
    await tx.exec(
      `UPDATE plato_ingredientes pi SET pi_descuento = x.monto
         FROM ingredientes i, unnest($2::text[], $3::numeric[]) AS x(nombre, monto)
        WHERE pi.plat_id = $1 AND i.ing_id = pi.ing_id AND lower(i.ing_nombre) = lower(trim(x.nombre))`,
      [platId, conMonto.map((d) => d.nombre), conMonto.map((d) => Number(d.monto))],
    );
  }

  /** Grupos "elige 1 de N": se borran (cascada a `grupo_opciones`) y se reinsertan en orden. */
  private async reemplazarGrupos(tx: Sql, platId: string, grupos: GrupoOpcionesEntrada[]) {
    await tx.exec('DELETE FROM plato_grupos_opciones WHERE plat_id = $1', [platId]);
    for (const [i, g] of gruposValidos(grupos).entries()) {
      const grupo = await tx.one<{ grupo_id: string }>(
        'INSERT INTO plato_grupos_opciones (plat_id, grupo_nombre, grupo_orden) VALUES ($1, $2, $3) RETURNING grupo_id',
        [platId, g.nombre, i],
      );
      await tx.exec(
        `INSERT INTO grupo_opciones (grupo_id, opcion_nombre, opcion_orden)
         SELECT $1, o.nombre, (o.orden - 1)::int FROM unnest($2::text[]) WITH ORDINALITY AS o(nombre, orden)`,
        [grupo!.grupo_id, g.opciones],
      );
    }
  }
}
