import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { aBooleano, trim, vacioAUndefined } from '../../../common/utils/transform';
import { RE_COLOR_HEX } from '../../../common/utils/validators';

const RE_ID = /^[A-Za-z0-9-]{3,64}$/;

// ── Categorías ────────────────────────────────────────────────────────────

export class CrearCategoriaDto {
  @ApiProperty({ example: 'Sanduches' })
  @Transform(trim) @IsString({ message: 'nombre es obligatorio' })
  @Length(2, 60, { message: 'nombre debe tener entre 2 y 60 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: '#7A5640', description: 'Color #RRGGBB' })
  @IsOptional() @Transform(vacioAUndefined)
  @Matches(RE_COLOR_HEX, { message: 'color debe tener el formato #RRGGBB' })
  color?: string;
}

// ── Mesas ─────────────────────────────────────────────────────────────────

export const ESTADOS_MESA = ['libre', 'ocupada', 'reservada'] as const;

export class EstadoMesaDto {
  @ApiProperty({ enum: ESTADOS_MESA })
  @IsIn(ESTADOS_MESA as unknown as string[], { message: 'estado debe ser libre, ocupada o reservada' })
  estado: string;
}

// ── Platos ────────────────────────────────────────────────────────────────

export class PlatosQueryDto {
  @ApiPropertyOptional({ description: 'Incluye los platos inactivos (requiere catalogo:escribir)' })
  @IsOptional() @Transform(aBooleano) @IsBoolean({ message: 'todos debe ser true o false' })
  todos?: boolean;
}

/** Cuánto baja el precio del plato si el cliente quita este ingrediente (p. ej. el jugo: 0.50). */
export class DescuentoIngredienteDto {
  @ApiProperty({ example: 'Jugo' })
  @Transform(trim) @IsString({ message: 'nombre del ingrediente debe ser texto' })
  @MaxLength(60, { message: 'nombre del ingrediente: hasta 60 caracteres' })
  nombre!: string;

  @ApiProperty({ example: 0.5 })
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'el descuento debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'el descuento no puede ser negativo' }) @Max(50, { message: 'el descuento no puede superar $50' })
  monto!: number;
}

export class GrupoOpcionesDto {
  @ApiProperty({ example: 'Bebida' })
  @Transform(trim) @IsString({ message: 'nombre del grupo es obligatorio' })
  @Length(1, 60, { message: 'nombre del grupo debe tener entre 1 y 60 caracteres' })
  nombre: string;

  @ApiProperty({ example: ['Café', 'Té', 'Jugo'], type: [String] })
  @IsArray({ message: 'opciones debe ser una lista de textos' }) @ArrayMaxSize(20, { message: 'opciones admite como máximo 20 elementos' })
  @IsString({ each: true, message: 'opciones debe contener solo textos' })
  @Length(1, 60, { each: true, message: 'opciones: cada opción debe tener entre 1 y 60 caracteres' })
  opciones: string[];
}

export class CrearPlatoDto {
  @ApiPropertyOptional({ example: 'cat000000001', description: 'Id de la categoría (tiene prioridad sobre `categoria`)' })
  @IsOptional() @Transform(vacioAUndefined) @IsString() @Matches(RE_ID, { message: 'catId no tiene un formato válido' })
  catId?: string;

  @ApiPropertyOptional({ example: 'Desayunos', description: 'Nombre de la categoría; si no existe se crea' })
  @IsOptional() @Transform(vacioAUndefined) @IsString()
  @Length(2, 60, { message: 'categoria debe tener entre 2 y 60 caracteres' })
  categoria?: string;

  @ApiProperty({ example: 'Bolón de verde' })
  @Transform(trim) @IsString({ message: 'nombre es obligatorio' })
  @Length(2, 80, { message: 'nombre debe tener entre 2 y 80 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 'Con queso y chicharrón' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500, { message: 'descripcion no puede superar 500 caracteres' })
  descripcion?: string;

  @ApiProperty({ example: 3.5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'precio debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'precio no puede ser negativo' }) @Max(999.99, { message: 'precio no puede superar 999.99' })
  precio: number;

  @ApiPropertyOptional({ example: 'https://…/menu/bolon.jpg', description: 'URL https o vacío' })
  @IsOptional() @Transform(trim)
  @ValidateIf((o: CrearPlatoDto) => o.imagen !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'imagen debe ser una URL https o quedar vacía' })
  @MaxLength(2000, { message: 'imagen no puede superar 2000 caracteres' })
  imagen?: string;

  @ApiPropertyOptional({ example: 'Nuevo' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(30, { message: 'tag no puede superar 30 caracteres' })
  tag?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean({ message: 'destacado debe ser true o false' })
  destacado?: boolean;

  @ApiPropertyOptional() @IsOptional() @IsBoolean({ message: 'permiteExcluir debe ser true o false' })
  permiteExcluir?: boolean;

  @ApiPropertyOptional() @IsOptional() @IsBoolean({ message: 'activo debe ser true o false' })
  activo?: boolean;

  @ApiPropertyOptional({ example: 20, description: 'Stock al crear (default 20); al editar fija el stock' })
  @IsOptional() @Type(() => Number)
  @IsInt({ message: 'stockInicial debe ser un número entero' })
  @Min(0, { message: 'stockInicial no puede ser negativo' }) @Max(9999, { message: 'stockInicial no puede superar 9999' })
  stockInicial?: number;

  @ApiPropertyOptional({ example: ['Queso', 'Chicharrón'], type: [String], description: 'Nombres; los que no existen se crean' })
  @IsOptional() @IsArray({ message: 'ingredientes debe ser una lista de nombres' })
  @ArrayMaxSize(50, { message: 'ingredientes admite como máximo 50 elementos' })
  @IsString({ each: true, message: 'ingredientes debe contener solo textos' })
  @MaxLength(60, { each: true, message: 'ingredientes: cada nombre puede tener hasta 60 caracteres' })
  ingredientes?: string[];

  @ApiPropertyOptional({ type: [DescuentoIngredienteDto], description: 'Descuento al quitar cada ingrediente; los que no vienen quedan en 0' })
  @IsOptional() @IsArray({ message: 'descuentosIngredientes debe ser una lista' })
  @ArrayMaxSize(50, { message: 'descuentosIngredientes admite como máximo 50 elementos' })
  @ValidateNested({ each: true }) @Type(() => DescuentoIngredienteDto)
  descuentosIngredientes?: DescuentoIngredienteDto[];

  @ApiPropertyOptional({ type: [GrupoOpcionesDto], description: 'Solo se guardan los grupos con 2 o más opciones' })
  @IsOptional() @IsArray({ message: 'gruposOpciones debe ser una lista' })
  @ArrayMaxSize(10, { message: 'gruposOpciones admite como máximo 10 grupos' })
  @ValidateNested({ each: true }) @Type(() => GrupoOpcionesDto)
  gruposOpciones?: GrupoOpcionesDto[];
}

export class ActualizarPlatoDto extends PartialType(CrearPlatoDto) {}

export class AjustarStockDto {
  @ApiProperty({ example: 25 })
  @Type(() => Number)
  @IsInt({ message: 'stock debe ser un número entero' })
  @Min(0, { message: 'stock no puede ser negativo' }) @Max(9999, { message: 'stock no puede superar 9999' })
  stock: number;

  @ApiPropertyOptional() @IsOptional() @IsBoolean({ message: 'disponible debe ser true o false' })
  disponible?: boolean;
}

/** POST /platos/imagen: la foto ya comprimida en el navegador, como data URL (JPEG, PNG o WebP). */
export class SubirImagenDto {
  @ApiProperty({ description: 'data:image/jpeg;base64,… (máx. 2 MB de imagen)' })
  @IsString({ message: 'imagen es obligatoria' })
  @MaxLength(2_900_000, { message: 'imagen: la foto no puede superar 2 MB' })
  imagen: string;
}
