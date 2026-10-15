import { types } from 'pg';
// DATE como 'YYYY-MM-DD' ANTES de crear cualquier conexión (también lo registra db.service.ts)
types.setTypeParser(1082, (v: string) => v);

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { json, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { DbService } from './common/db/db.service';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter';
import { JsonLogger, registroEnLogApi, registroPeticiones } from './common/logging/json-logger';
import { confianzaProxy } from './config/proxy';
import { API_VERSION } from './config/version';

export { API_VERSION };

/**
 * Crea y configura la aplicación sin llamar a `listen` (lo usan main.ts y los e2e).
 * Orden de DescubreEC (01 A.6) + lo propio de Sal y Canela (01 B.9.2).
 */
export async function createApp(): Promise<NestExpressApplication> {
  const prod = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
    bodyParser: true,
    ...(prod ? { logger: new JsonLogger() } : {}),
  });

  // IP real (límite de peticiones, logs). En Render TRUST_PROXY=1 es obligatorio.
  const proxy = confianzaProxy(process.env.TRUST_PROXY, !!process.env.VERCEL);
  if (proxy !== false) app.set('trust proxy', proxy);
  app.disable('x-powered-by');

  // X-Request-Id por petición (cabecera y errores). Antes del body-parser: los 413 y JSON inválidos también lo llevan
  app.use((req: Request & { id?: string }, res: Response, next: NextFunction) => {
    const entrante = req.header('x-request-id');
    req.id = entrante && /^[\w-]{8,64}$/.test(entrante) ? entrante : randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });
  if (prod || process.env.LOG_REQUESTS === 'true') app.use(registroPeticiones);
  if (process.env.LOG_API_DB === 'true') app.use(registroEnLogApi(app.get(DbService)));

  // La Nota de Venta en HTML supera los 100 kB: límite propio ANTES del parser global
  app.use('/api/v1/pedidos/:id/email-receipt', json({ limit: '256kb' }));
  // La foto de un plato llega como data URL (ya comprimida en el navegador; máx. 2 MB de imagen)
  app.use('/api/v1/platos/imagen', json({ limit: '3mb' }));

  // Cuerpos pequeños: ningún otro payload legítimo supera 100 kB
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });

  // Cabeceras de seguridad. CSP estricta: la API solo sirve JSON, Swagger y Redoc.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://images.unsplash.com', 'https://validator.swagger.io', 'https://cdn.redoc.ly'],
          scriptSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'], // Redoc usa un web worker desde un blob
          styleSrc: ["'self'", "'unsafe-inline'"],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Health simple FUERA de Nest y del prefijo (D7): { ok, ts }. El rico está en /api/v1/health.
  app.getHttpAdapter().get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, ts: new Date().toISOString() });
  });

  app.setGlobalPrefix('api/v1');

  const origins = (process.env.FRONTEND_URL ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => /^https?:\/\/[^\s/]+$/.test(o));
  app.enableCors({
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'DPoP', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['Location', 'X-API-Deprecation-Date', 'X-Total-Count', 'X-Request-Id', 'Retry-After', 'Content-Disposition'],
    maxAge: 86400,
  });

  // Recursos estáticos propios (Redoc vendorizado, sin CDN)
  app.useStaticAssets(join(process.cwd(), 'public'), {
    maxAge: '7d',
    dotfiles: 'deny',
    index: false,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Errores RFC 7807 (D1); los 500 se guardan además en log_errores
  app.useGlobalFilters(new ProblemDetailsFilter(app.get(DbService)));

  // Documentación: en producción solo con ENABLE_DOCS=true
  if (process.env.ENABLE_DOCS === 'true' || !prod) {
    const config = new DocumentBuilder()
      .setTitle('Sal y Canela - API del POS')
      .setDescription(
        'API del punto de venta del restaurante Sal y Canela: catálogo, pedidos, caja, empleados, reportes y tiempo real. ' +
          'Errores RFC 7807 (application/problem+json), scopes por rol activo e Idempotency-Key en cobros, divisiones, ' +
          'anulaciones, cierre de caja y nómina. Contrato: /api/v1/contracts/salycanela-openapi.yaml',
      )
      .setVersion(API_VERSION)
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);

    app.getHttpAdapter().get('/api/redoc', (_req: Request, res: Response) => {
      res.type('html').send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contrato OpenAPI · Sal y Canela</title><link rel="icon" href="data:,"></head>
<body><redoc spec-url="/api/v1/contracts/salycanela-openapi.yaml" hide-download-button="false"></redoc>
<script src="/vendor/redoc-2.1.5/redoc.standalone.js"></script></body></html>`);
    });
  }

  return app;
}
