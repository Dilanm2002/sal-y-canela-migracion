import { ApiProperty } from '@nestjs/swagger';

/** Respuesta paginada estándar (la arma `paginate()` de utils/hateoas.ts). */
export class PaginatedResponseDto<T> {
  @ApiProperty({ description: 'Datos devueltos de la página actual' })
  data: T[];

  @ApiProperty({ description: 'Información de metadatos de la paginación' })
  meta: {
    totalItems: number;
    itemCount: number;
    itemsPerPage: number;
    totalPages: number;
    currentPage: number;
  };

  @ApiProperty({ description: 'Enlaces HATEOAS para navegar' })
  _links: {
    first: string;
    previous?: string;
    next?: string;
    last: string;
  };
}
