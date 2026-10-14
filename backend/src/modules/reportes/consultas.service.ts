import { Injectable } from '@nestjs/common';
import { DbService } from '../../common/db/db.service';
import { clasificarLinea } from '../pedidos/reglas/reglas-pedido';

/** Fila cruda de una línea de detalle cobrada (05 §9.3). */
export interface LineaConsulta {
  detped_id: string;
  cantidad: number;
  valor: string;
  precio_linea: string;
  producto: string;
  precio_catalogo: string | null;
  categoria: string;
  exclusiones: string[];
}

/** Fila clasificada que recibe el frontend (05 §9.4). */
export interface FilaConsulta {
  producto: string;
  categoria: string;
  tipo: 'Almuerzo' | 'Segundo' | null;
  precio: number;
  cantidad: number;
  valor: number;
}

/** Una fila por línea de detalle de pedidos cobrados con `ped_fecha` en el rango (05 §9.3, literal). */
const SQL_CONSULTAS = `
  SELECT d.detped_id,
         d.detped_cantidad          AS cantidad,
         d.detped_subtotal          AS valor,
         d.detped_precio_unit       AS precio_linea,
         pl.plat_nombre             AS producto,
         pl.plat_precio             AS precio_catalogo,
         COALESCE(c.cat_nombre, 'Sin categoría') AS categoria,
         COALESCE(array_agg(i.ing_nombre) FILTER (WHERE i.ing_nombre IS NOT NULL), '{}') AS exclusiones
  FROM pedidos p
  JOIN detalle_pedidos d      ON d.ped_id = p.ped_id
  JOIN platos pl              ON pl.plat_id = d.plat_id
  LEFT JOIN categorias c      ON c.cat_id = pl.cat_id
  LEFT JOIN det_exclusiones e ON e.detped_id = d.detped_id
  LEFT JOIN ingredientes i    ON i.ing_id = e.ing_id
  WHERE p.ped_estado = 'cobrado'
    AND p.ped_fecha BETWEEN $1 AND $2
  GROUP BY d.detped_id, pl.plat_nombre, pl.plat_precio, c.cat_nombre
  ORDER BY d.detped_id`;

/**
 * Clasifica las líneas con las reglas compartidas del pedido: `tipo` Almuerzo/Segundo solo en la
 * categoría 'Almuerzos'; `precio` = precio de CATÁLOGO (`plat_precio`) con el descuento fijo de la
 * sopa para un segundo (nunca un promedio ni lo cobrado); `valor` = lo realmente cobrado.
 * Omite líneas sin nombre de producto (igual que el estático).
 */
export function clasificarConsultas(lineas: LineaConsulta[]): FilaConsulta[] {
  return lineas
    .filter((l) => !!l.producto)
    .map((l) => {
      const f = clasificarLinea({
        producto: l.producto,
        categoria: l.categoria,
        exclusiones: l.exclusiones ?? [],
        precio_catalogo: l.precio_catalogo,
        precio_linea: l.precio_linea,
        cantidad: l.cantidad,
        valor: l.valor,
      });
      return { ...f, categoria: f.categoria ?? 'Sin categoría' };
    });
}

@Injectable()
export class ConsultasService {
  constructor(private readonly db: DbService) {}

  async consultar(desde: string, hasta: string): Promise<FilaConsulta[]> {
    const lineas = await this.db.query<LineaConsulta>(SQL_CONSULTAS, [desde, hasta]);
    return clasificarConsultas(lineas);
  }
}
