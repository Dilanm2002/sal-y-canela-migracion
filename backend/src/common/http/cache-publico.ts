import { CallHandler, ExecutionContext, Injectable, NestInterceptor, UseInterceptors } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

/**
 * Caché pública para el catálogo (p. ej. GET /categorias con @CachePublico(60)).
 * Solo las respuestas 2xx ANÓNIMAS (sin Authorization) se marcan como públicas; con sesión la
 * respuesta es `private, no-store`. `Vary: Authorization` evita mezclar ambas.
 * NO lo uses en GET /platos: el stock cambia con cada pedido.
 */
@Injectable()
class CachePublicoInterceptor implements NestInterceptor {
  constructor(private readonly segundos: number) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const anonimo = !req.headers.authorization;
    return next.handle().pipe(
      tap(() => {
        if (res.headersSent) return;
        res.setHeader('Vary', 'Authorization');
        res.setHeader(
          'Cache-Control',
          anonimo
            ? `public, max-age=${Math.min(this.segundos, 60)}, s-maxage=${this.segundos}, stale-while-revalidate=${this.segundos * 10}`
            : 'private, no-store',
        );
      }),
    );
  }
}

/** Marca un GET como cacheable durante `segundos` (solo peticiones anónimas). */
export const CachePublico = (segundos: number) => UseInterceptors(new CachePublicoInterceptor(segundos));
