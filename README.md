# Sal y Canela — Sistema de pedidos y punto de venta

![CI](https://github.com/Dilanm2002/sal-y-canela-migracion/actions/workflows/ci.yml/badge.svg)

Sistema de pedidos y punto de venta del restaurante Sal y Canela, en producción en [salycanela.lat](https://salycanela.lat). Reemplaza a la primera versión (HTML, JavaScript y Supabase, repo `PaginaWeb`).

Cubre menú digital, carrito y pedidos, cocina en tiempo real, cobro y caja, catálogo y recetas, empleados, mensajes, avisos y reportes en PDF y Excel.

## Tecnologías

| Parte | Tecnologías |
|---|---|
| **API** (`backend/`) | NestJS 11, TypeScript, PostgreSQL (`pg`, SQL parametrizado), JWT, bcrypt |
| **Documentación de la API** | OpenAPI con Swagger y Redoc, y una prueba que verifica que el contrato cubra todas las rutas |
| **Seguridad** | Helmet, límite de peticiones (`@nestjs/throttler`), roles, errores RFC 7807, idempotencia y bitácora de cambios |
| **Tiempo real y avisos** | WebSockets (`ws`), notificaciones push (Web Push) y correo (Resend) |
| **Web** (`frontend/`) | React 18, Vite, React Router, Recharts, jsPDF y exportación a Excel |
| **Pruebas** | Jest y Supertest (unitarias y E2E sobre PostgreSQL en memoria con PGlite), Playwright en escritorio y celular, y accesibilidad con axe |
| **CI/CD** | GitHub Actions: lint, build, pruebas, `npm audit` y despliegue en Render solo si todo pasa |
| **Infraestructura** | Render (API y sitio estático), PostgreSQL, dominio propio con cabeceras de seguridad (CSP, HSTS) |

## Estructura

- `backend/` — API en NestJS (la que corre en producción).
- `frontend/` — Sitio web en React + Vite (el que corre en producción).
- `render.yaml` — Blueprint de Render para la API y el sitio.
- `.github/workflows/ci.yml` — Integración y despliegue continuos.
- `server/` y `web/` — Primer intento de migración (Fastify + React con TypeScript); ya no se despliegan.

## Desarrollo local

Requiere Node 20.11 o superior y un PostgreSQL con el esquema de Sal y Canela.

```bash
# API
cd backend
npm ci
cp .env.example .env     # completar DATABASE_URL y JWT_SECRET
npm run start:dev        # http://localhost:3001 (Swagger en /api/docs)

# Web
cd frontend
npm install
npm run dev
```

## Pruebas

```bash
cd backend
npm test                 # unitarias y cobertura del contrato OpenAPI
npm run test:e2e:local   # E2E con PostgreSQL en memoria

cd frontend
npm test                 # reglas de negocio
npm run test:e2e         # Playwright: pedir → cobrar → cerrar caja
```

## Despliegue

Cada push a `main` pasa por el CI. Si todo sale bien, GitHub Actions le pide a Render que despliegue ese mismo commit. Las claves reales (base de datos, JWT, correo y push) se configuran en Render y nunca se suben al repositorio.
