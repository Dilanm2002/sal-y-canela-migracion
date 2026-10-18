import { createApp } from './app.factory';
import { iniciarKeepAlive } from './common/keepalive';

async function bootstrap() {
  const app = await createApp();
  // Cierre ordenado: ante SIGTERM termina las peticiones, cierra los WebSocket y el pool de Postgres
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3001), '0.0.0.0');
  // Plan gratuito de Render: la API se llama a sí misma cada 10 min para no dormirse (siempre prendida)
  iniciarKeepAlive();
}
bootstrap();
