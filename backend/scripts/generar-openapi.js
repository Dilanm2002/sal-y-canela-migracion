/* eslint-disable */
/**
 * Regenera la sección `paths` de contracts/salycanela-openapi.yaml a partir del documento
 * Swagger que construye Nest (decoradores de los controladores). Conserva `info`, `servers`
 * y `components` escritos a mano y omite las rutas internas de contracts/operaciones-internas.json.
 *
 *   npm run build && node scripts/generar-openapi.js
 *
 * No abre ningún puerto ni toca la base (el pool de pg es perezoso); necesita DATABASE_URL
 * y JWT_SECRET con cualquier valor válido solo para pasar la validación de entorno.
 */
const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const yaml = require('js-yaml');

process.env.NODE_ENV = 'test';
process.env.ENABLE_DOCS = 'false';
process.env.DB_MIGRATIONS_RUN = 'false';
process.env.DATABASE_URL ??= 'postgres://generador:openapi@127.0.0.1:1/ninguna';
process.env.JWT_SECRET ??= require('crypto').randomBytes(32).toString('hex');

const RAIZ = join(__dirname, '..');
const CONTRATO = join(RAIZ, 'contracts', 'salycanela-openapi.yaml');
const norm = (p) => ('/' + p).replace(/\/+/g, '/').replace(/\/$/, '').replace(/\{[\w]+\}/g, '{}') || '/';

(async () => {
  const { Logger } = require('@nestjs/common');
  Logger.overrideLogger(false);
  const { NestFactory } = require('@nestjs/core');
  const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
  const { AppModule } = require(join(RAIZ, 'dist', 'app.module'));
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1');
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
  await app.close();

  const internas = new Set(
    Object.values(JSON.parse(readFileSync(join(RAIZ, 'contracts', 'operaciones-internas.json'), 'utf8')).grupos)
      .flat()
      .map((o) => {
        const [m, r] = o.split(' ');
        return `${m.toLowerCase()} ${norm(r)}`;
      }),
  );

  const paths = {};
  for (const [ruta, item] of Object.entries(doc.paths).sort(([a], [b]) => a.localeCompare(b))) {
    const rel = ruta.replace(/^\/api\/v1/, '') || '/';
    for (const [metodo, op] of Object.entries(item)) {
      if (internas.has(`${metodo} ${norm(rel)}`)) continue;
      delete op.operationId; // ruido: nombres de métodos TypeScript
      // @Headers('idempotency-key') + @ApiHeader('Idempotency-Key') duplican la cabecera: queda la documentada
      if (op.parameters) {
        const vistos = new Map();
        for (const p of op.parameters) {
          const k = `${p.in}:${String(p.name).toLowerCase()}`;
          if (!vistos.has(k) || p.description) vistos.set(k, p);
        }
        op.parameters = [...vistos.values()];
      }
      // Esquema de seguridad con el nombre del contrato
      if (op.security) op.security = op.security.map((s) => (s.bearer ? { bearerAuth: s.bearer } : s));
      for (const r of Object.values(op.responses ?? {})) if (r && r.description === '') r.description = 'OK';
      // Todo error responde application/problem+json (D1)
      op.responses ??= {};
      const sec = (op.security ?? []).length > 0;
      if (sec && !op.responses['401']) op.responses['401'] = { $ref: '#/components/responses/Unauthorized' };
      if (sec && !op.responses['403']) op.responses['403'] = { $ref: '#/components/responses/Forbidden' };
      if (['post', 'put', 'patch'].includes(metodo) && !op.responses['400']) op.responses['400'] = { $ref: '#/components/responses/BadRequest' };
      (paths[rel] ??= {})[metodo] = op;
    }
  }

  const contrato = yaml.load(readFileSync(CONTRATO, 'utf8'));
  contrato.paths = paths;
  contrato.tags = [...new Set(Object.values(paths).flatMap((i) => Object.values(i).flatMap((o) => o.tags ?? [])))].sort().map((name) => ({ name }));
  // Esquemas de los DTO (los referencian los requestBody), sin pisar los escritos a mano
  contrato.components.schemas = { ...(doc.components?.schemas ?? {}), ...contrato.components.schemas };
  writeFileSync(CONTRATO, yaml.dump(contrato, { lineWidth: 140, noRefs: true }));
  const n = Object.values(paths).reduce((s, i) => s + Object.keys(i).length, 0);
  console.log(`contracts/salycanela-openapi.yaml: ${n} operaciones en ${Object.keys(paths).length} rutas`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
