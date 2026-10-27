import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length, MaxLength, Min, ValidateNested } from 'class-validator';
import { Scopes, ScopesAny } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { SCOPES } from '../../common/auth/scopes';
import { DbService, Sql } from '../../common/db/db.service';
import { trim, vacioAUndefined } from '../../common/utils/transform';

/**
 * Módulo pequeño (todo en un archivo): recetas internas de cocina (03 §13 + 17.2).
 * Leer: empleados:leer o pedidos:gestionar (el cocinero también). Crear/eliminar: admin:full.
 */

// ─── DTO ──────────────────────────────────────────────────────────────────

/** `ingrec_cantidad` es texto libre en producción ('250g', '2,50'): un número se guarda como texto. */
const aTexto = ({ value }: { value: unknown }): unknown =>
  typeof value === 'number' ? String(value) : vacioAUndefined({ value } as Parameters<typeof vacioAUndefined>[0]);

export class IngredienteRecetaDto {
  @ApiProperty({ example: 'Arroz' })
  @Transform(trim)
  @IsString({ message: 'nombre del ingrediente es obligatorio' })
  @Length(1, 120, { message: 'nombre del ingrediente debe tener entre 1 y 120 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 'g' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'unidad debe ser texto' })
  @MaxLength(30, { message: 'unidad no puede superar 30 caracteres' })
  unidad?: string;

  @ApiPropertyOptional({ example: '250', description: 'Texto libre (250, 2,50, al gusto)' })
  @IsOptional()
  @Transform(aTexto)
  @IsString({ message: 'cantidad debe ser texto o número' })
  @MaxLength(30, { message: 'cantidad no puede superar 30 caracteres' })
  cantidad?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'orden debe ser un entero' })
  @Min(0, { message: 'orden no puede ser negativo' })
  orden?: number;
}

export class SeccionRecetaDto {
  @ApiProperty({ example: 'Base' })
  @Transform(trim)
  @IsString({ message: 'nombre de la sección es obligatorio' })
  @Length(1, 120, { message: 'nombre de la sección debe tener entre 1 y 120 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'orden debe ser un entero' })
  @Min(0, { message: 'orden no puede ser negativo' })
  orden?: number;

  @ApiPropertyOptional({ type: [IngredienteRecetaDto] })
  @IsOptional()
  @IsArray({ message: 'ingredientes debe ser una lista' })
  @ArrayMaxSize(200, { message: 'ingredientes no puede tener más de 200 elementos' })
  @ValidateNested({ each: true })
  @Type(() => IngredienteRecetaDto)
  ingredientes?: IngredienteRecetaDto[];
}

export class CrearRecetaDto {
  @ApiProperty({ example: 'Seco de pollo' })
  @Transform(trim)
  @IsString({ message: 'titulo es obligatorio' })
  @Length(1, 150, { message: 'titulo es obligatorio (máximo 150 caracteres)' })
  titulo: string;

  @ApiPropertyOptional({ type: [SeccionRecetaDto] })
  @IsOptional()
  @IsArray({ message: 'secciones debe ser una lista' })
  @ArrayMaxSize(50, { message: 'secciones no puede tener más de 50 elementos' })
  @ValidateNested({ each: true })
  @Type(() => SeccionRecetaDto)
  secciones?: SeccionRecetaDto[];
}

// ─── Forma de respuesta (03 §13) ──────────────────────────────────────────

export interface RecetaFila {
  rec_id: string;
  rec_titulo: string;
}
export interface SeccionFila {
  seccion_id: string;
  rec_id: string;
  seccion_nombre: string;
  seccion_orden: number;
}
export interface IngredienteFila {
  ingrec_id: string;
  rec_id?: string;
  seccion_id: string | null;
  ingrec_nombre: string;
  ingrec_unidad: string | null;
  ingrec_cantidad: string | null;
  ingrec_orden: number;
}
export interface Receta extends RecetaFila {
  secciones: {
    seccion_id: string;
    seccion_nombre: string;
    seccion_orden: number;
    ingredientes: Omit<IngredienteFila, 'seccion_id'>[];
  }[];
}

/**
 * Arma recetas completas a partir de tres consultas planas (sustituye el N+1 del legacy).
 * Respeta el orden de entrada de cada lista (vienen ordenadas por SQL).
 */
export function armarRecetas(recetas: RecetaFila[], secciones: SeccionFila[], ingredientes: IngredienteFila[]): Receta[] {
  const porSeccion = new Map<string, Receta['secciones'][number]['ingredientes']>();
  // Datos antiguos: ingredientes sin sección. Van a una sección «Ingredientes» al inicio de su receta
  const sinSeccion = new Map<string, Receta['secciones'][number]['ingredientes']>();
  for (const i of ingredientes) {
    if (!i.seccion_id) {
      if (!i.rec_id) continue;
      const l = sinSeccion.get(i.rec_id) ?? [];
      l.push({ ingrec_id: i.ingrec_id, ingrec_nombre: i.ingrec_nombre, ingrec_unidad: i.ingrec_unidad, ingrec_cantidad: i.ingrec_cantidad, ingrec_orden: i.ingrec_orden });
      sinSeccion.set(i.rec_id, l);
      continue;
    }
    const lista = porSeccion.get(i.seccion_id) ?? [];
    lista.push({
      ingrec_id: i.ingrec_id,
      ingrec_nombre: i.ingrec_nombre,
      ingrec_unidad: i.ingrec_unidad,
      ingrec_cantidad: i.ingrec_cantidad,
      ingrec_orden: i.ingrec_orden,
    });
    porSeccion.set(i.seccion_id, lista);
  }
  const porReceta = new Map<string, Receta['secciones']>();
  for (const s of secciones) {
    const lista = porReceta.get(s.rec_id) ?? [];
    lista.push({
      seccion_id: s.seccion_id,
      seccion_nombre: s.seccion_nombre,
      seccion_orden: s.seccion_orden,
      ingredientes: porSeccion.get(s.seccion_id) ?? [],
    });
    porReceta.set(s.rec_id, lista);
  }
  return recetas.map((r) => {
    const sueltos = sinSeccion.get(r.rec_id);
    const secciones = porReceta.get(r.rec_id) ?? [];
    return {
      rec_id: r.rec_id,
      rec_titulo: r.rec_titulo,
      secciones: sueltos ? [{ seccion_id: `${r.rec_id}-sin-seccion`, seccion_nombre: 'Ingredientes', seccion_orden: -1, ingredientes: sueltos }, ...secciones] : secciones,
    };
  });
}

// ─── Service ──────────────────────────────────────────────────────────────

const SQL_SECCIONES = `SELECT seccion_id, rec_id, seccion_nombre, seccion_orden FROM receta_secciones
  WHERE rec_id = ANY($1::uuid[]) ORDER BY seccion_orden, seccion_nombre`;
const SQL_INGREDIENTES = `SELECT ingrec_id, rec_id, seccion_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden FROM receta_ingredientes
  WHERE rec_id = ANY($1::uuid[]) ORDER BY ingrec_orden, ingrec_nombre`;

@Injectable()
export class RecetasService {
  constructor(private readonly db: DbService) {}

  private async completar(recetas: RecetaFila[], sql: Sql = this.db): Promise<Receta[]> {
    if (!recetas.length) return [];
    const ids = recetas.map((r) => r.rec_id);
    const [secciones, ingredientes] = await Promise.all([
      sql.query<SeccionFila>(SQL_SECCIONES, [ids]),
      sql.query<IngredienteFila>(SQL_INGREDIENTES, [ids]),
    ]);
    return armarRecetas(recetas, secciones, ingredientes);
  }

  async listar(): Promise<Receta[]> {
    return this.completar(await this.db.query<RecetaFila>('SELECT rec_id, rec_titulo FROM recetas ORDER BY rec_titulo'));
  }

  async una(recId: string): Promise<Receta> {
    const receta = await this.db.one<RecetaFila>('SELECT rec_id, rec_titulo FROM recetas WHERE rec_id = $1', [recId]);
    if (!receta) throw new NotFoundException('Receta no encontrada.');
    return (await this.completar([receta]))[0];
  }

  async crear(dto: CrearRecetaDto): Promise<Receta> {
    const recId = await this.db.tx(async (tx) => {
      const r = await tx.one<{ rec_id: string }>('INSERT INTO recetas (rec_titulo) VALUES ($1) RETURNING rec_id', [dto.titulo]);
      const id = r!.rec_id;
      for (const [i, s] of (dto.secciones ?? []).entries()) {
        const sec = await tx.one<{ seccion_id: string }>(
          'INSERT INTO receta_secciones (rec_id, seccion_nombre, seccion_orden) VALUES ($1,$2,$3) RETURNING seccion_id',
          [id, s.nombre, s.orden ?? i],
        );
        for (const [j, ing] of (s.ingredientes ?? []).entries()) {
          await tx.exec(
            'INSERT INTO receta_ingredientes (rec_id, seccion_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden) VALUES ($1,$2,$3,$4,$5,$6)',
            [id, sec!.seccion_id, ing.nombre, ing.unidad ?? null, ing.cantidad ?? null, ing.orden ?? j],
          );
        }
      }
      return id;
    });
    return this.una(recId);
  }

  async eliminar(recId: string): Promise<void> {
    // ON DELETE CASCADE borra secciones e ingredientes
    const n = await this.db.exec('DELETE FROM recetas WHERE rec_id = $1', [recId]);
    if (!n) throw new NotFoundException('Receta no encontrada.');
  }
}

// ─── Controller ───────────────────────────────────────────────────────────

const UUID = new ParseUUIDPipe({ errorHttpStatusCode: 400 });

@ApiTags('Recetas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('recipes')
export class RecetasController {
  constructor(private readonly service: RecetasService) {}

  @Get()
  @ScopesAny(SCOPES.EMPLEADOS_LEER, SCOPES.PEDIDOS_GESTIONAR)
  @ApiOperation({ summary: 'Listar las recetas completas (secciones e ingredientes)' })
  listar() {
    return this.service.listar();
  }

  @Get(':id')
  @ScopesAny(SCOPES.EMPLEADOS_LEER, SCOPES.PEDIDOS_GESTIONAR)
  @ApiOperation({ summary: 'Ver una receta' })
  una(@Param('id', UUID) id: string) {
    return this.service.una(id);
  }

  @Post()
  @Scopes(SCOPES.ADMIN)
  @ApiOperation({ summary: 'Crear una receta con sus secciones e ingredientes' })
  crear(@Body() dto: CrearRecetaDto) {
    return this.service.crear(dto);
  }

  @Delete(':id')
  @Scopes(SCOPES.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una receta' })
  async eliminar(@Param('id', UUID) id: string) {
    await this.service.eliminar(id);
  }
}

@Module({ controllers: [RecetasController], providers: [RecetasService] })
export class RecetasModule {}
