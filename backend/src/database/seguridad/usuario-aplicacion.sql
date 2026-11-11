-- ════════════════════════════════════════════════════════════════════════════
-- Usuario de la aplicación con MÍNIMO PRIVILEGIO (Fase 3 · gestión segura)
-- ════════════════════════════════════════════════════════════════════════════
-- Antes: la API se conectaba con el dueño de la base (neondb_owner), que puede
-- borrar tablas, crear usuarios y cambiar permisos.
-- Ahora: la API usa `salycanela_app`, que solo lee y escribe FILAS. Los cambios de
-- estructura (migraciones) los sigue haciendo el dueño desde el editor SQL de Neon.
--
-- Cómo aplicarlo (Neon › proyecto salycanela-produccion › rama main › base neondb):
--   1. Neon › Roles › New role › nombre: salycanela_app. Neon genera la contraseña
--      (no se escribe en ningún archivo). Cópiala solo al paso 4.
--   2. SQL Editor (conectado como neondb_owner): ejecuta este archivo completo.
--   3. Ejecuta la consulta de verificación del final: todo debe salir como se indica.
--   4. Render › salycanela-api › Environment › DATABASE_URL: reemplázala por la cadena
--      de conexión de `salycanela_app` (Neon › Connect › rol salycanela_app). Guardar
--      reinicia la API con el usuario nuevo.
--   5. Si algo falla, se vuelve atrás pegando de nuevo la cadena anterior en Render.
-- ════════════════════════════════════════════════════════════════════════════

-- Sin atributos administrativos (Neon los crea así; se fija por si acaso)
ALTER ROLE salycanela_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- Conectarse y usar el esquema, pero NO crear objetos en él
GRANT CONNECT ON DATABASE neondb TO salycanela_app;
GRANT USAGE ON SCHEMA public TO salycanela_app;
REVOKE CREATE ON SCHEMA public FROM salycanela_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Datos: solo leer, insertar, actualizar y borrar filas (sin DROP, ALTER, TRUNCATE ni REFERENCES)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO salycanela_app;
-- IDs con prefijo (gen_prefijo usa secuencias)
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO salycanela_app;
-- Funciones del modelo (registro, cobro, etc.)
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO salycanela_app;

-- Lo que el dueño cree en el futuro (migraciones) queda con los mismos permisos mínimos
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO salycanela_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO salycanela_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO salycanela_app;

-- Esquema de control de migraciones (lo lee /health): solo lectura
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'ops') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA ops TO salycanela_app';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA ops TO salycanela_app';
  END IF;
END $$;

-- ── Verificación (debe devolver: es_superusuario=f, crea_bases=f, crea_roles=f,
--    tablas_propias=0, puede_escribir_pedidos=t, puede_crear_en_public=f) ──
SELECT r.rolname                                                        AS usuario,
       r.rolsuper                                                       AS es_superusuario,
       r.rolcreatedb                                                    AS crea_bases,
       r.rolcreaterole                                                  AS crea_roles,
       (SELECT count(*) FROM pg_tables WHERE tableowner = r.rolname)    AS tablas_propias,
       has_table_privilege(r.rolname, 'public.pedidos', 'INSERT')       AS puede_escribir_pedidos,
       has_schema_privilege(r.rolname, 'public', 'CREATE')              AS puede_crear_en_public
  FROM pg_roles r
 WHERE r.rolname = 'salycanela_app';
