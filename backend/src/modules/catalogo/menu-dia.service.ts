import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../../common/db/db.service';
import { hoyEc } from '../../common/utils/fechas';
import { RealtimeService } from '../realtime/realtime.service';
import { diasEntre, resolverCampoMenu } from './catalogo.reglas';
import { menuEditable } from './multas-menu.reglas';
import { GuardarMenuDiaDto, MenuDiaQueryDto } from './dto/menu-dia.dto';

/** Rango máximo de GET /menu-dia?desde&hasta (el registro del admin pide un mes a la vez). */
export const MAX_DIAS_RANGO_MENU = 366;

/**
 * Fila de `menu_dia` + el nombre a mostrar de cada campo: `COALESCE(texto, nombre actual del plato)`
 * (03 §17.2, 05 §11). Lleva `%WHERE%`.
 */
const SELECT_MENU = `
SELECT m.*,
       COALESCE(m.mendia_sopa_texto, ps.plat_nombre)          AS sopa_nombre,
       COALESCE(m.mendia_plato_fuerte_texto, pf.plat_nombre)  AS plato_fuerte_nombre,
       COALESCE(m.mendia_ensalada_texto, pe.plat_nombre)      AS ensalada_nombre,
       COALESCE(m.mendia_jugo_texto, pj.plat_nombre)          AS jugo_nombre
FROM menu_dia m
LEFT JOIN platos ps ON ps.plat_id = m.mendia_sopa_id
LEFT JOIN platos pf ON pf.plat_id = m.mendia_plato_fuerte_id
LEFT JOIN platos pe ON pe.plat_id = m.mendia_ensalada_id
LEFT JOIN platos pj ON pj.plat_id = m.mendia_jugo_id
%WHERE%`;

const SQL_MENU_FECHA = SELECT_MENU.replace('%WHERE%', 'WHERE m.mendia_fecha = $1');
const SQL_MENU_RANGO = SELECT_MENU.replace('%WHERE%', 'WHERE m.mendia_fecha BETWEEN $1 AND $2 ORDER BY m.mendia_fecha');

@Injectable()
export class MenuDiaService {
  constructor(
    private readonly db: DbService,
    private readonly rt: RealtimeService,
  ) {}

  /** `?desde&hasta` → lista; `?fecha` (o nada = hoy en Ecuador) → la fila o null. */
  async consultar(q: MenuDiaQueryDto): Promise<Record<string, unknown> | Record<string, unknown>[] | null> {
    if (q.desde || q.hasta) {
      if (!q.desde || !q.hasta) throw new BadRequestException('desde y hasta deben enviarse juntos.');
      const dias = diasEntre(q.desde, q.hasta);
      if (dias < 0) throw new BadRequestException('desde no puede ser posterior a hasta.');
      if (dias > MAX_DIAS_RANGO_MENU) throw new BadRequestException(`El rango no puede superar ${MAX_DIAS_RANGO_MENU} días.`);
      return this.db.query<Record<string, unknown>>(SQL_MENU_RANGO, [q.desde, q.hasta]);
    }
    return this.porFecha(q.fecha ?? hoyEc());
  }

  porFecha(fecha: string) {
    return this.db.one<Record<string, unknown>>(SQL_MENU_FECHA, [fecha]);
  }

  /** PUT /menu-dia (03 §17.6): upsert por fecha de las 8 columnas. */
  async guardar(dto: GuardarMenuDiaDto) {
    // Gracia hasta el siguiente día hábil (multas-menu.reglas.ts): el de ayer, o el del viernes un lunes, todavía se puede
    if (!menuEditable(dto.fecha, hoyEc())) throw new ConflictException('No se puede modificar el menú de un día pasado.');
    const valores = [dto.sopa, dto.platoFuerte, dto.ensalada, dto.jugo];
    if (valores.every((v) => !v?.trim())) throw new BadRequestException('Completa al menos un campo del menú.');

    const activos = await this.db.query<{ plat_id: string; plat_nombre: string }>(
      'SELECT plat_id, plat_nombre FROM platos WHERE plat_activo ORDER BY plat_id',
    );
    const [sopa, fuerte, ensalada, jugo] = valores.map((v) => resolverCampoMenu(v, activos));
    await this.db.exec(
      `INSERT INTO menu_dia (mendia_fecha,
                             mendia_sopa_id, mendia_sopa_texto,
                             mendia_plato_fuerte_id, mendia_plato_fuerte_texto,
                             mendia_ensalada_id, mendia_ensalada_texto,
                             mendia_jugo_id, mendia_jugo_texto)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (mendia_fecha) DO UPDATE SET
         mendia_sopa_id = EXCLUDED.mendia_sopa_id, mendia_sopa_texto = EXCLUDED.mendia_sopa_texto,
         mendia_plato_fuerte_id = EXCLUDED.mendia_plato_fuerte_id, mendia_plato_fuerte_texto = EXCLUDED.mendia_plato_fuerte_texto,
         mendia_ensalada_id = EXCLUDED.mendia_ensalada_id, mendia_ensalada_texto = EXCLUDED.mendia_ensalada_texto,
         mendia_jugo_id = EXCLUDED.mendia_jugo_id, mendia_jugo_texto = EXCLUDED.mendia_jugo_texto`,
      [dto.fecha, sopa.id, sopa.texto, fuerte.id, fuerte.texto, ensalada.id, ensalada.texto, jugo.id, jugo.texto],
    );
    this.rt.difundir('menu:changed', { fecha: dto.fecha });
    return this.porFecha(dto.fecha);
  }

  /** DELETE /menu-dia/:fecha: solo hoy o fechas futuras. */
  async eliminar(fecha: string): Promise<void> {
    if (fecha < hoyEc()) throw new ConflictException('No se puede eliminar el menú de un día pasado.');
    const n = await this.db.exec('DELETE FROM menu_dia WHERE mendia_fecha = $1', [fecha]);
    if (!n) throw new NotFoundException('No hay un menú registrado para esa fecha.');
    this.rt.difundir('menu:changed', { fecha });
  }
}
