import { createApp } from './app.factory';

async function bootstrap() {
  const app = await createApp();
  // Cierre ordenado: ante SIGTERM termina las peticiones, cierra los WebSocket y el pool de Postgres
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3001), '0.0.0.0');
}
bootstrap();
