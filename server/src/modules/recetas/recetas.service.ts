import type { FastifyInstance } from 'fastify';
import { exec, many, one, tx } from '../../db/pool.js';

interface Seccion {
  nombre: string;
  orden?: number;
  ingredientes: { nombre: string; unidad?: string; cantidad?: string; orden?: number }[];
}

export class RecetasService {
  constructor(private readonly app: FastifyInstance) {}

  async listar() {
    const recetas = await many<{ rec_id: string; rec_titulo: string }>('SELECT rec_id, rec_titulo FROM recetas ORDER BY rec_titulo');
    const out = [];
    for (const r of recetas) out.push(await this.una(r.rec_id));
    return out;
  }

  async una(recId: string) {
    const receta = await one('SELECT rec_id, rec_titulo FROM recetas WHERE rec_id = $1', [recId]);
    if (!receta) throw this.app.httpErrors.notFound('Receta no encontrada.');
    const secciones = await many('SELECT seccion_id, seccion_nombre, seccion_orden FROM receta_secciones WHERE rec_id = $1 ORDER BY seccion_orden', [recId]);
    for (const s of secciones as any[]) {
      s.ingredientes = await many(
        'SELECT ingrec_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden FROM receta_ingredientes WHERE seccion_id = $1 ORDER BY ingrec_orden',
        [s.seccion_id],
      );
    }
    return { ...receta, secciones };
  }

  async crear(titulo: string, secciones: Seccion[]) {
    if (!titulo?.trim()) throw this.app.httpErrors.badRequest('El título es obligatorio.');
    return tx(async (c) => {
      const { rows } = await c.query('INSERT INTO recetas (rec_titulo) VALUES ($1) RETURNING rec_id', [titulo]);
      const recId = rows[0].rec_id;
      for (const [i, s] of secciones.entries()) {
        const sec = await c.query('INSERT INTO receta_secciones (rec_id, seccion_nombre, seccion_orden) VALUES ($1,$2,$3) RETURNING seccion_id', [recId, s.nombre, s.orden ?? i]);
        const seccionId = sec.rows[0].seccion_id;
        for (const [j, ing] of (s.ingredientes ?? []).entries()) {
          await c.query(
            'INSERT INTO receta_ingredientes (rec_id, seccion_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden) VALUES ($1,$2,$3,$4,$5,$6)',
            [recId, seccionId, ing.nombre, ing.unidad ?? null, ing.cantidad ?? null, ing.orden ?? j],
          );
        }
      }
      return recId;
    }).then((recId) => this.una(recId));
  }

  async eliminar(recId: string) {
    await exec('DELETE FROM recetas WHERE rec_id = $1', [recId]); // CASCADE borra secciones/ingredientes
  }
}
