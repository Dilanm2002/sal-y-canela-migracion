import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  IsIn,
  ValidateNested,
} from 'class-validator';
import { trim, vacioAUndefined } from '../../../common/utils/transform';
import { RE_NOMBRE_PERSONA } from '../../../common/utils/validators';

/** IDs de texto del modelo (D9): prefijo + dígitos, o UUID. */
const RE_ID = /^[A-Za-z0-9-]{3,64}$/;

/** Opción elegida de un grupo del plato (det_opciones_elegidas). grupo_id/opcion_id son uuid en el esquema. */
export class OpcionElegidaDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsUUID('all', { message: 'grupo_id debe ser un UUID válido' })
  grupo_id?: string;

  @ApiProperty({ example: 'Proteína' })
  @Transform(trim)
  @IsString({ message: 'grupo_nombre debe ser texto' })
  @Length(1, 80, { message: 'grupo_nombre debe tener entre 1 y 80 caracteres' })
  grupo_nombre: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsUUID('all', { message: 'opcion_id debe ser un UUID válido' })
  opcion_id?: string;

  @ApiProperty({ example: 'Pollo' })
  @Transform(trim)
  @IsString({ message: 'opcion_nombre debe ser texto' })
  @Length(1, 80, { message: 'opcion_nombre debe tener entre 1 y 80 caracteres' })
  opcion_nombre: string;
}

/** Línea del pedido (03 §17.3). El precio SIEMPRE lo calcula el servidor. */
export class ItemPedidoDto {
  @ApiProperty({ example: 'plat000000001' })
  @IsString({ message: 'plat_id debe ser texto' })
  @Matches(RE_ID, { message: 'plat_id no tiene un formato válido' })
  plat_id: string;

  @ApiProperty({ example: 2, minimum: 1, maximum: 99 })
  @Type(() => Number)
  @IsInt({ message: 'cantidad debe ser un número entero' })
  @Min(1, { message: 'cantidad debe ser al menos 1' })
  @Max(99, { message: 'cantidad no puede superar 99' })
  cantidad: number;

  @ApiPropertyOptional({ description: 'Esta línea va empacada (pedido de mesa con un plato para llevar)' })
  @IsOptional()
  @IsBoolean({ message: 'para_llevar debe ser verdadero o falso' })
  para_llevar?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'ing_id de los ingredientes excluidos' })
  @IsOptional()
  @IsArray({ message: 'exclusiones debe ser una lista' })
  @ArrayMaxSize(30, { message: 'exclusiones admite como máximo 30 ingredientes' })
  @IsString({ each: true, message: 'exclusiones debe contener identificadores de ingrediente' })
  @Matches(RE_ID, { each: true, message: 'exclusiones contiene un identificador inválido' })
  exclusiones?: string[];

  @ApiPropertyOptional({ type: [OpcionElegidaDto] })
  @IsOptional()
  @IsArray({ message: 'opciones debe ser una lista' })
  @ArrayMaxSize(20, { message: 'opciones admite como máximo 20 elecciones' })
  @ValidateNested({ each: true })
  @Type(() => OpcionElegidaDto)
  opciones?: OpcionElegidaDto[];
}

/** POST /pedidos (03 §17.3, D5): snake_case en ítems; en cabecera se aceptan los alias de 03 y 05. */
export class CrearPedidoDto {
  @ApiPropertyOptional({ example: 5, description: 'Número de mesa (mes_numero). Preferido sobre mesId.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'mesa debe ser un número entero' })
  @Min(1, { message: 'mesa debe ser al menos 1' })
  @Max(999, { message: 'mesa no puede superar 999' })
  mesa?: number;

  @ApiPropertyOptional({ description: 'Compatibilidad 03: id de la mesa (mes_id)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'mesId debe ser texto' })
  @Matches(RE_ID, { message: 'mesId no tiene un formato válido' })
  mesId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'paraLlevar debe ser verdadero o falso' })
  paraLlevar?: boolean;

  @ApiPropertyOptional({ description: 'Nombre del invitado o de quien retira (para llevar)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'nombre debe ser texto' })
  @MaxLength(60, { message: 'nombre no puede superar 60 caracteres' })
  @Matches(RE_NOMBRE_PERSONA, { message: 'nombre solo puede tener letras, espacios, apóstrofes o guiones' })
  nombre?: string;

  @ApiPropertyOptional({ description: 'Alias de compatibilidad de `nombre` (03 §5.1)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'nombreInvitado debe ser texto' })
  @MaxLength(60, { message: 'nombreInvitado no puede superar 60 caracteres' })
  @Matches(RE_NOMBRE_PERSONA, { message: 'nombreInvitado solo puede tener letras, espacios, apóstrofes o guiones' })
  nombreInvitado?: string;

  @ApiPropertyOptional({ description: 'A nombre de quién es el pedido de mesa (lo toma el personal)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'clienteNombre debe ser texto' })
  @MaxLength(60, { message: 'clienteNombre no puede superar 60 caracteres' })
  @Matches(RE_NOMBRE_PERSONA, { message: 'clienteNombre solo puede tener letras, espacios, apóstrofes o guiones' })
  clienteNombre?: string;

  @ApiPropertyOptional({ enum: ['mesero', 'cajero', 'administrador'], description: 'Rol con el que se toma (pantalla desde la que se pide). Debe ser uno de los roles del usuario; si no, se usa el rol activo.' })
  @IsOptional()
  @IsIn(['mesero', 'cajero', 'administrador'], { message: 'comoRol debe ser mesero, cajero o administrador' })
  comoRol?: 'mesero' | 'cajero' | 'administrador';

  @ApiProperty({ type: [ItemPedidoDto] })
  @IsArray({ message: 'items debe ser una lista' })
  @ArrayMinSize(1, { message: 'items: el pedido debe tener al menos un ítem.' })
  @ArrayMaxSize(60, { message: 'items admite como máximo 60 líneas' })
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  items: ItemPedidoDto[];
}

/** PUT /pedidos/:id/items (03 §17.8): la lista COMPLETA; vacía = eliminar el pedido. */
export class ActualizarItemsDto {
  @ApiProperty({ type: [ItemPedidoDto] })
  @IsArray({ message: 'items debe ser una lista' })
  @ArrayMaxSize(60, { message: 'items admite como máximo 60 líneas' })
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  items: ItemPedidoDto[];
}
