# Sal y Canela — Migración (Fastify + React + JWT)

Backend y frontend nuevos, migrando desde el sistema actual (vanilla JS + Supabase) descrito en `DOCUMENTACION-MIGRACION.md` del repo original. **Repo de staging/migración — no es el sitio en producción** (ese sigue siendo `github.com/Dilanm2002/PaginaWeb`, intacto, sirviendo `salycanela.lat`).

## Estructura

- `server/` — API Fastify + TypeScript + PostgreSQL directo (`pg`). Auth JWT, pedidos/cobro, caja, catálogo, empleados/RRHH, mensajes, reportes, recetas, WebSocket.
- `web/` — Frontend React 18 + Vite + TypeScript + Zustand.
- `render.yaml` — Blueprint de Render (backend + base de datos + frontend de un solo golpe).

## Desarrollo local

```bash
# Backend (requiere Postgres — ver docker-compose más abajo o DATABASE_URL propia)
cd server
npm install
cp .env.example .env   # completar JWT_SECRET al menos
npm run dev            # http://localhost:3001

# Frontend
cd web
npm install
npm run dev             # http://localhost:5180
```

## Desplegar en Render

1. En el dashboard de Render: **New +** → **Blueprint** → conectar este repo de GitHub.
2. Render lee `render.yaml` y crea solo: la base de datos Postgres, el backend (`salycanela-api`) y el frontend estático (`salycanela-web`).
3. En el servicio `salycanela-api` → pestaña **Environment**, completar los secretos reales que el blueprint deja en blanco a propósito: `RESEND_API_KEY`, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (generar con `npx web-push generate-vapid-keys`), y si se usa login con Google, `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`.
4. Cargar el esquema (`../sql/BASE-DATOS-COMPLETA.sql`) y los datos del respaldo en la base nueva — avisar cuando el servicio de base de datos esté creado y se pasa la cadena de conexión externa para correr `server/scripts/import-backup.mjs` contra ella (mismo script ya probado contra la base local).

## Estado

Ver `DOCUMENTACION-MIGRACION.md` (repo `Sal-y-Canela-actualizado`) §21 para el detalle fase por fase de qué está hecho y probado, y qué falta.
