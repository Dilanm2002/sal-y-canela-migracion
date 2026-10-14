-- ============================================================================
-- SAL Y CANELA — BASE DE DATOS COMPLETA (esquema + funciones + seeds)
-- ============================================================================
-- Propósito: archivo único, restaurable en un PostgreSQL nuevo, que contiene
-- TODO lo que el sistema actual usa en Supabase (38 tablas reales verificadas
-- contra la BD de producción el 2026-10-06) + el complemento completo:
--   * sesion_jwt (sesión por JWT, reemplaza sesiones_staff) y audit_log (migración)
--   * Inventario y stock controlado (ingredientes + productos + movimientos)
--   * Nómina/RRHH completo (contratos, bonificaciones, horarios)
--   * Reservas de mesas y recepción de mensajes de clientes
--   * Configuración del sistema y notificaciones
--   * Logs de recepción de API (request/error) para el backend Fastify
--   * Vistas de reportes y métricas (velocidad de lectura)
--   * RPC api_* de escritura validada para el backend (NO sustituyen a las
--     RPC originales del sistema; las complementan con nombres propios).
--
-- Toda la estructura y funciones del sistema actual se conservan EXACTAS:
-- ninguna tabla existente cambia de nombre/columnas y ninguna RPC original
-- cambia de firma, por lo que el sistema actual NO se rompe.
--
-- Estructura del archivo:
--   1. Extensiones y utilidades (generación de IDs tipo 'ped000000001')
--   2. Tablas (orden de dependencias; columnas exactas de producción + nuevas)
--   3. Índices y constraints (de velocidad, bases de reportes)
--   4. Vistas de reportes y métricas
--   5. Triggers (bitácora historial_pedido, auditoría, updated_at)
--   6. Funciones RPC (las RPC del sistema actual, SECURITY DEFINER
--      + las nuevas api_* de recepción validada para el backend)
--   7. Seeds (roles, métodos de pago, categorías, mesas, categorías de gasto,
--      configuración del sistema y admin inicial)
--   8. Recalibración de secuencias (ejecutar DESPUÉS de importar datos)
--   9. Consultas de verificación (conteos)
--
-- USO (orden importante):
--   a) Restaurar este archivo en la BD nueva:
--        psql "$DATABASE_URL" -f sql/BASE-DATOS-COMPLETA.sql
--   b) Importar los datos exportados de Supabase (COPY/INSERT con IDs explícitos).
--   c) Ejecutar SOLO la sección 8 (recalibrar secuencias) para que los IDs
--      nuevos continúen donde quedó la numeración antigua.
--   d) Ejecutar la sección 9 y comparar conteos con producción.
--
-- NOTAS:
--   * IDs de texto con prefijo (ped048, usu016…) tal como en producción;
--     el DEFAULT genera 9 dígitos sin truncar (corrección del incidente
--     2026-09-03 de lpad a 3 dígitos).
--   * IVA = 0 % (RIMPE Negocio Popular). Los campos ped_iva/fact_iva existen
--     pero siempre guardan 0 (el % se maneja en config_sistema: iva_porcentaje).
--   * Todas las RPC son SECURITY DEFINER y validan el token contra
--     sesiones_staff + rol, igual que en el sistema actual.
--   * En la arquitectura nueva (Fastify + JWT) estas RPC se reemplazan por
--     endpoints REST con el mismo comportamiento; se conservan aquí para que
--     la BD sea funcional de forma autónoma durante la migración.
--   * Las RPC api_* son de ESCRITURA VALIDADA: reciben la información de forma
--     segura, validan y registran (logs/auditoría), complementando al sistema
--     actual sin modificar su comportamiento.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. EXTENSIONES Y UTILIDADES
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- crypt()/gen_random_uuid()

-- Secuencias (prefijos de ID usados por el sistema actual)
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'seq_ped','seq_detped','seq_hist','seq_fact','seq_detfact','seq_pago',
    'seq_usu','seq_rol','seq_cat','seq_ing','seq_plat','seq_pling','seq_mes',
    'seq_gast','seq_emp','seq_met','seq_prod','seq_excl','seq_mens',
    'seq_fact_numero'
  ] LOOP
    EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I', s);
  END LOOP;
END $$;

-- Genera ID de texto con prefijo: 'ped' + 9 dígitos (cero a la izquierda).
-- A diferencia de lpad(), NO trunca si la secuencia supera 9 dígitos.
CREATE OR REPLACE FUNCTION gen_prefijo(p_seq text, p_pref text)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v bigint;
BEGIN
  v := nextval(p_seq);
  IF v < 1000000000 THEN
    RETURN p_pref || lpad(v::text, 9, '0');
  END IF;
  RETURN p_pref || v::text;
END;
$$;

-- Número de factura: 'FACT-' + 6 dígitos (formato histórico FACT-000011)
CREATE OR REPLACE FUNCTION gen_fact_numero()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE v bigint := nextval('seq_fact_numero');
BEGIN
  RETURN 'FACT-' || lpad(GREATEST(v, 1)::text, 6, '0');
END;
$$;

-- ============================================================================
-- 2. TABLAS
-- ============================================================================

-- ── 2.1 Seguridad y personas ────────────────────────────────────────────────

CREATE TABLE roles (
  rol_id          text PRIMARY KEY,
  rol_nombre      text NOT NULL UNIQUE,
  rol_descripcion text
);

CREATE TABLE usuarios (
  usu_id         text PRIMARY KEY DEFAULT gen_prefijo('seq_usu', 'usu'),
  usu_usuario    text NOT NULL UNIQUE,
  usu_nombre     text NOT NULL,
  usu_apellido   text DEFAULT '',
  usu_email      text UNIQUE,
  usu_telefono   text,
  usu_password   text NOT NULL,              -- crypt(pass, gen_salt('bf'))
  usu_direccion  text DEFAULT '',
  usu_activo     boolean NOT NULL DEFAULT true,
  usu_rol        text DEFAULT 'usuario',     -- rol principal (legacy)
  usu_google     boolean NOT NULL DEFAULT false,
  usu_ultimo_login timestamptz,
  usu_created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuario_rol (
  usrol_id    text UNIQUE,                        -- id propio en producción (no PK: la real es compuesta)
  usu_id      text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  rol_id      text NOT NULL REFERENCES roles(rol_id)    ON DELETE CASCADE,
  usrol_fecha timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usu_id, rol_id)
);

-- Tokens de sesión del sistema actual (se reemplazan por JWT en la migración)
CREATE TABLE sesiones_staff (
  token         text PRIMARY KEY,
  usu_id        text REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  rol           text NOT NULL,
  expira_en     timestamptz NOT NULL,
  sesion_inicio timestamptz NOT NULL DEFAULT now()
);

-- NUEVA — sesión por JWT (reemplaza sesiones_staff, diseño §16.1 de
-- DOCUMENTACION-MIGRACION.md, mismo patrón que Proyecto Ecommerce/DescubreEC):
-- un solo JWT firmado que dura 12h (igual que hoy); ses_id = jti del token.
-- Revocación instantánea sin blocklist en memoria: se consulta esta tabla
-- en cada request protegido.
CREATE TABLE sesion_jwt (
  ses_id        text PRIMARY KEY,
  usu_id        text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  token_hash    text NOT NULL,
  ip            text,
  user_agent    text,
  revocada      boolean NOT NULL DEFAULT false,
  expira_en     timestamptz NOT NULL,
  creada_en     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_sesion_jwt_usuario ON sesion_jwt (usu_id);
CREATE INDEX ix_sesion_jwt_hash    ON sesion_jwt (token_hash);

CREATE TABLE empleados (
  emp_id            text PRIMARY KEY DEFAULT gen_prefijo('seq_emp', 'emp'),
  usu_id            text NOT NULL UNIQUE REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  emp_cargo         text DEFAULT '',
  emp_fecha_ingreso date,
  emp_activo        boolean NOT NULL DEFAULT true,
  emp_observaciones text DEFAULT '',
  emp_pago_dia      numeric(10,2),
  emp_created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── 2.2 Catálogo ────────────────────────────────────────────────────────────

CREATE TABLE categorias (
  cat_id          text PRIMARY KEY DEFAULT gen_prefijo('seq_cat', 'cat'),
  cat_nombre      text NOT NULL,
  cat_descripcion text,
  cat_color       text DEFAULT '#7A5640'
);

CREATE TABLE ingredientes (
  ing_id          text PRIMARY KEY DEFAULT gen_prefijo('seq_ing', 'ing'),
  ing_nombre      text NOT NULL,
  ing_descripcion text,
  ing_es_alergeno boolean NOT NULL DEFAULT false,
  ing_stock       numeric(12,3) NOT NULL DEFAULT 0
);

CREATE TABLE platos (
  plat_id             text PRIMARY KEY DEFAULT gen_prefijo('seq_plat', 'plat'),
  cat_id              text REFERENCES categorias(cat_id) ON DELETE SET NULL,
  plat_nombre         text NOT NULL,
  plat_descripcion    text,
  plat_precio         numeric(10,2) NOT NULL DEFAULT 0,
  plat_imagen         text DEFAULT '',
  plat_codigo         text,
  plat_tag            text DEFAULT '',
  plat_destacado      boolean NOT NULL DEFAULT false,
  plat_activo         boolean NOT NULL DEFAULT true,
  plat_permite_excluir boolean NOT NULL DEFAULT false,
  plat_created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE plato_ingredientes (
  pling_id       text PRIMARY KEY DEFAULT gen_prefijo('seq_pling', 'pling'),
  plat_id        text NOT NULL REFERENCES platos(plat_id) ON DELETE CASCADE,
  ing_id         text NOT NULL REFERENCES ingredientes(ing_id) ON DELETE CASCADE,
  pling_cantidad numeric(10,2),
  pi_descuento   numeric(10,2) NOT NULL DEFAULT 0,
  UNIQUE (plat_id, ing_id)
);

-- Stock por plato (1 fila por plato vendible)
CREATE TABLE productos (
  prod_id         text PRIMARY KEY DEFAULT gen_prefijo('seq_prod', 'prod'),
  plat_id         text NOT NULL UNIQUE REFERENCES platos(plat_id) ON DELETE CASCADE,
  prod_stock      integer NOT NULL DEFAULT 0,
  prod_disponible boolean NOT NULL DEFAULT true,
  prod_updated_at timestamptz NOT NULL DEFAULT now()
);

-- Grupos de opciones (tamaño, bebida…) y sus opciones
CREATE TABLE plato_grupos_opciones (
  grupo_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plat_id     text NOT NULL REFERENCES platos(plat_id) ON DELETE CASCADE,
  grupo_nombre text NOT NULL,
  grupo_orden integer NOT NULL DEFAULT 0
);

CREATE TABLE grupo_opciones (
  opcion_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_id     uuid NOT NULL REFERENCES plato_grupos_opciones(grupo_id) ON DELETE CASCADE,
  opcion_nombre text NOT NULL,
  opcion_orden integer NOT NULL DEFAULT 0
);

CREATE TABLE mesas (
  mes_id        text PRIMARY KEY DEFAULT gen_prefijo('seq_mes', 'mes'),
  mes_numero    integer NOT NULL UNIQUE,
  mes_capacidad integer NOT NULL DEFAULT 4,
  mes_estado    text NOT NULL DEFAULT 'libre'
                CHECK (mes_estado IN ('libre','ocupada','reservada'))
);

-- Menú del día: FK a plato O texto libre por campo
CREATE TABLE menu_dia (
  mendia_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mendia_fecha           date NOT NULL UNIQUE,
  mendia_sopa_id         text REFERENCES platos(plat_id) ON DELETE SET NULL,
  mendia_plato_fuerte_id text REFERENCES platos(plat_id) ON DELETE SET NULL,
  mendia_ensalada_id     text REFERENCES platos(plat_id) ON DELETE SET NULL,
  mendia_jugo_id         text REFERENCES platos(plat_id) ON DELETE SET NULL,
  mendia_sopa_texto         text,
  mendia_plato_fuerte_texto text,
  mendia_ensalada_texto     text,
  mendia_jugo_texto         text
);

-- ── 2.3 Pedidos y facturación ───────────────────────────────────────────────

CREATE TABLE pedidos (
  ped_id               text PRIMARY KEY DEFAULT gen_prefijo('seq_ped', 'ped'),
  mes_id               text REFERENCES mesas(mes_id) ON DELETE SET NULL,
  usu_id               text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  ped_nombre_invitado  text,                       -- 'PL:<nombre>' si es para llevar
  ped_estado           text NOT NULL DEFAULT 'pendiente'
                       CHECK (ped_estado IN ('pendiente','en_proceso','cobrado','anulado')),
  ped_fecha            date NOT NULL DEFAULT CURRENT_DATE,
  ped_hora             time NOT NULL DEFAULT LOCALTIME,
  ped_subtotal         numeric(10,2) NOT NULL DEFAULT 0,
  ped_iva              numeric(10,2) NOT NULL DEFAULT 0,   -- siempre 0 (RIMPE)
  ped_total            numeric(10,2) NOT NULL DEFAULT 0,
  ped_cobrado_en       timestamptz,
  ped_created_at       timestamptz NOT NULL DEFAULT now(),
  ped_para_llevar      boolean NOT NULL DEFAULT false,
  ped_motivo_anulacion text,
  ped_anulado_en       timestamptz,
  ped_anulado_por       text REFERENCES usuarios(usu_id),
  ped_cobrado_por      text REFERENCES usuarios(usu_id),
  ped_despachado       boolean NOT NULL DEFAULT false,
  ped_creado_rol       text,
  ped_prioridad        boolean NOT NULL DEFAULT false
);

CREATE TABLE detalle_pedidos (
  detped_id         text PRIMARY KEY DEFAULT gen_prefijo('seq_detped', 'detped'),
  ped_id            text NOT NULL REFERENCES pedidos(ped_id) ON DELETE CASCADE,
  plat_id           text NOT NULL REFERENCES platos(plat_id),
  detped_cantidad   integer NOT NULL DEFAULT 1 CHECK (detped_cantidad > 0),
  detped_precio_unit numeric(10,2) NOT NULL DEFAULT 0,
  detped_subtotal   numeric(10,2) NOT NULL DEFAULT 0,
  detped_para_llevar boolean NOT NULL DEFAULT false
);

-- Exclusiones por línea ("sin arroz")
CREATE TABLE det_exclusiones (
  excl_id   text PRIMARY KEY DEFAULT gen_prefijo('seq_excl', 'excl'),
  detped_id text NOT NULL REFERENCES detalle_pedidos(detped_id) ON DELETE CASCADE,
  ing_id    text NOT NULL REFERENCES ingredientes(ing_id) ON DELETE CASCADE,
  UNIQUE (detped_id, ing_id)
);

-- Opciones elegidas por línea (guarda también nombres por si se borra el catálogo)
CREATE TABLE det_opciones_elegidas (
  eleccion_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  detped_id     text NOT NULL REFERENCES detalle_pedidos(detped_id) ON DELETE CASCADE,
  grupo_id      uuid,
  grupo_nombre  text NOT NULL,
  opcion_id     uuid,
  opcion_nombre text NOT NULL
);

-- Bitácora de cambios de estado de pedidos
-- (columnas inferidas: no era legible por RLS; el trigger de la sección 4
--  la alimenta automáticamente a partir de ahora)
CREATE TABLE historial_pedido (
  hist_id            text PRIMARY KEY DEFAULT gen_prefijo('seq_hist', 'hist'),
  ped_id             text NOT NULL REFERENCES pedidos(ped_id) ON DELETE CASCADE,
  hist_estado_anterior text,
  hist_estado_nuevo  text NOT NULL,
  hist_usuario       text REFERENCES usuarios(usu_id),
  hist_motivo        text,
  hist_fecha         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE metodos_pago (
  metodo_id     text PRIMARY KEY DEFAULT gen_prefijo('seq_met', 'met'),
  metodo_nombre text NOT NULL UNIQUE
);

CREATE TABLE facturas (
  fact_id       text PRIMARY KEY DEFAULT gen_prefijo('seq_fact', 'fact'),
  ped_id        text NOT NULL REFERENCES pedidos(ped_id),
  usu_id        text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  fact_numero   text NOT NULL UNIQUE,          -- 'FACT-000011'
  fact_fecha    timestamptz NOT NULL DEFAULT now(),
  fact_subtotal numeric(10,2) NOT NULL DEFAULT 0,
  fact_iva      numeric(10,2) NOT NULL DEFAULT 0,
  fact_total    numeric(10,2) NOT NULL DEFAULT 0,
  fact_estado   text NOT NULL DEFAULT 'emitida',
  fact_email    text
);

CREATE TABLE detalle_facturas (
  detfact_id         text PRIMARY KEY DEFAULT gen_prefijo('seq_detfact', 'detfact'),
  fact_id            text NOT NULL REFERENCES facturas(fact_id) ON DELETE CASCADE,
  plat_id            text REFERENCES platos(plat_id) ON DELETE SET NULL,
  detfact_descripcion text NOT NULL,
  detfact_cantidad   integer NOT NULL DEFAULT 1,
  detfact_precio_unit numeric(10,2) NOT NULL DEFAULT 0,
  detfact_subtotal   numeric(10,2) NOT NULL DEFAULT 0
);

-- Pago mixto: 1..N filas por factura
CREATE TABLE pagos (
  pago_id     text PRIMARY KEY DEFAULT gen_prefijo('seq_pago', 'pago'),
  fact_id     text NOT NULL REFERENCES facturas(fact_id) ON DELETE CASCADE,
  metodo_id   text NOT NULL REFERENCES metodos_pago(metodo_id),
  pago_monto  numeric(10,2) NOT NULL,
  pago_cambio numeric(10,2) NOT NULL DEFAULT 0,
  pago_fecha  timestamptz NOT NULL DEFAULT now()
);

-- ── 2.4 Caja y gastos ───────────────────────────────────────────────────────

CREATE TABLE categorias_gasto (
  catgast_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catgast_nombre text NOT NULL UNIQUE
);

CREATE TABLE gastos (
  gast_id          text PRIMARY KEY DEFAULT gen_prefijo('seq_gast', 'gast'),
  usu_id           text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  gast_descripcion text NOT NULL,
  gast_monto       numeric(10,2) NOT NULL,
  gast_fecha       date NOT NULL DEFAULT CURRENT_DATE,
  gast_hora        time NOT NULL DEFAULT LOCALTIME,
  gast_created_at  timestamptz NOT NULL DEFAULT now(),
  gast_categoria_id uuid REFERENCES categorias_gasto(catgast_id) ON DELETE SET NULL,
  gast_metodo_pago text NOT NULL DEFAULT 'efectivo'
                   CHECK (gast_metodo_pago IN ('efectivo','transferencia','externo'))
);

CREATE TABLE cierres_caja (
  cierre_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cierre_fecha           date NOT NULL UNIQUE,
  cierre_fondo_inicial   numeric(10,2) NOT NULL DEFAULT 0,
  cierre_efectivo_ventas numeric(10,2) NOT NULL DEFAULT 0,
  cierre_gastos_caja     numeric(10,2) NOT NULL DEFAULT 0,
  cierre_efectivo_esperado numeric(10,2) NOT NULL DEFAULT 0,
  cierre_efectivo_contado  numeric(10,2) NOT NULL DEFAULT 0,
  cierre_diferencia      numeric(10,2) NOT NULL DEFAULT 0,
  cierre_notas           text,
  cierre_usu_id          text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  cierre_created_at      timestamptz NOT NULL DEFAULT now()
);

-- ── 2.5 RRHH ────────────────────────────────────────────────────────────────

CREATE TABLE asistencias (
  asis_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id       text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  asis_fecha   date NOT NULL DEFAULT CURRENT_DATE,
  asis_entrada timestamptz,
  asis_salida  timestamptz,
  asis_pagado  boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_asistencias_usuario_fecha ON asistencias (usu_id, asis_fecha);

CREATE TABLE adelantos_empleado (
  adel_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id             text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  adel_fecha         date NOT NULL DEFAULT CURRENT_DATE,
  adel_monto         numeric(10,2) NOT NULL,
  adel_aplicado      numeric(10,2) NOT NULL DEFAULT 0,
  adel_motivo        text,
  adel_registrado_por text REFERENCES usuarios(usu_id),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE saldos_pendientes_empleado (
  sp_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id            text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  sp_fecha          date NOT NULL DEFAULT CURRENT_DATE,
  sp_monto          numeric(10,2) NOT NULL,
  sp_pagado         numeric(10,2) NOT NULL DEFAULT 0,
  sp_motivo         text,
  sp_registrado_por text REFERENCES usuarios(usu_id),
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE descuentos_empleado (
  desc_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id             text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  desc_fecha         date NOT NULL DEFAULT CURRENT_DATE,
  desc_monto         numeric(10,2) NOT NULL,
  desc_motivo        text,
  desc_registrado_por text REFERENCES usuarios(usu_id),
  desc_aplicado      boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pagos_empleado (
  pago_id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id                text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  pago_desde            date NOT NULL,
  pago_hasta            date NOT NULL,
  pago_dias             integer NOT NULL DEFAULT 0,
  pago_subtotal         numeric(10,2) NOT NULL DEFAULT 0,
  pago_descuentos       numeric(10,2) NOT NULL DEFAULT 0,
  pago_adelanto         numeric(10,2) NOT NULL DEFAULT 0,
  pago_saldo_anterior   numeric(10,2) NOT NULL DEFAULT 0,
  pago_total_calculado  numeric(10,2) NOT NULL DEFAULT 0,
  pago_monto_entregado  numeric(10,2) NOT NULL DEFAULT 0,
  pago_diferencia       numeric(10,2) NOT NULL DEFAULT 0,
  pago_registrado_por   text REFERENCES usuarios(usu_id),
  created_at            timestamptz NOT NULL DEFAULT now()
);

-- ── 2.6 Comunicación y recetas ──────────────────────────────────────────────

CREATE TABLE mensajes (
  mens_id        text PRIMARY KEY DEFAULT gen_prefijo('seq_mens', 'mens'),
  mens_nombre    text NOT NULL,
  mens_email     text NOT NULL,
  mens_telefono  text,
  mens_mensaje   text NOT NULL,
  mens_leido     boolean NOT NULL DEFAULT false,
  mens_enviado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE push_subscripciones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id     text REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE recetas (
  rec_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rec_titulo text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE receta_secciones (
  seccion_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rec_id         uuid NOT NULL REFERENCES recetas(rec_id) ON DELETE CASCADE,
  seccion_nombre text NOT NULL,
  seccion_orden  integer NOT NULL DEFAULT 0
);

CREATE TABLE receta_ingredientes (
  ingrec_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rec_id         uuid NOT NULL REFERENCES recetas(rec_id) ON DELETE CASCADE,
  seccion_id     uuid REFERENCES receta_secciones(seccion_id) ON DELETE CASCADE,
  ingrec_nombre  text NOT NULL,
  ingrec_unidad  text,
  ingrec_cantidad text,          -- '250g', '2,50'… texto libre en producción
  ingrec_orden   integer NOT NULL DEFAULT 0
);

-- ── 2.7 NUEVA — auditoría (migración) ───────────────────────────────────────

CREATE TABLE audit_log (
  audit_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usu_id       text,
  accion       text NOT NULL,        -- 'INSERT','UPDATE','DELETE','login','cobro'…
  entidad      text,                 -- 'pedidos', 'facturas'…
  entidad_id   text,
  detalle      jsonb,
  ip           text,
  creado_en    timestamptz NOT NULL DEFAULT now()
);

-- ── 2.8 NUEVA — Configuración y notificaciones ─────────────────────────────
-- Parametrización del restaurante (IVA, horarios, nombre…) y avisos internos.
-- Ambas son additivas: no reemplazan tablas existentes.

CREATE TABLE config_sistema (
  config_clave       text PRIMARY KEY,
  config_valor       text,
  config_tipo        text NOT NULL DEFAULT 'texto'
                     CHECK (config_tipo IN ('texto','numero','boolean','json')),
  config_descripcion text,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         text REFERENCES usuarios(usu_id) ON DELETE SET NULL
);

CREATE TABLE notificaciones (
  notif_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id        text REFERENCES usuarios(usu_id) ON DELETE CASCADE,  -- NULL = global
  notif_titulo  text NOT NULL,
  notif_mensaje text,
  notif_tipo    text NOT NULL DEFAULT 'info'
                CHECK (notif_tipo IN ('info','alerta','error','exito','reserva','inventario')),
  notif_leida   boolean NOT NULL DEFAULT false,
  notif_enlace  text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── 2.9 NUEVA — Reservas y recepción de clientes ───────────────────────────
-- Reservas de mesas desde la web/pizarrón; complementa la toma de pedidos.

CREATE TABLE reservas (
  reserva_id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_nombre            text NOT NULL,
  reserva_telefono          text NOT NULL,
  reserva_email             text,
  reserva_personas          integer NOT NULL DEFAULT 1 CHECK (reserva_personas >= 1),
  reserva_fecha             date NOT NULL,
  reserva_hora              time NOT NULL,
  reserva_mes_numero        integer REFERENCES mesas(mes_numero) ON DELETE SET NULL,
  reserva_notas             text,
  reserva_estado            text NOT NULL DEFAULT 'pendiente'
                            CHECK (reserva_estado IN ('pendiente','confirmada','cancelada','completada')),
  reserva_motivo_cancelacion text,
  reserva_creado_en         timestamptz NOT NULL DEFAULT now(),
  reserva_cancelado_en      timestamptz,
  reserva_cancelado_por     text REFERENCES usuarios(usu_id) ON DELETE SET NULL
);

-- ── 2.10 NUEVA — Inventario y movimientos de stock ─────────────────────────
-- Control de existencias con bitácora de movimientos. Afecta a
-- ingredientes.ing_stock (nueva columna) o a productos.prod_stock.
-- Se manipula SIEMPRE a través de la RPC api_registrar_movimiento_inventario
-- (validada), nunca con UPDATE directo, para mantener la trazabilidad.

CREATE TABLE inventario_movimientos (
  mov_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mov_fecha           timestamptz NOT NULL DEFAULT now(),
  mov_tipo            text NOT NULL
                      CHECK (mov_tipo IN ('entrada','salida','ajuste','anulacion')),
  ing_id              text REFERENCES ingredientes(ing_id) ON DELETE SET NULL,
  prod_id             text REFERENCES productos(prod_id)  ON DELETE SET NULL,
  mov_cantidad        numeric(12,3) NOT NULL CHECK (mov_cantidad >= 0),
  mov_stock_resultante numeric(12,3),
  mov_motivo          text,
  mov_ref_id          text,            -- ped_id, fact_id u otra referencia
  usu_id              text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (ing_id IS NOT NULL OR prod_id IS NOT NULL)   -- exactamente una de las dos
);

-- ── 2.11 NUEVA — Nómina / RRHH completo ────────────────────────────────────
-- Complementa empleados, asistencias, adelantos, saldos y pagos con
-- contratos, bonificaciones y horarios semanales.

CREATE TABLE contratos_empleado (
  contrato_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  emp_id              text NOT NULL REFERENCES empleados(emp_id) ON DELETE CASCADE,
  contrato_tipo       text NOT NULL DEFAULT 'indefinido'
                      CHECK (contrato_tipo IN ('indefinido','fijo','medio tiempo','por obra')),
  contrato_salario    numeric(10,2) NOT NULL DEFAULT 0,
  contrato_fecha_inicio date NOT NULL,
  contrato_fecha_fin    date,
  contrato_activo     boolean NOT NULL DEFAULT true,
  contrato_observaciones text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bonificaciones_empleado (
  bonif_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id              text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  bonif_fecha         date NOT NULL DEFAULT CURRENT_DATE,
  bonif_concepto      text NOT NULL,
  bonif_monto         numeric(10,2) NOT NULL,
  bonif_registrado_por text REFERENCES usuarios(usu_id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE horarios_empleado (
  horario_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usu_id       text NOT NULL REFERENCES usuarios(usu_id) ON DELETE CASCADE,
  dia_semana   integer NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),  -- 1 = lunes
  hora_inicio  time NOT NULL,
  hora_fin     time NOT NULL,
  horario_activo boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usu_id, dia_semana, hora_inicio)
);

-- ── 2.12 NUEVA — Logs de recepción de API (backend Fastify) ───────────────
-- Registro de lo que el backend recibe/envía y errores: permite medir
-- rendimiento y auditar la recepción de información.

CREATE TABLE log_api (
  log_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  endpoint    text NOT NULL,
  http_metodo text NOT NULL,
  http_status integer,
  latencia_ms integer,
  usu_id      text,
  ip          text,
  user_agent  text,
  request_id  text,
  detalle     jsonb,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE log_errores (
  error_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo    text,
  mensaje   text,
  stack     text,
  endpoint  text,
  usu_id    text,
  ip        text,
  detalle   jsonb,
  creado_en timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. ÍNDICES
-- ============================================================================

CREATE INDEX ix_pedidos_estado_fecha   ON pedidos (ped_estado, ped_fecha);
CREATE INDEX ix_pedidos_created        ON pedidos (ped_created_at);
CREATE INDEX ix_pedidos_mesa           ON pedidos (mes_id);
CREATE INDEX ix_pedidos_usuario        ON pedidos (usu_id);
CREATE INDEX ix_pedidos_cobrado_en     ON pedidos (ped_cobrado_en);
CREATE INDEX ix_detalle_pedidos_pedido ON detalle_pedidos (ped_id);
CREATE INDEX ix_detalle_pedidos_plato  ON detalle_pedidos (plat_id);
CREATE INDEX ix_detexcl_linea          ON det_exclusiones (detped_id);
CREATE INDEX ix_detopc_linea           ON det_opciones_elegidas (detped_id);
CREATE INDEX ix_facturas_pedido        ON facturas (ped_id);
CREATE INDEX ix_facturas_fecha         ON facturas (fact_fecha);
CREATE INDEX ix_detfact_factura        ON detalle_facturas (fact_id);
CREATE INDEX ix_pagos_factura          ON pagos (fact_id);
CREATE INDEX ix_gastos_fecha           ON gastos (gast_fecha);
CREATE INDEX ix_historial_pedido       ON historial_pedido (ped_id, hist_fecha);
CREATE INDEX ix_sesiones_expira        ON sesiones_staff (expira_en);
CREATE INDEX ix_sesion_jwt_expira      ON sesion_jwt (expira_en);
CREATE INDEX ix_usuarios_email         ON usuarios (lower(usu_email));
CREATE INDEX ix_platos_categoria       ON platos (cat_id);
CREATE INDEX ix_mensajes_leido         ON mensajes (mens_leido);
CREATE INDEX ix_pagos_empleado_usuario ON pagos_empleado (usu_id, created_at);

-- Índices complementarios: rendimiento de consultas, reportes y recepción
CREATE INDEX ix_pagos_metodo_fecha    ON pagos (metodo_id, pago_fecha);
CREATE INDEX ix_pagos_metodo_factura  ON pagos (metodo_id, fact_id);
CREATE INDEX ix_facturas_fecha_estado ON facturas (fact_fecha, fact_estado);
CREATE INDEX ix_detfact_plato         ON detalle_facturas (plat_id);
CREATE INDEX ix_gastos_categoria      ON gastos (gast_categoria_id);
CREATE INDEX ix_gastos_fecha_metodo   ON gastos (gast_fecha, gast_metodo_pago);
CREATE INDEX ix_adelantos_usuario     ON adelantos_empleado (usu_id, adel_fecha);
CREATE INDEX ix_descuentos_usuario    ON descuentos_empleado (usu_id, desc_fecha);
CREATE INDEX ix_saldos_usuario        ON saldos_pendientes_empleado (usu_id, sp_fecha);
CREATE INDEX ix_pling_ingrediente     ON plato_ingredientes (ing_id);
CREATE INDEX ix_ringr_receta          ON receta_ingredientes (rec_id);
CREATE INDEX ix_push_usuario          ON push_subscripciones (usu_id);
CREATE INDEX ix_productos_stock       ON productos (prod_disponible, prod_stock);
CREATE INDEX ix_ingredientes_nombre   ON ingredientes (lower(ing_nombre));
CREATE INDEX ix_platos_nombre         ON platos (lower(plat_nombre));
CREATE INDEX ix_mensajes_enviado      ON mensajes (mens_enviado_en);
CREATE INDEX ix_notificaciones_usuario ON notificaciones (usu_id, notif_leida, created_at);
CREATE INDEX ix_reservas_fecha_estado ON reservas (reserva_fecha, reserva_estado);
CREATE INDEX ix_movinv_ref            ON inventario_movimientos (mov_ref_id, mov_tipo);
CREATE INDEX ix_movinv_item           ON inventario_movimientos (ing_id, prod_id);
CREATE INDEX ix_contratos_empleado    ON contratos_empleado (emp_id, contrato_activo);
CREATE INDEX ix_horarios_usuario      ON horarios_empleado (usu_id, dia_semana);
CREATE INDEX ix_logapi_fecha          ON log_api (creado_en, endpoint);
CREATE INDEX ix_logerr_fecha          ON log_errores (creado_en);
CREATE INDEX ix_audit_entidad         ON audit_log (entidad, entidad_id);
CREATE INDEX ix_audit_usuario         ON audit_log (usu_id, creado_en);

-- ============================================================================
-- 4. VISTAS DE REPORTES Y MÉTRICAS
-- ============================================================================
-- Consultas precalculadas para lectura rápida (dashboard y reportes del
-- backend). Solo leen; no afectan al funcionamiento del sistema actual.

-- Ventas por día (efectivo neto y por método de pago)
CREATE VIEW v_ventas_diarias AS
SELECT (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date AS fecha,
       count(DISTINCT f.fact_id)::integer AS num_facturas,
       COALESCE(sum(f.fact_subtotal),0) AS subtotal,
       COALESCE(sum(f.fact_iva),0)       AS iva,
       COALESCE(sum(f.fact_total),0)     AS total,
       COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = 'met001'),0) AS efectivo_neto,
       COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = 'met002'),0) AS targeta_credito,
       COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = 'met003'),0) AS tarjeta_debito,
       COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = 'met004'),0) AS transferencia
FROM facturas f
LEFT JOIN pagos pg ON pg.fact_id = f.fact_id
GROUP BY 1;

-- Gastos por día según método
CREATE VIEW v_gastos_diarios AS
SELECT gast_fecha AS fecha,
       COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'efectivo'),0)      AS efectivo,
       COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'transferencia'),0) AS transferencia,
       COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'externo'),0)       AS externo,
       COALESCE(sum(gast_monto),0) AS total
FROM gastos
GROUP BY 1;

-- Resultado diario: ventas − gastos
CREATE VIEW v_resultado_diario AS
SELECT COALESCE(v.fecha, g.fecha)   AS fecha,
       COALESCE(v.num_facturas,0)   AS num_facturas,
       COALESCE(v.total,0)          AS ventas,
       COALESCE(g.total,0)          AS gastos,
       COALESCE(v.total,0) - COALESCE(g.total,0) AS neto
FROM v_ventas_diarias v
FULL JOIN v_gastos_diarios g USING (fecha)
ORDER BY 1 DESC;

-- Ventas por categoría de plato
CREATE VIEW v_ventas_por_categoria AS
SELECT c.cat_nombre,
       (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date AS fecha,
       sum(df.detfact_cantidad)::bigint AS cantidad,
       sum(df.detfact_subtotal)          AS total
FROM detalle_facturas df
JOIN facturas f ON f.fact_id = df.fact_id
LEFT JOIN platos p      ON p.plat_id = df.plat_id
LEFT JOIN categorias c  ON c.cat_id  = p.cat_id
GROUP BY 1, 2;

-- Ranking de platos vendidos
CREATE VIEW v_top_platos AS
SELECT p.plat_id,
       p.plat_nombre,
       c.cat_nombre,
       sum(df.detfact_cantidad)::bigint   AS cantidad_vendida,
       sum(df.detfact_subtotal)           AS total_vendido
FROM detalle_facturas df
JOIN platos p     ON p.plat_id = df.plat_id
LEFT JOIN categorias c ON c.cat_id = p.cat_id
GROUP BY p.plat_id, p.plat_nombre, c.cat_nombre
ORDER BY cantidad_vendida DESC, total_vendido DESC;

-- Utilidad mensual (ventas − gastos del mismo mes)
CREATE VIEW v_utilidad_mensual AS
WITH ventas_mes AS (
  SELECT to_char(fact_fecha, 'YYYY-MM') AS mes, sum(fact_total) AS ventas
  FROM facturas
  GROUP BY 1
),
gastos_mes AS (
  SELECT to_char(gast_fecha, 'YYYY-MM') AS mes, sum(gast_monto) AS gastos
  FROM gastos
  GROUP BY 1
)
SELECT COALESCE(v.mes, g.mes)        AS mes,
       COALESCE(v.ventas, 0)        AS ventas,
       COALESCE(g.gastos, 0)        AS gastos,
       COALESCE(v.ventas,0) - COALESCE(g.gastos,0) AS utilidad
FROM ventas_mes v
FULL JOIN gastos_mes g USING (mes)
ORDER BY 1 DESC;

-- Resumen de cierres de caja
CREATE VIEW v_resumen_caja AS
SELECT cierre_fecha,
       cierre_fondo_inicial,
       cierre_efectivo_ventas,
       cierre_gastos_caja,
       cierre_efectivo_esperado,
       cierre_efectivo_contado,
       cierre_diferencia,
       cierre_notas,
       cierre_usu_id
FROM cierres_caja;

-- Estado del inventario (ingredientes y productos con stock)
CREATE VIEW v_estado_inventario AS
SELECT ing_id AS item_id, ing_nombre AS item_nombre, ing_stock AS stock, 'ingrediente' AS tipo
FROM ingredientes
UNION ALL
SELECT pr.prod_id, p.plat_nombre, pr.prod_stock::numeric(12,3), 'producto'
FROM productos pr
JOIN platos p ON p.plat_id = pr.plat_id
ORDER BY 4, 2;

-- Pantalla de cocina: pedidos activos con sus líneas y exclusiones
CREATE VIEW v_pedidos_cocina AS
SELECT p.ped_id,
       p.mes_id,
       p.ped_fecha,
       p.ped_hora,
       p.ped_para_llevar,
       p.ped_prioridad,
       p.ped_nombre_invitado,
       p.ped_creado_rol,
       p.ped_estado,
       COALESCE(jsonb_agg(
         jsonb_build_object(
           'plat_nombre', coalesce(pl.plat_nombre,'Ítem'),
           'cantidad',    d.detped_cantidad,
           'para_llevar', d.detped_para_llevar,
           'exclusiones', E.exclusiones
         )
       ) FILTER (WHERE d.detped_id IS NOT NULL), '[]'::jsonb) AS items
FROM pedidos p
LEFT JOIN detalle_pedidos d   ON d.ped_id = p.ped_id
LEFT JOIN platos pl           ON pl.plat_id = d.plat_id
LEFT JOIN LATERAL (
  SELECT COALESCE(array_agg(i.ing_nombre ORDER BY i.ing_nombre), ARRAY[]::text[]) AS exclusiones
  FROM det_exclusiones de
  JOIN ingredientes i ON i.ing_id = de.ing_id
  WHERE de.detped_id = d.detped_id
) E ON true
WHERE p.ped_estado IN ('pendiente','en_proceso')
GROUP BY p.ped_id, p.mes_id, p.ped_fecha, p.ped_hora, p.ped_para_llevar,
         p.ped_prioridad, p.ped_nombre_invitado, p.ped_creado_rol, p.ped_estado;

-- Nómina por empleado: días del período y valor pendiente
CREATE VIEW v_nomina_empleado AS
SELECT u.usu_id,
       u.usu_nombre,
       u.usu_apellido,
       e.emp_id,
       e.emp_cargo,
       e.emp_pago_dia,
       a.asis_fecha,
       a.asis_entrada,
       a.asis_salida,
       a.asis_pagado,
       CASE WHEN a.asis_pagado THEN 0 ELSE COALESCE(e.emp_pago_dia,0) END AS valor_dia
FROM usuarios u
JOIN empleados e ON e.usu_id = u.usu_id
JOIN asistencias a ON a.usu_id = u.usu_id;

-- ============================================================================
-- 5. TRIGGERS
-- ============================================================================

-- Bitácora automática de cambios de estado de pedidos
CREATE OR REPLACE FUNCTION trg_historial_pedido()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO historial_pedido (ped_id, hist_estado_anterior, hist_estado_nuevo, hist_motivo)
    VALUES (NEW.ped_id, NULL, NEW.ped_estado, NULL);
  ELSIF NEW.ped_estado IS DISTINCT FROM OLD.ped_estado THEN
    INSERT INTO historial_pedido
      (ped_id, hist_estado_anterior, hist_estado_nuevo, hist_usuario, hist_motivo)
    VALUES
      (NEW.ped_id, OLD.ped_estado, NEW.ped_estado,
       COALESCE(NEW.ped_anulado_por, NEW.ped_cobrado_por),
       NEW.ped_motivo_anulacion);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_historial_pedido ON pedidos;
CREATE TRIGGER t_historial_pedido
AFTER INSERT OR UPDATE OF ped_estado ON pedidos
FOR EACH ROW EXECUTE FUNCTION trg_historial_pedido();

-- Marca de actualización de stock
CREATE OR REPLACE FUNCTION trg_prod_updated()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.prod_updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_prod_updated ON productos;
CREATE TRIGGER t_prod_updated BEFORE UPDATE ON productos
FOR EACH ROW EXECUTE FUNCTION trg_prod_updated();

-- Auditoría automática en tablas críticas (complemento; no altera RPCs).
-- La columna PK de la tabla se pasa como argumento (ej. 'ped_id').
CREATE OR REPLACE FUNCTION trg_audit_generico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ent_id text;
  v_usu    text;
  v_row    jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_row    := to_jsonb(OLD);
    v_ent_id := v_row ->> TG_ARGV[0];
    v_usu    := v_row ->> 'usu_id';
    INSERT INTO audit_log (usu_id, accion, entidad, entidad_id, detalle)
    VALUES (NULLIF(v_usu,''), 'DELETE', TG_TABLE_NAME, NULLIF(v_ent_id,''), v_row);
    RETURN OLD;
  END IF;

  v_row    := to_jsonb(NEW);
  v_ent_id := v_row ->> TG_ARGV[0];
  v_usu    := v_row ->> 'usu_id';
  INSERT INTO audit_log (usu_id, accion, entidad, entidad_id, detalle)
  VALUES (NULLIF(v_usu,''), TG_OP, TG_TABLE_NAME, NULLIF(v_ent_id,''), v_row);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_audit_pedidos ON pedidos;
CREATE TRIGGER t_audit_pedidos AFTER INSERT OR UPDATE OR DELETE ON pedidos
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('ped_id');

DROP TRIGGER IF EXISTS t_audit_facturas ON facturas;
CREATE TRIGGER t_audit_facturas AFTER INSERT OR UPDATE OR DELETE ON facturas
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('fact_id');

DROP TRIGGER IF EXISTS t_audit_pagos ON pagos;
CREATE TRIGGER t_audit_pagos AFTER INSERT OR UPDATE OR DELETE ON pagos
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('pago_id');

DROP TRIGGER IF EXISTS t_audit_gastos ON gastos;
CREATE TRIGGER t_audit_gastos AFTER INSERT OR UPDATE OR DELETE ON gastos
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('gast_id');

DROP TRIGGER IF EXISTS t_audit_usuarios ON usuarios;
CREATE TRIGGER t_audit_usuarios AFTER INSERT OR UPDATE OR DELETE ON usuarios
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('usu_id');

DROP TRIGGER IF EXISTS t_audit_productos ON productos;
CREATE TRIGGER t_audit_productos AFTER INSERT OR UPDATE OR DELETE ON productos
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('prod_id');

DROP TRIGGER IF EXISTS t_audit_empleados ON empleados;
CREATE TRIGGER t_audit_empleados AFTER INSERT OR UPDATE OR DELETE ON empleados
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('emp_id');

DROP TRIGGER IF EXISTS t_audit_reservas ON reservas;
CREATE TRIGGER t_audit_reservas AFTER INSERT OR UPDATE OR DELETE ON reservas
FOR EACH ROW EXECUTE FUNCTION trg_audit_generico('reserva_id');

-- updated_at automático en tablas nuevas que lo usan
CREATE OR REPLACE FUNCTION trg_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_config_updated ON config_sistema;
CREATE TRIGGER t_config_updated BEFORE UPDATE ON config_sistema
FOR EACH ROW EXECUTE FUNCTION trg_updated_at();

DROP TRIGGER IF EXISTS t_contrato_updated ON contratos_empleado;
CREATE TRIGGER t_contrato_updated BEFORE UPDATE ON contratos_empleado
FOR EACH ROW EXECUTE FUNCTION trg_updated_at();

COMMIT;

-- ============================================================================
-- 6. FUNCIONES RPC (sistema actual + nuevas api_*)
-- ============================================================================
-- Todas SECURITY DEFINER (la API/RLS no necesita permisos directos) y todas
-- las sensibles validan p_token contra sesiones_staff + rol, igual que hoy.

BEGIN;

-- ── 5.1 Utilidad de sesión ─────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION sesion_staff(p_token text, p_roles text[])
RETURNS TABLE (s_usu_id text, s_rol text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.usu_id, s.rol
  FROM sesiones_staff s
  WHERE s.token = p_token
    AND s.expira_en > now()
    AND (p_roles IS NULL OR s.rol = ANY(p_roles));
END;
$$;

-- ── 5.2 Autenticación ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION verificar_estado_usuario(p_usuario text)
RETURNS TABLE (activo boolean, usu_id text, usu_nombre text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT u.usu_activo, u.usu_id, u.usu_nombre
  FROM usuarios u
  WHERE u.usu_usuario = p_usuario OR lower(u.usu_email) = lower(p_usuario);
END;
$$;

CREATE OR REPLACE FUNCTION verificar_login(p_usuario text, p_password text)
RETURNS TABLE (
  usu_id text, usu_nombre text, usu_apellido text, usu_email text,
  usu_telefono text, usu_usuario text, rol_nombre text, roles text[],
  sesion_token text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario usuarios%ROWTYPE;
  v_token    text;
BEGIN
  SELECT * INTO v_usuario
  FROM usuarios u
  WHERE u.usu_usuario = p_usuario OR lower(u.usu_email) = lower(p_usuario);

  -- crypt() lanza excepción si el formato es inválido; se captura abajo
  IF v_usuario.usu_id IS NULL
     OR NOT v_usuario.usu_activo
     OR v_usuario.usu_password IS NULL
     OR crypt(p_password, v_usuario.usu_password) <> v_usuario.usu_password THEN
    RETURN;
  END IF;

  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO sesiones_staff (token, usu_id, rol, expira_en)
  VALUES (v_token, v_usuario.usu_id,
          COALESCE(v_usuario.usu_rol, 'usuario'),
          now() + interval '12 hours');

  UPDATE usuarios SET usu_ultimo_login = now() WHERE usu_id = v_usuario.usu_id;

  usu_id       := v_usuario.usu_id;
  usu_nombre   := v_usuario.usu_nombre;
  usu_apellido := v_usuario.usu_apellido;
  usu_email    := v_usuario.usu_email;
  usu_telefono := v_usuario.usu_telefono;
  usu_usuario  := v_usuario.usu_usuario;
  rol_nombre   := COALESCE(v_usuario.usu_rol, 'usuario');
  roles        := COALESCE((SELECT array_agg(r.rol_nombre)
                            FROM usuario_rol ur
                            JOIN roles r ON r.rol_id = ur.rol_id
                            WHERE ur.usu_id = v_usuario.usu_id), ARRAY[COALESCE(v_usuario.usu_rol,'usuario')]);
  sesion_token := v_token;
  RETURN NEXT;
EXCEPTION WHEN others THEN
  -- contraseña con formato hash inválido: login fallido, sin error HTTP
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION registrar_usuario(
  p_usuario text, p_email text, p_nombre text, p_apellido text,
  p_telefono text, p_password text, p_rol_id text, p_direccion text
)
RETURNS TABLE (ok boolean, msg text, usu_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id text;
BEGIN
  IF length(p_password) < 4 THEN
    ok := false; msg := 'La contraseña debe tener al menos 4 caracteres.'; RETURN NEXT; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM usuarios WHERE usu_usuario = p_usuario) THEN
    ok := false; msg := 'El nombre de usuario ya existe.'; RETURN NEXT; RETURN;
  END IF;
  IF p_email IS NOT NULL AND EXISTS (SELECT 1 FROM usuarios WHERE lower(usu_email) = lower(p_email)) THEN
    ok := false; msg := 'El correo ya está registrado.'; RETURN NEXT; RETURN;
  END IF;

  v_id := gen_prefijo('seq_usu', 'usu');
  INSERT INTO usuarios (usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email,
                        usu_telefono, usu_password, usu_direccion, usu_rol)
  VALUES (v_id, p_usuario, p_nombre, COALESCE(p_apellido,''), NULLIF(p_email,''),
          NULLIF(p_telefono,''), crypt(p_password, gen_salt('bf')),
          COALESCE(p_direccion,''), 'usuario');

  INSERT INTO usuario_rol (usu_id, rol_id)
  VALUES (v_id, COALESCE(p_rol_id, 'rol004'))
  ON CONFLICT DO NOTHING;

  ok := true; msg := 'ok'; usu_id := v_id; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION login_con_google(p_email text, p_nombre text)
RETURNS TABLE (
  usu_id text, usu_nombre text, usu_apellido text, usu_email text,
  usu_usuario text, rol_nombre text, usu_activo boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario usuarios%ROWTYPE;
  v_base text;
  v_intento int := 0;
  v_id text;
BEGIN
  SELECT * INTO v_usuario FROM usuarios u WHERE lower(u.usu_email) = lower(p_email);

  IF v_usuario.usu_id IS NULL THEN
    -- crear cuenta vinculada a Google (contraseña aleatoria inutilizable)
    v_base := regexp_replace(split_part(p_email, '@', 1), '[^a-zA-Z0-9]', '', 'g');
    v_id := gen_prefijo('seq_usu', 'usu');
    WHILE EXISTS (SELECT 1 FROM usuarios WHERE usu_usuario = v_base) LOOP
      v_intento := v_intento + 1;
      EXIT WHEN v_intento > 50;
      v_base := v_base || v_intento::text;
    END LOOP;

    INSERT INTO usuarios (usu_id, usu_usuario, usu_nombre, usu_email, usu_password, usu_rol, usu_google)
    VALUES (v_id, v_base, COALESCE(NULLIF(p_nombre,''), split_part(p_email,'@',1)),
            lower(p_email), crypt(encode(gen_random_bytes(24),'hex'), gen_salt('bf')),
            'usuario', true);
    INSERT INTO usuario_rol (usu_id, rol_id) VALUES (v_id, 'rol004');
    SELECT * INTO v_usuario FROM usuarios WHERE usu_id = v_id;
  END IF;

  usu_id      := v_usuario.usu_id;
  usu_nombre  := v_usuario.usu_nombre;
  usu_apellido := v_usuario.usu_apellido;
  usu_email   := v_usuario.usu_email;
  usu_usuario := v_usuario.usu_usuario;
  rol_nombre  := COALESCE(v_usuario.usu_rol, 'usuario');
  usu_activo  := v_usuario.usu_activo;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION cambiar_modo_sesion(p_token text, p_rol_nombre text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.usu_id INTO v_usu
  FROM sesiones_staff s
  WHERE s.token = p_token AND s.expira_en > now();

  IF v_usu IS NULL THEN
    ok := false; msg := 'Sesión inválida.'; RETURN NEXT; RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM usuario_rol ur
    JOIN roles r ON r.rol_id = ur.rol_id
    WHERE ur.usu_id = v_usu AND r.rol_nombre = p_rol_nombre
  ) AND NOT EXISTS (
    SELECT 1 FROM usuarios u WHERE u.usu_id = v_usu AND u.usu_rol = p_rol_nombre
  ) THEN
    ok := false; msg := 'No tienes ese rol asignado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE sesiones_staff SET rol = p_rol_nombre WHERE token = p_token;
  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION cerrar_sesion_staff(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM sesiones_staff WHERE token = p_token;
END;
$$;

CREATE OR REPLACE FUNCTION cambiar_password(p_id text, p_pass_actual text, p_pass_nueva text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_hash text;
BEGIN
  SELECT usu_password INTO v_hash FROM usuarios WHERE usu_id = p_id;

  IF v_hash IS NULL OR crypt(p_pass_actual, v_hash) <> v_hash THEN
    ok := false; msg := 'La contraseña actual no es correcta.'; RETURN NEXT; RETURN;
  END IF;
  IF length(p_pass_nueva) < 4 THEN
    ok := false; msg := 'La contraseña debe tener al menos 4 caracteres.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE usuarios
  SET usu_password = crypt(p_pass_nueva, gen_salt('bf'))
  WHERE usu_id = p_id;

  DELETE FROM sesiones_staff WHERE usu_id = p_id;  -- cierra las otras sesiones

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Devuelve usuarios SIN contraseña (mismo shape que el sistema actual)
CREATE OR REPLACE FUNCTION listar_usuarios()
RETURNS TABLE (
  usu_id text, usu_usuario text, usu_nombre text, usu_apellido text,
  usu_email text, usu_telefono text, usu_direccion text, usu_activo boolean,
  rol text, roles text[]
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.usu_id, u.usu_usuario, u.usu_nombre, u.usu_apellido,
         u.usu_email, u.usu_telefono, u.usu_direccion, u.usu_activo,
         COALESCE(u.usu_rol, 'usuario') AS rol,
         COALESCE((SELECT array_agg(r.rol_nombre)
                   FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                   WHERE ur.usu_id = u.usu_id),
                  ARRAY[COALESCE(u.usu_rol,'usuario')]) AS roles
  FROM usuarios u
  ORDER BY u.usu_nombre, u.usu_apellido;
$$;

CREATE OR REPLACE FUNCTION cambiar_rol_usuario(p_usu_id text, p_rol_id text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_nombre text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM roles WHERE rol_id = p_rol_id) THEN
    ok := false; msg := 'Rol inexistente.'; RETURN NEXT; RETURN;
  END IF;

  DELETE FROM usuario_rol WHERE usu_id = p_usu_id;
  INSERT INTO usuario_rol (usu_id, rol_id) VALUES (p_usu_id, p_rol_id);

  SELECT rol_nombre INTO v_nombre FROM roles WHERE rol_id = p_rol_id;
  UPDATE usuarios SET usu_rol = v_nombre WHERE usu_id = p_usu_id;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION cambiar_estado_usuario(p_usu_id text, p_activo boolean)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE usuarios SET usu_activo = p_activo WHERE usu_id = p_usu_id;
  IF NOT p_activo THEN
    DELETE FROM sesiones_staff WHERE usu_id = p_usu_id;  -- cierre forzado
    UPDATE sesiones_staff SET expira_en = now() WHERE usu_id = p_usu_id;
  END IF;
  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- ── 5.3 Ventas ─────────────────────────────────────────────────────────────

-- Cobro atómico: pedido → factura + detalle + pago(s) en una sola transacción.
-- Soporta pago simple (p_metodo_id/p_monto/p_cambio) o mixto (p_pagos jsonb).
CREATE OR REPLACE FUNCTION cobrar_pedido(
  p_token text, p_ped_id text, p_metodo_id text, p_monto numeric,
  p_cambio numeric, p_email text, p_pagos jsonb
)
RETURNS TABLE (ok boolean, msg text, fact_id text, fact_numero text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu       text;
  v_rol       text;
  v_ped       pedidos%ROWTYPE;
  v_fact      text;
  v_numero    text;
  v_pago      jsonb;
  v_monto     numeric;
  v_cambio    numeric;
  v_met       text;
BEGIN
  SELECT s.s_usu_id, s.s_rol INTO v_usu, v_rol
  FROM sesion_staff(p_token, ARRAY['cajero','administrador']) s;

  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  SELECT * INTO v_ped FROM pedidos WHERE ped_id = p_ped_id FOR UPDATE;

  IF v_ped.ped_id IS NULL THEN
    ok := false; msg := 'Pedido no encontrado.'; RETURN NEXT; RETURN;
  END IF;
  IF v_ped.ped_estado NOT IN ('pendiente','en_proceso') THEN
    ok := false; msg := 'El pedido ya fue cobrado o anulado.'; RETURN NEXT; RETURN;
  END IF;

  v_fact  := gen_prefijo('seq_fact', 'fact');
  v_numero := gen_fact_numero();

  INSERT INTO facturas (fact_id, ped_id, usu_id, fact_numero, fact_subtotal,
                        fact_iva, fact_total, fact_estado, fact_email)
  VALUES (v_fact, v_ped.ped_id, v_ped.usu_id, v_numero,
          v_ped.ped_subtotal, v_ped.ped_iva, v_ped.ped_total,
          'emitida', NULLIF(p_email,''));

  INSERT INTO detalle_facturas (fact_id, plat_id, detfact_descripcion,
                                detfact_cantidad, detfact_precio_unit, detfact_subtotal)
  SELECT v_fact, d.plat_id,
         COALESCE(p.plat_nombre, 'Ítem') ||
           CASE WHEN d.detped_para_llevar THEN ' (Para Llevar)' ELSE '' END,
         d.detped_cantidad, d.detped_precio_unit, d.detped_subtotal
  FROM detalle_pedidos d
  LEFT JOIN platos p ON p.plat_id = d.plat_id
  WHERE d.ped_id = p_ped_id;

  IF p_pagos IS NOT NULL AND jsonb_array_length(p_pagos) > 0 THEN
    FOR v_pago IN SELECT * FROM jsonb_array_elements(p_pagos) LOOP
      v_met    := v_pago->>'metodo_id';
      v_monto  := (v_pago->>'monto')::numeric;
      v_cambio := COALESCE((v_pago->>'cambio')::numeric, 0);
      INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio)
      VALUES (v_fact, v_met, v_monto, v_cambio);
    END LOOP;
  ELSE
    v_monto  := COALESCE(p_monto, v_ped.ped_total);
    v_cambio := COALESCE(p_cambio, 0);
    INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio)
    VALUES (v_fact, COALESCE(p_metodo_id, 'met001'), v_monto, v_cambio);
  END IF;

  UPDATE pedidos
  SET ped_estado = 'cobrado',
      ped_cobrado_en = now(),
      ped_cobrado_por = v_usu,
      ped_nombre_invitado = CASE
        WHEN ped_nombre_invitado LIKE 'PL:%' AND COALESCE(ped_para_llevar,false)
          THEN ped_nombre_invitado
        ELSE ped_nombre_invitado END
  WHERE ped_id = p_ped_id;

  ok := true; msg := 'ok'; fact_id := v_fact; fact_numero := v_numero;
  RETURN NEXT;
END;
$$;

-- Divide un pedido pendiente: mueve las líneas elegidas a un pedido nuevo
CREATE OR REPLACE FUNCTION dividir_pedido(p_token text, p_ped_id text, p_items jsonb)
RETURNS TABLE (ok boolean, msg text, ped_id_nuevo text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu   text;
  v_ped   pedidos%ROWTYPE;
  v_nuevo text;
  v_item  jsonb;
  v_linea detalle_pedidos%ROWTYPE;
  v_nuevoid text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['cajero','administrador','mesero']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  SELECT * INTO v_ped FROM pedidos WHERE ped_id = p_ped_id FOR UPDATE;
  IF v_ped.ped_id IS NULL OR v_ped.ped_estado <> 'pendiente' THEN
    ok := false; msg := 'Pedido no disponible para dividir.'; RETURN NEXT; RETURN;
  END IF;

  v_nuevo := gen_prefijo('seq_ped', 'ped');
  INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado,
                       ped_fecha, ped_hora, ped_subtotal, ped_iva, ped_total,
                       ped_para_llevar, ped_creado_rol, ped_prioridad)
  VALUES (v_nuevo, v_ped.mes_id, v_ped.usu_id, v_ped.ped_nombre_invitado,
          'pendiente', CURRENT_DATE, LOCALTIME, 0, 0, 0,
          v_ped.ped_para_llevar, v_ped.ped_creado_rol, v_ped.ped_prioridad);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_linea
    FROM detalle_pedidos
    WHERE detped_id = (v_item->>'detped_id') AND ped_id = p_ped_id
    FOR UPDATE;

    IF v_linea.detped_id IS NULL THEN CONTINUE; END IF;

    IF v_linea.detped_cantidad <= (v_item->>'cantidad')::integer THEN
      -- línea completa: se mueve
      UPDATE detalle_pedidos SET ped_id = v_nuevo WHERE detped_id = v_linea.detped_id;
    ELSE
      -- parcial: se crea línea nueva y se descuenta la original
      v_nuevoid := gen_prefijo('seq_detped', 'detped');
      INSERT INTO detalle_pedidos
        (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit,
         detped_subtotal, detped_para_llevar)
      VALUES (v_nuevoid, v_nuevo, v_linea.plat_id, (v_item->>'cantidad')::integer,
              v_linea.detped_precio_unit,
              round((v_item->>'cantidad')::numeric * v_linea.detped_precio_unit, 2),
              v_linea.detped_para_llevar);

      INSERT INTO det_exclusiones (detped_id, ing_id)
      SELECT v_nuevoid, e.ing_id FROM det_exclusiones e WHERE e.detped_id = v_linea.detped_id;

      INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre)
      SELECT v_nuevoid, o.grupo_id, o.grupo_nombre, o.opcion_id, o.opcion_nombre
      FROM det_opciones_elegidas o WHERE o.detped_id = v_linea.detped_id;

      UPDATE detalle_pedidos
      SET detped_cantidad = detped_cantidad - (v_item->>'cantidad')::integer,
          detped_subtotal = round((detped_cantidad - (v_item->>'cantidad')::numeric)
                                  * detped_precio_unit, 2)
      WHERE detped_id = v_linea.detped_id;
    END IF;
  END LOOP;

  -- recalcular totales de ambos pedidos
  UPDATE pedidos p SET
    ped_subtotal = COALESCE(t.sub, 0),
    ped_total    = COALESCE(t.sub, 0)
  FROM (SELECT ped_id, sum(detped_subtotal) AS sub
        FROM detalle_pedidos
        WHERE ped_id IN (p_ped_id, v_nuevo)
        GROUP BY ped_id) t
  WHERE p.ped_id = t.ped_id;

  ok := true; msg := 'ok'; ped_id_nuevo := v_nuevo; RETURN NEXT;
END;
$$;

-- Anula un pedido pendiente y repone el stock
CREATE OR REPLACE FUNCTION anular_pedido(p_token text, p_ped_id text, p_motivo text DEFAULT NULL)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_ped pedidos%ROWTYPE;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  SELECT * INTO v_ped FROM pedidos WHERE ped_id = p_ped_id FOR UPDATE;
  IF v_ped.ped_id IS NULL THEN
    ok := false; msg := 'Pedido no encontrado.'; RETURN NEXT; RETURN;
  END IF;
  IF v_ped.ped_estado = 'cobrado' THEN
    ok := false; msg := 'No se puede anular un pedido ya cobrado.'; RETURN NEXT; RETURN;
  END IF;
  IF v_ped.ped_estado = 'anulado' THEN
    ok := false; msg := 'El pedido ya está anulado.'; RETURN NEXT; RETURN;
  END IF;

  -- reponer stock
  UPDATE productos pr
  SET prod_stock = prod_stock + d.detped_cantidad
  FROM detalle_pedidos d
  WHERE d.ped_id = p_ped_id AND pr.plat_id = d.plat_id;

  UPDATE pedidos
  SET ped_estado = 'anulado',
      ped_anulado_en = now(),
      ped_anulado_por = v_usu,
      ped_motivo_anulacion = p_motivo
  WHERE ped_id = p_ped_id;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- ── 5.4 Caja y gastos ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION registrar_gasto(
  p_token text, p_descripcion text, p_monto numeric, p_fecha date,
  p_hora time, p_categoria_id uuid, p_metodo_pago text
)
RETURNS TABLE (
  gast_id text, gast_descripcion text, gast_monto numeric, gast_fecha date,
  gast_hora time, usu_id text, gast_categoria_id uuid, gast_metodo_pago text,
  catgast_nombre text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_id  text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['cajero','administrador']) s;
  IF v_usu IS NULL THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  v_id := gen_prefijo('seq_gast', 'gast');
  INSERT INTO gastos (gast_id, usu_id, gast_descripcion, gast_monto, gast_fecha,
                      gast_hora, gast_categoria_id, gast_metodo_pago)
  VALUES (v_id, v_usu, p_descripcion, p_monto, COALESCE(p_fecha, CURRENT_DATE),
          COALESCE(p_hora, LOCALTIME), p_categoria_id,
          COALESCE(p_metodo_pago, 'efectivo'));

  RETURN QUERY
  SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora,
         g.usu_id, g.gast_categoria_id, g.gast_metodo_pago, c.catgast_nombre
  FROM gastos g
  LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id
  WHERE g.gast_id = v_id;
END;
$$;

CREATE OR REPLACE FUNCTION eliminar_gasto_staff(p_token text, p_gasto_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['cajero','administrador']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  DELETE FROM gastos WHERE gast_id = p_gasto_id;
END;
$$;

-- Cierre de caja: esperado = fondo + efectivo(ventas netas) − gastos en efectivo
CREATE OR REPLACE FUNCTION cerrar_caja(
  p_token text, p_fecha date, p_fondo_inicial numeric,
  p_efectivo_contado numeric, p_notas text
)
RETURNS TABLE (
  cierre_id uuid, cierre_fecha date, cierre_fondo_inicial numeric,
  cierre_efectivo_ventas numeric, cierre_gastos_caja numeric,
  cierre_efectivo_esperado numeric, cierre_efectivo_contado numeric,
  cierre_diferencia numeric, cierre_notas text, cierre_usu_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu      text;
  v_ventas   numeric := 0;
  v_gastos   numeric := 0;
  v_esperado numeric;
  v_id       uuid;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['cajero','administrador']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  -- efectivo neto del día (monto − cambio, solo método efectivo)
  SELECT COALESCE(sum(pg.pago_monto - pg.pago_cambio), 0) INTO v_ventas
  FROM pagos pg
  JOIN facturas f ON f.fact_id = pg.fact_id
  WHERE pg.metodo_id = 'met001'
    AND (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date = p_fecha;

  SELECT COALESCE(sum(g.gast_monto), 0) INTO v_gastos
  FROM gastos g
  WHERE g.gast_fecha = p_fecha
    AND g.gast_metodo_pago = 'efectivo';

  v_esperado := COALESCE(p_fondo_inicial,0) + v_ventas - v_gastos;

  INSERT INTO cierres_caja (cierre_id, cierre_fecha, cierre_fondo_inicial,
    cierre_efectivo_ventas, cierre_gastos_caja, cierre_efectivo_esperado,
    cierre_efectivo_contado, cierre_diferencia, cierre_notas, cierre_usu_id)
  VALUES (gen_random_uuid(), p_fecha, COALESCE(p_fondo_inicial,0),
          v_ventas, v_gastos, v_esperado, COALESCE(p_efectivo_contado,0),
          COALESCE(p_efectivo_contado,0) - v_esperado, p_notas, v_usu)
  ON CONFLICT (cierre_fecha) DO UPDATE SET
    cierre_fondo_inicial   = EXCLUDED.cierre_fondo_inicial,
    cierre_efectivo_ventas = EXCLUDED.cierre_efectivo_ventas,
    cierre_gastos_caja     = EXCLUDED.cierre_gastos_caja,
    cierre_efectivo_esperado = EXCLUDED.cierre_efectivo_esperado,
    cierre_efectivo_contado  = EXCLUDED.cierre_efectivo_contado,
    cierre_diferencia      = EXCLUDED.cierre_diferencia,
    cierre_notas           = EXCLUDED.cierre_notas,
    cierre_usu_id          = EXCLUDED.cierre_usu_id
  RETURNING cierres_caja.cierre_id INTO v_id;

  RETURN QUERY
  SELECT c.cierre_id, c.cierre_fecha, c.cierre_fondo_inicial, c.cierre_efectivo_ventas,
         c.cierre_gastos_caja, c.cierre_efectivo_esperado, c.cierre_efectivo_contado,
         c.cierre_diferencia, c.cierre_notas, c.cierre_usu_id
  FROM cierres_caja c WHERE c.cierre_id = v_id;
END;
$$;

-- ── 5.5 Mensajes (bandeja admin) ───────────────────────────────────────────

CREATE OR REPLACE FUNCTION admin_listar_mensajes(p_token text)
RETURNS TABLE (
  mens_id text, mens_nombre text, mens_email text, mens_telefono text,
  mens_mensaje text, mens_leido boolean, mens_enviado_en timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.mens_id, m.mens_nombre, m.mens_email, m.mens_telefono,
         m.mens_mensaje, m.mens_leido, m.mens_enviado_en
  FROM mensajes m
  WHERE EXISTS (SELECT 1 FROM sesion_staff(p_token,
                 ARRAY['administrador','cajero']) s)
  ORDER BY m.mens_enviado_en DESC;
$$;

CREATE OR REPLACE FUNCTION admin_marcar_mensaje_leido(p_token text, p_mens_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  UPDATE mensajes SET mens_leido = true WHERE mens_id = p_mens_id;
END;
$$;

CREATE OR REPLACE FUNCTION admin_contar_mensajes_no_leidos(p_token text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text; v_n int;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RETURN 0; END IF;

  SELECT count(*) INTO v_n FROM mensajes WHERE mens_leido = false;
  RETURN COALESCE(v_n, 0);
END;
$$;

-- ── 5.6 Empleados ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION listar_empleados()
RETURNS TABLE (
  emp_id text, usu_id text, emp_cargo text, emp_fecha_ingreso date,
  emp_activo boolean, emp_observaciones text, emp_pago_dia numeric,
  usu_nombre text, usu_apellido text, usu_email text, usu_usuario text,
  usu_telefono text, usu_activo boolean, roles text[], rol_ids text[]
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.emp_id, e.usu_id, e.emp_cargo, e.emp_fecha_ingreso, e.emp_activo,
         e.emp_observaciones, e.emp_pago_dia,
         u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_usuario,
         u.usu_telefono, u.usu_activo,
         COALESCE((SELECT array_agg(r.rol_nombre)
                   FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                   WHERE ur.usu_id = u.usu_id), ARRAY[]::text[]) AS roles,
         COALESCE((SELECT array_agg(ur.rol_id)
                   FROM usuario_rol ur WHERE ur.usu_id = u.usu_id),
                  ARRAY[]::text[]) AS rol_ids
  FROM empleados e
  JOIN usuarios u ON u.usu_id = e.usu_id
  ORDER BY u.usu_nombre, u.usu_apellido;
$$;

CREATE OR REPLACE FUNCTION crear_empleado(
  p_nombre text, p_apellido text, p_email text, p_telefono text,
  p_usuario text, p_password text, p_rol_ids text[], p_cargo text,
  p_fecha_ingreso date, p_observaciones text, p_pago_dia numeric
)
RETURNS TABLE (ok boolean, msg text, emp_id text, usu_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_emp text;
  v_rol text;
BEGIN
  IF length(COALESCE(p_password,'')) < 4 THEN
    ok := false; msg := 'La contraseña debe tener al menos 4 caracteres.'; RETURN NEXT; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM usuarios WHERE usu_usuario = p_usuario) THEN
    ok := false; msg := 'El nombre de usuario ya existe.'; RETURN NEXT; RETURN;
  END IF;
  IF p_email IS NOT NULL AND EXISTS
     (SELECT 1 FROM usuarios WHERE lower(usu_email) = lower(p_email)) THEN
    ok := false; msg := 'El correo ya está registrado.'; RETURN NEXT; RETURN;
  END IF;

  v_usu := gen_prefijo('seq_usu', 'usu');
  INSERT INTO usuarios (usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email,
                        usu_telefono, usu_password, usu_rol)
  VALUES (v_usu, p_usuario, p_nombre, COALESCE(p_apellido,''), NULLIF(p_email,''),
          NULLIF(p_telefono,''), crypt(p_password, gen_salt('bf')), 'cajero');

  FOREACH v_rol IN ARRAY COALESCE(p_rol_ids, ARRAY['rol002']::text[]) LOOP
    INSERT INTO usuario_rol (usu_id, rol_id) VALUES (v_usu, v_rol)
    ON CONFLICT DO NOTHING;
  END LOOP;

  -- usu_rol principal = primer rol asignado
  SELECT r.rol_nombre INTO v_rol
  FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
  WHERE ur.usu_id = v_usu ORDER BY r.rol_nombre LIMIT 1;
  UPDATE usuarios SET usu_rol = COALESCE(v_rol, 'cajero') WHERE usu_id = v_usu;

  v_emp := gen_prefijo('seq_emp', 'emp');
  INSERT INTO empleados (emp_id, usu_id, emp_cargo, emp_fecha_ingreso,
                         emp_observaciones, emp_pago_dia)
  VALUES (v_emp, v_usu, COALESCE(p_cargo,''), p_fecha_ingreso,
          COALESCE(p_observaciones,''), p_pago_dia);

  ok := true; msg := 'ok'; emp_id := v_emp; usu_id := v_usu; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION actualizar_empleado(
  p_emp_id text, p_cargo text, p_rol_ids text[], p_observaciones text,
  p_pago_dia numeric, p_nombre text, p_apellido text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_rol text;
  v_principal text;
BEGIN
  SELECT usu_id INTO v_usu FROM empleados WHERE emp_id = p_emp_id;
  IF v_usu IS NULL THEN
    ok := false; msg := 'Empleado no encontrado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE empleados
  SET emp_cargo = COALESCE(p_cargo, emp_cargo),
      emp_observaciones = COALESCE(p_observaciones, emp_observaciones),
      emp_pago_dia = p_pago_dia
  WHERE emp_id = p_emp_id;

  UPDATE usuarios
  SET usu_nombre = COALESCE(p_nombre, usu_nombre),
      usu_apellido = COALESCE(p_apellido, usu_apellido)
  WHERE usu_id = v_usu;

  -- reasignar roles si se enviaron
  IF p_rol_ids IS NOT NULL THEN
    DELETE FROM usuario_rol WHERE usu_id = v_usu;
    FOREACH v_rol IN ARRAY p_rol_ids LOOP
      INSERT INTO usuario_rol (usu_id, rol_id) VALUES (v_usu, v_rol)
      ON CONFLICT DO NOTHING;
    END LOOP;

    SELECT r.rol_nombre INTO v_principal
    FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
    WHERE ur.usu_id = v_usu ORDER BY r.rol_nombre LIMIT 1;
    UPDATE usuarios SET usu_rol = COALESCE(v_principal, usu_rol) WHERE usu_id = v_usu;
  END IF;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION eliminar_empleado(p_emp_id text, p_usu_id text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM empleados WHERE emp_id = p_emp_id;

  -- la cuenta de usuario solo se elimina si nada más la referencia
  IF NOT EXISTS (SELECT 1 FROM pedidos WHERE usu_id = p_usu_id)
     AND NOT EXISTS (SELECT 1 FROM gastos WHERE usu_id = p_usu_id)
     AND NOT EXISTS (SELECT 1 FROM pagos_empleado WHERE usu_id = p_usu_id) THEN
    DELETE FROM usuarios WHERE usu_id = p_usu_id;
  ELSE
    UPDATE usuarios SET usu_activo = false WHERE usu_id = p_usu_id;
    DELETE FROM sesiones_staff WHERE usu_id = p_usu_id;
  END IF;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- ── 5.7 Asistencia ─────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION estado_asistencia_hoy(p_usu_id text)
RETURNS TABLE (entrada timestamptz, salida timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.asis_entrada, a.asis_salida
  FROM asistencias a
  WHERE a.usu_id = p_usu_id AND a.asis_fecha = CURRENT_DATE;
$$;

-- Marca entrada (o salida si ya se registró entrada hoy)
CREATE OR REPLACE FUNCTION marcar_asistencia(p_usu_id text)
RETURNS TABLE (entrada timestamptz, salida timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id  uuid;
  v_ent timestamptz;
  v_sal timestamptz;
BEGIN
  SELECT a.asis_id, a.asis_entrada, a.asis_salida
  INTO v_id, v_ent, v_sal
  FROM asistencias a
  WHERE a.usu_id = p_usu_id AND a.asis_fecha = CURRENT_DATE
  FOR UPDATE;

  IF v_id IS NULL THEN
    INSERT INTO asistencias (asis_id, usu_id, asis_fecha, asis_entrada)
    VALUES (gen_random_uuid(), p_usu_id, CURRENT_DATE, now())
    RETURNING asis_entrada, asis_salida INTO v_ent, v_sal;
  ELSIF v_ent IS NULL THEN
    UPDATE asistencias SET asis_entrada = now() WHERE asis_id = v_id
    RETURNING asis_entrada, asis_salida INTO v_ent, v_sal;
  ELSIF v_sal IS NULL THEN
    UPDATE asistencias SET asis_salida = now() WHERE asis_id = v_id
    RETURNING asis_entrada, asis_salida INTO v_ent, v_sal;
  END IF;

  entrada := v_ent; salida := v_sal; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION listar_asistencias(p_desde date, p_hasta date)
RETURNS TABLE (
  asis_id uuid, usu_id text, asis_fecha date, asis_entrada timestamptz,
  asis_salida timestamptz, asis_pagado boolean, created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.asis_id, a.usu_id, a.asis_fecha, a.asis_entrada, a.asis_salida,
         a.asis_pagado, a.created_at
  FROM asistencias a
  WHERE a.asis_fecha BETWEEN p_desde AND p_hasta
  ORDER BY a.asis_fecha;
$$;

-- ── 5.8 RRHH (adelantos, descuentos, saldos, pagos) ────────────────────────

CREATE OR REPLACE FUNCTION listar_descuentos_empleado(p_desde date, p_hasta date)
RETURNS TABLE (
  desc_id uuid, usu_id text, desc_fecha date, desc_monto numeric,
  desc_motivo text, desc_registrado_por text, desc_aplicado boolean, created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.desc_id, d.usu_id, d.desc_fecha, d.desc_monto, d.desc_motivo,
         d.desc_registrado_por, d.desc_aplicado, d.created_at
  FROM descuentos_empleado d
  WHERE d.desc_fecha BETWEEN p_desde AND p_hasta
  ORDER BY d.desc_fecha;
$$;

CREATE OR REPLACE FUNCTION listar_saldo_adelantos()
RETURNS TABLE (
  adel_id uuid, usu_id text, adel_fecha date, adel_monto numeric,
  adel_aplicado numeric, adel_motivo text, created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.adel_id, a.usu_id, a.adel_fecha, a.adel_monto, a.adel_aplicado,
         a.adel_motivo, a.created_at
  FROM adelantos_empleado a
  ORDER BY a.adel_fecha DESC;
$$;

CREATE OR REPLACE FUNCTION listar_saldos_pendientes_empleado()
RETURNS TABLE (
  sp_id uuid, usu_id text, sp_fecha date, sp_monto numeric, sp_pagado numeric,
  sp_motivo text, created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.sp_id, s.usu_id, s.sp_fecha, s.sp_monto, s.sp_pagado, s.sp_motivo, s.created_at
  FROM saldos_pendientes_empleado s
  ORDER BY s.sp_fecha DESC;
$$;

CREATE OR REPLACE FUNCTION aplicar_adelantos_empleado(p_usu_id text, p_monto numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pendiente numeric;
  v_monto numeric := COALESCE(p_monto, 0);
BEGIN
  FOR v_pendiente IN
    SELECT adel_monto - adel_aplicado
    FROM adelantos_empleado
    WHERE usu_id = p_usu_id AND adel_monto > adel_aplicado
    ORDER BY adel_fecha
    FOR UPDATE
  LOOP
    EXIT WHEN v_monto <= 0;
    UPDATE adelantos_empleado
    SET adel_aplicado = adel_aplicado + LEAST(v_pendiente, v_monto)
    WHERE usu_id = p_usu_id AND adel_monto > adel_aplicado;
    v_monto := v_monto - LEAST(v_pendiente, v_monto);
  END LOOP;

  IF p_monto > 0 THEN
    INSERT INTO adelantos_empleado (usu_id, adel_fecha, adel_monto, adel_aplicado)
    VALUES (p_usu_id, CURRENT_DATE, 0, 0);  -- marca de aplicación (sin monto nuevo)
    DELETE FROM adelantos_empleado
    WHERE usu_id = p_usu_id AND adel_monto = 0 AND adel_aplicado = 0;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION pagar_saldo_pendiente_empleado(p_usu_id text, p_monto numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pendiente numeric;
  v_monto numeric := COALESCE(p_monto, 0);
BEGIN
  FOR v_pendiente IN
    SELECT sp_monto - sp_pagado
    FROM saldos_pendientes_empleado
    WHERE usu_id = p_usu_id AND sp_monto > sp_pagado
    ORDER BY sp_fecha
    FOR UPDATE
  LOOP
    EXIT WHEN v_monto <= 0;
    UPDATE saldos_pendientes_empleado
    SET sp_pagado = sp_pagado + LEAST(v_pendiente, v_monto)
    WHERE usu_id = p_usu_id AND sp_monto > sp_pagado;
    v_monto := v_monto - LEAST(v_pendiente, v_monto);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION registrar_saldo_pendiente_empleado(
  p_usu_id text, p_monto numeric, p_motivo text, p_registrado_por text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO saldos_pendientes_empleado (usu_id, sp_fecha, sp_monto, sp_pagado, sp_motivo, sp_registrado_por)
  VALUES (p_usu_id, CURRENT_DATE, COALESCE(p_monto,0), 0, p_motivo, p_registrado_por);
END;
$$;

CREATE OR REPLACE FUNCTION marcar_asistencias_pagadas(p_usu_id text, p_desde date, p_hasta date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE asistencias SET asis_pagado = true
  WHERE usu_id = p_usu_id AND asis_fecha BETWEEN p_desde AND p_hasta;
END;
$$;

CREATE OR REPLACE FUNCTION marcar_descuentos_aplicados(p_usu_id text, p_desde date, p_hasta date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE descuentos_empleado SET desc_aplicado = true
  WHERE usu_id = p_usu_id AND desc_fecha BETWEEN p_desde AND p_hasta;
END;
$$;

-- ── 6.2 NUEVAS — RPC de recepción validada para el backend (api_*) ─────────
-- Complementan a las RPC del sistema actual; NO las sustituyen. Prefijo api_
-- para evitar cualquier colisión. Validad token contra sesiones_staff + rol
-- salvo las marcadas como "backend interno".

-- ============================================================================
-- Recepción pública: formularios de clientes (mensajes)
-- ============================================================================

-- Formulario de contacto de la web (público, con límite anti-spam)
CREATE OR REPLACE FUNCTION api_enviar_mensaje(
  p_nombre text, p_email text, p_telefono text, p_mensaje text
)
RETURNS TABLE (ok boolean, msg text, mens_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id text;
BEGIN
  IF COALESCE(p_nombre,'') = '' OR COALESCE(p_mensaje,'') = '' THEN
    ok := false; msg := 'Nombre y mensaje son obligatorios.'; RETURN NEXT; RETURN;
  END IF;
  IF length(p_mensaje) > 2000 THEN
    ok := false; msg := 'El mensaje es demasiado largo.'; RETURN NEXT; RETURN;
  END IF;
  IF p_email IS NOT NULL AND p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    ok := false; msg := 'Correo no válido.'; RETURN NEXT; RETURN;
  END IF;
  IF p_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM mensajes
    WHERE mens_email = lower(p_email)
      AND mens_enviado_en > now() - interval '5 minutes'
  ) THEN
    ok := false; msg := 'Ya enviaste un mensaje hace poco. Intenta más tarde.';
    RETURN NEXT; RETURN;
  END IF;

  v_id := gen_prefijo('seq_mens', 'mens');
  INSERT INTO mensajes (mens_id, mens_nombre, mens_email, mens_telefono, mens_mensaje)
  VALUES (v_id, p_nombre, lower(p_email), p_telefono, p_mensaje);

  ok := true; msg := 'ok'; mens_id := v_id; RETURN NEXT;
END;
$$;

-- ============================================================================
-- Reservas de mesas
-- ============================================================================

-- Creación de reserva (público web; valida mesa, fecha futura y choques de hora)
CREATE OR REPLACE FUNCTION api_crear_reserva(
  p_nombre text, p_telefono text, p_email text, p_personas integer,
  p_fecha date, p_hora time, p_mes_numero integer, p_notas text
)
RETURNS TABLE (ok boolean, msg text, reserva_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  IF COALESCE(p_nombre,'') = '' OR COALESCE(p_telefono,'') = '' THEN
    ok := false; msg := 'Nombre y teléfono son obligatorios.'; RETURN NEXT; RETURN;
  END IF;
  IF COALESCE(p_personas,0) < 1 THEN
    ok := false; msg := 'La cantidad de personas debe ser al menos 1.'; RETURN NEXT; RETURN;
  END IF;
  IF p_fecha IS NULL OR p_hora IS NULL THEN
    ok := false; msg := 'Indica fecha y hora de la reserva.'; RETURN NEXT; RETURN;
  END IF;
  IF p_fecha + p_hora <= (now() AT TIME ZONE 'America/Guayaquil') THEN
    ok := false; msg := 'La reserva debe ser para una fecha futura.'; RETURN NEXT; RETURN;
  END IF;
  IF p_mes_numero IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM mesas WHERE mes_numero = p_mes_numero
  ) THEN
    ok := false; msg := 'La mesa indicada no existe.'; RETURN NEXT; RETURN;
  END IF;
  IF p_mes_numero IS NOT NULL AND EXISTS (
    SELECT 1 FROM reservas
    WHERE reserva_mes_numero = p_mes_numero
      AND reserva_fecha = p_fecha
      AND reserva_estado IN ('pendiente','confirmada')
      AND abs(EXTRACT(EPOCH FROM (reserva_hora - p_hora))) < 3600
  ) THEN
    ok := false; msg := 'Esa mesa ya tiene una reserva cerca de esa hora.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO reservas (reserva_nombre, reserva_telefono, reserva_email,
                        reserva_personas, reserva_fecha, reserva_hora,
                        reserva_mes_numero, reserva_notas)
  VALUES (p_nombre, p_telefono, p_email, p_personas, p_fecha, p_hora,
          p_mes_numero, p_notas)
  RETURNING reserva_id INTO v_id;

  ok := true; msg := 'ok'; reserva_id := v_id; RETURN NEXT;
END;
$$;

-- Cambiar estado de reserva (staff: confirmar / cancelar / completar)
CREATE OR REPLACE FUNCTION api_cambiar_estado_reserva(
  p_token text, p_reserva_id uuid, p_estado text, p_motivo text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  IF p_estado NOT IN ('confirmada','cancelada','completada') THEN
    ok := false; msg := 'Estado no permitido.'; RETURN NEXT; RETURN;
  END IF;
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero','mesero']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE reservas
  SET reserva_estado = p_estado,
      reserva_motivo_cancelacion = CASE WHEN p_estado = 'cancelada'
                                          THEN COALESCE(p_motivo, reserva_motivo_cancelacion)
                                        ELSE reserva_motivo_cancelacion END,
      reserva_cancelado_en = CASE WHEN p_estado = 'cancelada' THEN now()
                                  ELSE reserva_cancelado_en END,
      reserva_cancelado_por = CASE WHEN p_estado = 'cancelada' THEN v_usu
                                   ELSE reserva_cancelado_por END
  WHERE reserva_id = p_reserva_id;

  IF NOT FOUND THEN
    ok := false; msg := 'Reserva no encontrada.'; RETURN NEXT; RETURN;
  END IF;
  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Listar reservas de un período (staff)
CREATE OR REPLACE FUNCTION api_listar_reservas(
  p_token text, p_desde date, p_hasta date
)
RETURNS TABLE (
  reserva_id uuid, reserva_nombre text, reserva_telefono text, reserva_email text,
  reserva_personas integer, reserva_fecha date, reserva_hora time,
  reserva_mes_numero integer, reserva_notas text, reserva_estado text,
  reserva_creado_en timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero','mesero']) s;
  IF v_usu IS NULL THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  RETURN QUERY
  SELECT r.reserva_id, r.reserva_nombre, r.reserva_telefono, r.reserva_email,
         r.reserva_personas, r.reserva_fecha, r.reserva_hora, r.reserva_mes_numero,
         r.reserva_notas, r.reserva_estado, r.reserva_creado_en
  FROM reservas r
  WHERE r.reserva_fecha BETWEEN COALESCE(p_desde, CURRENT_DATE - 30)
                            AND COALESCE(p_hasta, CURRENT_DATE + 60)
  ORDER BY r.reserva_fecha, r.reserva_hora;
END;
$$;

-- ============================================================================
-- Notificaciones
-- ============================================================================

CREATE OR REPLACE FUNCTION api_crear_notificacion(
  p_token text, p_usu_id text, p_titulo text, p_mensaje text,
  p_tipo text, p_enlace text
)
RETURNS TABLE (ok boolean, msg text, notif_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text; v_id uuid;
BEGIN
  IF COALESCE(p_titulo,'') = '' THEN
    ok := false; msg := 'El título es obligatorio.'; RETURN NEXT; RETURN;
  END IF;
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO notificaciones (usu_id, notif_titulo, notif_mensaje, notif_tipo, notif_enlace)
  VALUES (p_usu_id, p_titulo, p_mensaje, COALESCE(p_tipo, 'info'), p_enlace)
  RETURNING notif_id INTO v_id;

  ok := true; msg := 'ok'; notif_id := v_id; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_marcar_notificacion_leida(p_notif_id uuid, p_usu_id text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE notificaciones
  SET notif_leida = true
  WHERE notif_id = p_notif_id AND (usu_id = p_usu_id OR usu_id IS NULL);
  IF NOT FOUND THEN
    ok := false; msg := 'Notificación no encontrada.'; RETURN NEXT; RETURN;
  END IF;
  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_listar_notificaciones(
  p_usu_id text, p_solo_no_leidas boolean
)
RETURNS TABLE (
  notif_id uuid, usu_id text, notif_titulo text, notif_mensaje text,
  notif_tipo text, notif_leida boolean, notif_enlace text, created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT n.notif_id, n.usu_id, n.notif_titulo, n.notif_mensaje, n.notif_tipo,
         n.notif_leida, n.notif_enlace, n.created_at
  FROM notificaciones n
  WHERE (n.usu_id = p_usu_id OR n.usu_id IS NULL)
    AND (COALESCE(p_solo_no_leidas,false) = false OR n.notif_leida = false)
  ORDER BY n.created_at DESC;
$$;

-- ============================================================================
-- Inventario y stock
-- ============================================================================

-- Registra un movimiento y aplica el cambio de stock de forma atómica.
--   entrada/salida: p_cantidad es la diferencia (positiva).
--   ajuste:         p_cantidad es el STOCK FINAL absoluto deseado.
--   anulacion:      p_cantidad se suma (repone stock), igual que entrada.
CREATE OR REPLACE FUNCTION api_registrar_movimiento_inventario(
  p_token text, p_ing_id text, p_prod_id text, p_tipo text, p_cantidad numeric,
  p_motivo text, p_ref_id text
)
RETURNS TABLE (ok boolean, msg text, mov_id uuid, stock_nuevo numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu    text;
  v_actual numeric;
  v_nuevo  numeric;
  v_id     uuid;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  IF (p_ing_id IS NULL) = (p_prod_id IS NULL) THEN
    ok := false; msg := 'Indica exactamente un ingrediente o un producto.'; RETURN NEXT; RETURN;
  END IF;
  IF p_tipo NOT IN ('entrada','salida','ajuste','anulacion') THEN
    ok := false; msg := 'Tipo de movimiento no válido.'; RETURN NEXT; RETURN;
  END IF;
  IF p_tipo = 'ajuste' AND COALESCE(p_cantidad, -1) < 0 THEN
    ok := false; msg := 'En un ajuste la cantidad es el stock final (>= 0).'; RETURN NEXT; RETURN;
  END IF;
  IF p_tipo <> 'ajuste' AND COALESCE(p_cantidad, 0) <= 0 THEN
    ok := false; msg := 'La cantidad debe ser mayor a 0.'; RETURN NEXT; RETURN;
  END IF;

  IF p_ing_id IS NOT NULL THEN
    SELECT ing_stock INTO v_actual FROM ingredientes WHERE ing_id = p_ing_id FOR UPDATE;
    IF v_actual IS NULL THEN
      ok := false; msg := 'Ingrediente no encontrado.'; RETURN NEXT; RETURN;
    END IF;
    v_nuevo := CASE p_tipo
                 WHEN 'entrada'   THEN v_actual + p_cantidad
                 WHEN 'anulacion' THEN v_actual + p_cantidad
                 WHEN 'salida'    THEN v_actual - p_cantidad
                 ELSE                  p_cantidad
               END;
    IF v_nuevo < 0 THEN
      ok := false; msg := 'Stock insuficiente para esa salida.'; RETURN NEXT; RETURN;
    END IF;
    UPDATE ingredientes SET ing_stock = v_nuevo WHERE ing_id = p_ing_id;

    INSERT INTO inventario_movimientos
      (mov_tipo, ing_id, mov_cantidad, mov_stock_resultante, mov_motivo, mov_ref_id, usu_id)
    VALUES (p_tipo, p_ing_id, p_cantidad, v_nuevo, p_motivo, p_ref_id, v_usu)
    RETURNING mov_id INTO v_id;
  ELSE
    SELECT prod_stock INTO v_actual FROM productos WHERE prod_id = p_prod_id FOR UPDATE;
    IF v_actual IS NULL THEN
      ok := false; msg := 'Producto no encontrado.'; RETURN NEXT; RETURN;
    END IF;
    v_nuevo := CASE p_tipo
                 WHEN 'entrada'   THEN v_actual + p_cantidad
                 WHEN 'anulacion' THEN v_actual + p_cantidad
                 WHEN 'salida'    THEN v_actual - p_cantidad
                 ELSE                  p_cantidad
               END;
    IF v_nuevo < 0 THEN
      ok := false; msg := 'Stock insuficiente para esa salida.'; RETURN NEXT; RETURN;
    END IF;
    UPDATE productos SET prod_stock = v_nuevo WHERE prod_id = p_prod_id;

    INSERT INTO inventario_movimientos
      (mov_tipo, prod_id, mov_cantidad, mov_stock_resultante, mov_motivo, mov_ref_id, usu_id)
    VALUES (p_tipo, p_prod_id, p_cantidad, v_nuevo, p_motivo, p_ref_id, v_usu)
    RETURNING mov_id INTO v_id;
  END IF;

  ok := true; msg := 'ok'; mov_id := v_id; stock_nuevo := v_nuevo; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_listar_movimientos_inventario(
  p_token text, p_desde date, p_hasta date
)
RETURNS TABLE (
  mov_id uuid, mov_fecha timestamptz, mov_tipo text, ing_nombre text,
  prod_nombre text, mov_cantidad numeric, mov_stock_resultante numeric,
  mov_motivo text, mov_ref_id text, usu_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT m.mov_id, m.mov_fecha, m.mov_tipo, i.ing_nombre,
         p.plat_nombre,
         m.mov_cantidad, m.mov_stock_resultante, m.mov_motivo, m.mov_ref_id, m.usu_id
  FROM inventario_movimientos m
  LEFT JOIN ingredientes i ON i.ing_id = m.ing_id
  LEFT JOIN productos pr  ON pr.prod_id = m.prod_id
  LEFT JOIN platos p      ON p.plat_id = pr.plat_id
  WHERE (m.mov_fecha AT TIME ZONE 'America/Guayaquil')::date
        BETWEEN COALESCE(p_desde, CURRENT_DATE - 30)
              AND COALESCE(p_hasta, CURRENT_DATE + 1)
  ORDER BY m.mov_fecha DESC;
END;
$$;

-- ============================================================================
-- Nómina / RRHH
-- ============================================================================

-- Registro de pago de nómina con validaciones y aplicación automática de
-- asistencias pagadas, descuentos y adelantos.
CREATE OR REPLACE FUNCTION api_registrar_pago_empleado(
  p_token text, p_usu_id text, p_desde date, p_hasta date, p_dias integer,
  p_subtotal numeric, p_descuentos numeric, p_adelanto numeric,
  p_saldo_anterior numeric, p_monto_entregado numeric
)
RETURNS TABLE (ok boolean, msg text, pago_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu  text;
  v_id   uuid;
  v_total_calc numeric;
  v_diferencia numeric;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde > p_hasta THEN
    ok := false; msg := 'Rango de fechas no válido.'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id
                 WHERE u.usu_id = p_usu_id) THEN
    ok := false; msg := 'El empleado no existe.'; RETURN NEXT; RETURN;
  END IF;

  v_total_calc := COALESCE(p_subtotal,0) + COALESCE(p_saldo_anterior,0)
                - COALESCE(p_descuentos,0) - COALESCE(p_adelanto,0);
  v_diferencia := COALESCE(p_monto_entregado,0) - v_total_calc;

  INSERT INTO pagos_empleado (usu_id, pago_desde, pago_hasta, pago_dias,
                              pago_subtotal, pago_descuentos, pago_adelanto,
                              pago_saldo_anterior, pago_total_calculado,
                              pago_monto_entregado, pago_diferencia, pago_registrado_por)
  VALUES (p_usu_id, p_desde, p_hasta, COALESCE(p_dias,0),
          COALESCE(p_subtotal,0), COALESCE(p_descuentos,0),
          COALESCE(p_adelanto,0), COALESCE(p_saldo_anterior,0),
          v_total_calc, COALESCE(p_monto_entregado,0), v_diferencia, v_usu)
  RETURNING pago_id INTO v_id;

  -- aplicar pago a asistencias, descuentos y adelantos del período
  PERFORM marcar_asistencias_pagadas(p_usu_id, p_desde, p_hasta);
  PERFORM marcar_descuentos_aplicados(p_usu_id, p_desde, p_hasta);
  IF COALESCE(p_adelanto,0) > 0 THEN
    PERFORM aplicar_adelantos_empleado(p_usu_id, p_adelanto);
  END IF;

  ok := true; msg := 'ok'; pago_id := v_id; RETURN NEXT;
END;
$$;

-- Contratos de empleados (activo único por empleado)
CREATE OR REPLACE FUNCTION api_crear_contrato_empleado(
  p_token text, p_emp_id text, p_tipo text, p_salario numeric,
  p_fecha_inicio date, p_fecha_fin date, p_observaciones text
)
RETURNS TABLE (ok boolean, msg text, contrato_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text; v_id uuid;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM empleados WHERE emp_id = p_emp_id) THEN
    ok := false; msg := 'Empleado no encontrado.'; RETURN NEXT; RETURN;
  END IF;
  IF p_fecha_inicio IS NULL THEN
    ok := false; msg := 'Indica la fecha de inicio.'; RETURN NEXT; RETURN;
  END IF;
  IF p_fecha_fin IS NOT NULL AND p_fecha_fin < p_fecha_inicio THEN
    ok := false; msg := 'La fecha de fin no puede ser anterior al inicio.'; RETURN NEXT; RETURN;
  END IF;

  -- el contrato nuevo pasa a ser el activo
  UPDATE contratos_empleado SET contrato_activo = false
  WHERE emp_id = p_emp_id AND contrato_activo;

  INSERT INTO contratos_empleado (emp_id, contrato_tipo, contrato_salario,
                                  contrato_fecha_inicio, contrato_fecha_fin,
                                  contrato_activo, contrato_observaciones)
  VALUES (p_emp_id, COALESCE(p_tipo,'indefinido'), COALESCE(p_salario,0),
          p_fecha_inicio, p_fecha_fin, true, p_observaciones)
  RETURNING contrato_id INTO v_id;

  ok := true; msg := 'ok'; contrato_id := v_id; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_cerrar_contrato_empleado(
  p_token text, p_contrato_id uuid, p_fecha_fin date
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE contratos_empleado
  SET contrato_activo = false,
      contrato_fecha_fin = COALESCE(p_fecha_fin, CURRENT_DATE)
  WHERE contrato_id = p_contrato_id;

  IF NOT FOUND THEN
    ok := false; msg := 'Contrato no encontrado.'; RETURN NEXT; RETURN;
  END IF;
  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Bonificaciones
CREATE OR REPLACE FUNCTION api_registrar_bonificacion(
  p_token text, p_usu_id text, p_fecha date, p_concepto text, p_monto numeric
)
RETURNS TABLE (ok boolean, msg text, bonif_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text; v_id uuid;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF COALESCE(p_concepto,'') = '' OR COALESCE(p_monto,0) <= 0 THEN
    ok := false; msg := 'Concepto y monto son obligatorios.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO bonificaciones_empleado (usu_id, bonif_fecha, bonif_concepto,
                                       bonif_monto, bonif_registrado_por)
  VALUES (p_usu_id, COALESCE(p_fecha, CURRENT_DATE), p_concepto, p_monto, v_usu)
  RETURNING bonif_id INTO v_id;

  ok := true; msg := 'ok'; bonif_id := v_id; RETURN NEXT;
END;
$$;

-- Horarios semanales
CREATE OR REPLACE FUNCTION api_registrar_horario(
  p_token text, p_usu_id text, p_dia_semana integer,
  p_hora_inicio time, p_hora_fin time
)
RETURNS TABLE (ok boolean, msg text, horario_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text; v_id uuid;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF p_dia_semana IS NULL OR p_dia_semana NOT BETWEEN 1 AND 7 THEN
    ok := false; msg := 'Día de la semana debe estar entre 1 y 7.'; RETURN NEXT; RETURN;
  END IF;
  IF p_hora_inicio IS NULL OR p_hora_fin IS NULL OR p_hora_fin <= p_hora_inicio THEN
    ok := false; msg := 'Horario no válido.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO horarios_empleado (usu_id, dia_semana, hora_inicio, hora_fin)
  VALUES (p_usu_id, p_dia_semana, p_hora_inicio, p_hora_fin)
  RETURNING horario_id INTO v_id;

  ok := true; msg := 'ok'; horario_id := v_id; RETURN NEXT;
END;
$$;

-- ============================================================================
-- Configuración del sistema
-- ============================================================================

CREATE OR REPLACE FUNCTION api_guardar_config(
  p_token text, p_clave text, p_valor text, p_tipo text, p_descripcion text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF COALESCE(p_clave,'') = '' THEN
    ok := false; msg := 'La clave es obligatoria.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO config_sistema (config_clave, config_valor, config_tipo,
                              config_descripcion, updated_by)
  VALUES (p_clave, p_valor, COALESCE(p_tipo,'texto'), p_descripcion, v_usu)
  ON CONFLICT (config_clave) DO UPDATE SET
    config_valor       = EXCLUDED.config_valor,
    config_tipo        = COALESCE(EXCLUDED.config_tipo, config_sistema.config_tipo),
    config_descripcion = COALESCE(EXCLUDED.config_descripcion, config_sistema.config_descripcion),
    updated_by         = EXCLUDED.updated_by;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_listar_config(p_token text)
RETURNS TABLE (
  config_clave text, config_valor text, config_tipo text,
  config_descripcion text, updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT c.config_clave, c.config_valor, c.config_tipo, c.config_descripcion, c.updated_at
  FROM config_sistema c
  ORDER BY c.config_clave;
END;
$$;

-- ============================================================================
-- Logs de recepción de API (backend interno, sin token a propósito:
-- Fastify ya autenticó la petición antes de logging)
-- ============================================================================

CREATE OR REPLACE FUNCTION api_log_request(
  p_endpoint text, p_http_metodo text, p_http_status integer,
  p_latencia_ms integer, p_usu_id text, p_ip text, p_user_agent text,
  p_request_id text, p_detalle jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO log_api (endpoint, http_metodo, http_status, latencia_ms,
                       usu_id, ip, user_agent, request_id, detalle)
  VALUES (p_endpoint, p_http_metodo, p_http_status, p_latencia_ms,
          p_usu_id, p_ip, p_user_agent, p_request_id, p_detalle);
END;
$$;

CREATE OR REPLACE FUNCTION api_log_error(
  p_codigo text, p_mensaje text, p_stack text, p_endpoint text,
  p_usu_id text, p_ip text, p_detalle jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO log_errores (codigo, mensaje, stack, endpoint, usu_id, ip, detalle)
  VALUES (p_codigo, p_mensaje, p_stack, p_endpoint, p_usu_id, p_ip, p_detalle);
END;
$$;

-- ============================================================================
-- Sesión por JWT (diseño §16.1 de DOCUMENTACION-MIGRACION.md) — backend interno
-- ============================================================================

-- Registra la sesión al emitir un JWT (jti = ses_id). El backend guarda el
-- hash, nunca el token en claro.
CREATE OR REPLACE FUNCTION api_crear_sesion_jwt(
  p_ses_id text, p_usu_id text, p_token_hash text, p_expira_en timestamptz,
  p_ip text, p_user_agent text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_ses_id IS NULL OR p_usu_id IS NULL OR COALESCE(p_token_hash,'') = '' OR p_expira_en IS NULL THEN
    ok := false; msg := 'Datos incompletos.'; RETURN NEXT; RETURN;
  END IF;

  INSERT INTO sesion_jwt (ses_id, usu_id, token_hash, ip, user_agent, expira_en)
  VALUES (p_ses_id, p_usu_id, p_token_hash, p_ip, p_user_agent, p_expira_en);

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Valida que la sesión siga vigente y el usuario activo; recalcula roles/scope
-- desde usuario_rol (no se confía en lo que diga el JWT si el rol cambió).
CREATE OR REPLACE FUNCTION api_resolver_sesion_jwt(p_ses_id text, p_usu_id text)
RETURNS TABLE (ok boolean, roles text[], activo boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_vigente boolean; v_activo boolean; v_roles text[];
BEGIN
  SELECT (NOT s.revocada AND s.expira_en > now()), u.usu_activo
  INTO v_vigente, v_activo
  FROM sesion_jwt s
  JOIN usuarios u ON u.usu_id = s.usu_id
  WHERE s.ses_id = p_ses_id AND s.usu_id = p_usu_id;

  IF v_vigente IS NULL OR NOT v_vigente OR NOT v_activo THEN
    ok := false; roles := NULL; activo := COALESCE(v_activo, false); RETURN NEXT; RETURN;
  END IF;

  v_roles := COALESCE(
    (SELECT array_agg(r.rol_nombre) FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = p_usu_id),
    ARRAY[]::text[]
  );
  ok := true; roles := v_roles; activo := true; RETURN NEXT;
END;
$$;

-- Logout: revoca esta sesión.
CREATE OR REPLACE FUNCTION api_revocar_sesion_jwt(p_ses_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE sesion_jwt SET revocada = true WHERE ses_id = p_ses_id;
END;
$$;

-- Cambio de contraseña / inhabilitar usuario: revoca TODAS sus sesiones
-- (opcionalmente menos la actual, para no cerrarse a sí mismo al cambiar clave).
CREATE OR REPLACE FUNCTION api_revocar_sesiones_usuario(p_usu_id text, p_excepto_ses_id text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE sesion_jwt SET revocada = true
  WHERE usu_id = p_usu_id AND ses_id IS DISTINCT FROM p_excepto_ses_id;
END;
$$;

-- ============================================================================
-- Escritura validada de pedidos (flujo cocina/bar vía backend)
-- ============================================================================

-- Recalcula subtotal/total de un pedido a partir de sus líneas
CREATE OR REPLACE FUNCTION recalcular_totales_pedido(p_ped_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE pedidos p SET
    ped_subtotal = COALESCE(t.sub, 0),
    ped_total    = COALESCE(t.sub, 0)
  FROM (SELECT sum(detped_subtotal) AS sub
        FROM detalle_pedidos WHERE ped_id = p_ped_id) t
  WHERE p.ped_id = p_ped_id;
END;
$$;

-- Crea un pedido con sus líneas, exclusiones y opciones en una transacción.
-- NO descuenta stock automáticamente (se controla vía inventario_movimientos,
-- igual que el comportamiento actual de la app).
CREATE OR REPLACE FUNCTION api_crear_pedido(
  p_token text, p_mes_id text, p_nombre_invitado text, p_para_llevar boolean,
  p_items jsonb
)
RETURNS TABLE (ok boolean, msg text, ped_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu   text;
  v_rol   text;
  v_ped   text;
  v_item  jsonb;
  v_exc   text;
  v_op    jsonb;
  v_gname text;
  v_goid  uuid;
  v_opname text;
  v_opid  uuid;
  v_cant  integer;
  v_precio numeric;
  v_linea text;
BEGIN
  SELECT s.s_usu_id, s.s_rol INTO v_usu, v_rol
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    ok := false; msg := 'El pedido debe tener al menos un ítem.'; RETURN NEXT; RETURN;
  END IF;

  v_ped := gen_prefijo('seq_ped', 'ped');
  INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado,
                       ped_subtotal, ped_iva, ped_total, ped_para_llevar,
                       ped_creado_rol, ped_prioridad)
  VALUES (v_ped, p_mes_id, v_usu, COALESCE(p_nombre_invitado,''),
          'pendiente', 0, 0, 0, COALESCE(p_para_llevar,false), v_rol, false);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF (v_item->>'plat_id') IS NULL OR (v_item->>'cantidad') IS NULL THEN
      ok := false; msg := 'Ítem sin plato o cantidad.'; RETURN NEXT; RETURN;
    END IF;
    v_cant := (v_item->>'cantidad')::integer;
    IF v_cant <= 0 THEN
      ok := false; msg := 'Cantidad inválida.'; RETURN NEXT; RETURN;
    END IF;
    SELECT plat_precio INTO v_precio
    FROM platos WHERE plat_id = v_item->>'plat_id' AND plat_activo;
    IF v_precio IS NULL THEN
      ok := false; msg := 'El plato ' || COALESCE(v_item->>'plat_id','?') || ' no existe o está inactivo.';
      RETURN NEXT; RETURN;
    END IF;

    v_linea := gen_prefijo('seq_detped', 'detped');
    INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad,
                                 detped_precio_unit, detped_subtotal, detped_para_llevar)
    VALUES (v_linea, v_ped, v_item->>'plat_id', v_cant, v_precio,
            round(v_cant * v_precio, 2),
            COALESCE((v_item->>'para_llevar')::boolean, false));

    -- exclusiones: [ing1, ing2…]
    IF v_item->'exclusiones' IS NOT NULL AND jsonb_typeof(v_item->'exclusiones') = 'array' THEN
      FOR v_exc IN SELECT jsonb_array_elements_text(v_item->'exclusiones') LOOP
        INSERT INTO det_exclusiones (detped_id, ing_id)
        VALUES (v_linea, v_exc)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;

    -- opciones: [{grupo_nombre, opcion_nombre, grupo_id?, opcion_id?}]
    IF v_item->'opciones' IS NOT NULL AND jsonb_typeof(v_item->'opciones') = 'array' THEN
      FOR v_op IN SELECT * FROM jsonb_array_elements(v_item->'opciones') LOOP
        v_gname := v_op->>'grupo_nombre';
        v_opname := v_op->>'opcion_nombre';
        IF COALESCE(v_gname,'') = '' OR COALESCE(v_opname,'') = '' THEN
          CONTINUE;
        END IF;
        v_goid := NULLIF(v_op->>'grupo_id','')::uuid;
        v_opid := NULLIF(v_op->>'opcion_id','')::uuid;
        INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre,
                                           opcion_id, opcion_nombre)
        VALUES (v_linea, v_goid, v_gname, v_opid, v_opname);
      END LOOP;
    END IF;
  END LOOP;

  PERFORM recalcular_totales_pedido(v_ped);

  ok := true; msg := 'ok'; ped_id := v_ped; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_agregar_detalle_pedido(
  p_token text, p_ped_id text, p_plat_id text, p_cantidad integer,
  p_para_llevar boolean
)
RETURNS TABLE (ok boolean, msg text, detped_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu   text;
  v_est   text;
  v_precio numeric;
  v_linea text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  SELECT ped_estado INTO v_est FROM pedidos WHERE ped_id = p_ped_id;
  IF v_est IS NULL THEN
    ok := false; msg := 'Pedido no encontrado.'; RETURN NEXT; RETURN;
  END IF;
  IF v_est NOT IN ('pendiente','en_proceso') THEN
    ok := false; msg := 'El pedido ya fue cobrado o anulado.'; RETURN NEXT; RETURN;
  END IF;
  IF COALESCE(p_cantidad,0) <= 0 THEN
    ok := false; msg := 'Cantidad inválida.'; RETURN NEXT; RETURN;
  END IF;
  SELECT plat_precio INTO v_precio FROM platos WHERE plat_id = p_plat_id AND plat_activo;
  IF v_precio IS NULL THEN
    ok := false; msg := 'El plato no existe o está inactivo.'; RETURN NEXT; RETURN;
  END IF;

  v_linea := gen_prefijo('seq_detped', 'detped');
  INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad,
                               detped_precio_unit, detped_subtotal, detped_para_llevar)
  VALUES (v_linea, p_ped_id, p_plat_id, p_cantidad, v_precio,
          round(p_cantidad * v_precio, 2), COALESCE(p_para_llevar,false));

  PERFORM recalcular_totales_pedido(p_ped_id);

  ok := true; msg := 'ok'; detped_id := v_linea; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_cambiar_cantidad_detalle_pedido(
  p_token text, p_detped_id text, p_cantidad integer
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_ped text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  IF COALESCE(p_cantidad,0) <= 0 THEN
    ok := false; msg := 'Cantidad inválida.'; RETURN NEXT; RETURN;
  END IF;
  SELECT ped_id INTO v_ped FROM detalle_pedidos WHERE detped_id = p_detped_id;
  IF v_ped IS NULL THEN
    ok := false; msg := 'Línea no encontrada.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE detalle_pedidos
  SET detped_cantidad = p_cantidad,
      detped_subtotal = round(p_cantidad * detped_precio_unit, 2)
  WHERE detped_id = p_detped_id;

  PERFORM recalcular_totales_pedido(v_ped);

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_eliminar_detalle_pedido(p_token text, p_detped_id text)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usu text;
  v_ped text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;
  SELECT ped_id INTO v_ped FROM detalle_pedidos WHERE detped_id = p_detped_id;
  IF v_ped IS NULL THEN
    ok := false; msg := 'Línea no encontrada.'; RETURN NEXT; RETURN;
  END IF;

  DELETE FROM detalle_pedidos WHERE detped_id = p_detped_id;
  PERFORM recalcular_totales_pedido(v_ped);

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Cambio de estado de cocina/bar (pendiente <-> en_proceso). Trigger registra.
CREATE OR REPLACE FUNCTION api_cambiar_estado_pedido(
  p_token text, p_ped_id text, p_estado text, p_motivo text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  IF p_estado NOT IN ('pendiente','en_proceso') THEN
    ok := false; msg := 'Estado no permitido (usa cobrar/anular para los demás).';
    RETURN NEXT; RETURN;
  END IF;
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador','cocinero']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE pedidos
  SET ped_estado = p_estado,
      ped_motivo_anulacion = CASE WHEN p_estado = 'en_proceso' THEN p_motivo
                                  ELSE ped_motivo_anulacion END
  WHERE ped_id = p_ped_id;
  IF NOT FOUND THEN
    ok := false; msg := 'Pedido no encontrado.'; RETURN NEXT; RETURN;
  END IF;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION api_cambiar_estado_mesa(
  p_token text, p_mes_id text, p_estado text
)
RETURNS TABLE (ok boolean, msg text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  IF p_estado NOT IN ('libre','ocupada','reservada') THEN
    ok := false; msg := 'Estado de mesa no válido.'; RETURN NEXT; RETURN;
  END IF;
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador']) s;
  IF v_usu IS NULL THEN
    ok := false; msg := 'No autorizado.'; RETURN NEXT; RETURN;
  END IF;

  UPDATE mesas SET mes_estado = p_estado WHERE mes_id = p_mes_id;
  IF NOT FOUND THEN
    ok := false; msg := 'Mesa no encontrada.'; RETURN NEXT; RETURN;
  END IF;

  ok := true; msg := 'ok'; RETURN NEXT;
END;
$$;

-- Listado de pedidos activos para cocina/bar (staff)
CREATE OR REPLACE FUNCTION api_listar_pedidos_activos(p_token text)
RETURNS TABLE (
  ped_id text, mes_id text, ped_nombre_invitado text, ped_estado text,
  ped_fecha date, ped_hora time, ped_subtotal numeric, ped_total numeric,
  ped_para_llevar boolean, ped_prioridad boolean, ped_creado_rol text,
  items jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['mesero','cajero','administrador','cocinero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT v.ped_id, v.mes_id, v.ped_nombre_invitado, v.ped_estado, v.ped_fecha,
         v.ped_hora, p.ped_subtotal, p.ped_total, v.ped_para_llevar,
         v.ped_prioridad, v.ped_creado_rol, v.items
  FROM v_pedidos_cocina v
  JOIN pedidos p ON p.ped_id = v.ped_id
  ORDER BY p.ped_prioridad DESC, p.ped_created_at ASC;
END;
$$;

-- ============================================================================
-- Reportes (lectura rápida para dashboard)
-- ============================================================================

CREATE OR REPLACE FUNCTION api_reporte_ventas_diarias(
  p_token text, p_desde date, p_hasta date
)
RETURNS TABLE (
  fecha date, num_facturas integer, subtotal numeric, iva numeric, total numeric,
  efectivo_neto numeric, targeta_credito numeric, tarjeta_debito numeric,
  transferencia numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT v.fecha, v.num_facturas, v.subtotal, v.iva, v.total,
         v.efectivo_neto, v.targeta_credito, v.tarjeta_debito, v.transferencia
  FROM v_ventas_diarias v
  WHERE v.fecha BETWEEN COALESCE(p_desde, CURRENT_DATE - 30)
                    AND COALESCE(p_hasta, CURRENT_DATE)
  ORDER BY v.fecha DESC;
END;
$$;

CREATE OR REPLACE FUNCTION api_reporte_top_platos(
  p_token text, p_desde date, p_hasta date
)
RETURNS TABLE (plat_id text, plat_nombre text, cat_nombre text,
               cantidad_vendida bigint, total_vendido numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT t.plat_id, t.plat_nombre, t.cat_nombre, t.cantidad_vendida, t.total_vendido
  FROM v_top_platos t
  LIMIT 20;
END;
$$;

CREATE OR REPLACE FUNCTION api_reporte_utilidad_mensual(p_token text)
RETURNS TABLE (mes text, ventas numeric, gastos numeric, utilidad numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT u.mes, u.ventas, u.gastos, u.utilidad
  FROM v_utilidad_mensual u;
END;
$$;

CREATE OR REPLACE FUNCTION api_reporte_gastos_diarios(
  p_token text, p_desde date, p_hasta date
)
RETURNS TABLE (fecha date, efectivo numeric, transferencia numeric,
               externo numeric, total numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_usu text;
BEGIN
  SELECT s.s_usu_id INTO v_usu
  FROM sesion_staff(p_token, ARRAY['administrador','cajero']) s;
  IF v_usu IS NULL THEN RAISE EXCEPTION 'No autorizado'; END IF;

  RETURN QUERY
  SELECT g.fecha, g.efectivo, g.transferencia, g.externo, g.total
  FROM v_gastos_diarios g
  WHERE g.fecha BETWEEN COALESCE(p_desde, CURRENT_DATE - 30)
                    AND COALESCE(p_hasta, CURRENT_DATE)
  ORDER BY g.fecha DESC;
END;
$$;

COMMIT;

-- ============================================================================
-- 7. SEEDS (datos base del sistema)
-- ============================================================================

BEGIN;

INSERT INTO roles (rol_id, rol_nombre, rol_descripcion) VALUES
  ('rol001', 'administrador', 'Acceso total al panel de administración'),
  ('rol002', 'cajero',        'Caja, cobros, gastos y cierre de caja'),
  ('rol003', 'mesero',        'Toma de pedidos y mesas'),
  ('rol004', 'usuario',       'Cliente registrado'),
  ('rol005', 'cocinero',      'Pantalla de cocina')
ON CONFLICT (rol_id) DO NOTHING;

INSERT INTO metodos_pago (metodo_id, metodo_nombre) VALUES
  ('met001', 'Efectivo'),
  ('met002', 'Tarjeta de crédito'),
  ('met003', 'Tarjeta de débito'),
  ('met004', 'Transferencia')
ON CONFLICT (metodo_id) DO NOTHING;

INSERT INTO categorias (cat_nombre, cat_color) VALUES
  ('Desayunos',        '#C4890A'),
  ('Entradas',         '#B8720A'),
  ('Almuerzos',        '#7A2215'),
  ('Platos Fuertes',   '#8C3B12'),
  ('Sopas',            '#A65A2E'),
  ('Bocaditos',        '#C4890A'),
  ('Bebidas Calientes','#7A5640'),
  ('Bebidas Frías',    '#4A7A8C'),
  ('Postres',          '#9C5A7A')
ON CONFLICT DO NOTHING;

INSERT INTO categorias_gasto (catgast_nombre) VALUES
  ('Pago empleados'),
  ('Inversión negocio'),
  ('Pago proveedores'),
  ('Servicios'),
  ('Insumos')
ON CONFLICT DO NOTHING;

-- Mesas del local (16 mesas)
INSERT INTO mesas (mes_numero, mes_capacidad, mes_estado)
SELECT g, 4, 'libre'
FROM generate_series(1, 16) AS g
ON CONFLICT (mes_numero) DO NOTHING;

-- Usuario administrador inicial (cámbialo tras el primer login)
INSERT INTO usuarios (usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email,
                      usu_password, usu_rol)
VALUES ('usu000000001', 'admin', 'Administrador', '', 'admin@salycanela.lat',
        crypt('Cambiar123!', gen_salt('bf')), 'administrador')
ON CONFLICT (usu_id) DO NOTHING;

INSERT INTO usuario_rol (usu_id, rol_id) VALUES ('usu000000001', 'rol001')
ON CONFLICT DO NOTHING;

-- Configuración inicial del sistema (parámetros consultables por el backend)
INSERT INTO config_sistema (config_clave, config_valor, config_tipo, config_descripcion) VALUES
  ('nombre_negocio',        'Sal y Canela',                'texto',  'Nombre mostrado en facturas y sistema'),
  ('tipo_negocio',          'Restaurante - RIMPE Negocio Popular', 'texto', 'Régimen tributario'),
  ('zona_horaria',          'America/Guayaquil',           'texto',  'Zona horaria de operación'),
  ('moneda',                'USD',                         'texto',  'Moneda del negocio'),
  ('iva_porcentaje',        '0',                           'numero', 'IVA aplicado (0 para RIMPE)'),
  ('duracion_sesion_horas', '12',                          'numero', 'Duración de sesión staff (horas)'),
  ('dominio',               'https://salycanela.lat',      'texto',  'Dominio público del negocio')
ON CONFLICT (config_clave) DO NOTHING;

COMMIT;

-- ============================================================================
-- 8. RECALIBRACIÓN DE SECUENCIAS — ejecutar SOLO después de importar datos
-- ============================================================================
-- Ajusta cada secuencia al máximo ID existente para que los IDs nuevos
-- continúen la numeración y no colisionen con los importados.

DO $$
DECLARE
  r record;
  v_max bigint;
  v_seq text;
  v_pref text;
  v_pat text;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('pedidos',        'ped_id',     'seq_ped',          'ped'),
      ('detalle_pedidos','detped_id',  'seq_detped',       'detped'),
      ('historial_pedido','hist_id',   'seq_hist',         'hist'),
      ('facturas',       'fact_id',    'seq_fact',         'fact'),
      ('detalle_facturas','detfact_id','seq_detfact',      'detfact'),
      ('pagos',          'pago_id',    'seq_pago',         'pago'),
      ('usuarios',       'usu_id',     'seq_usu',          'usu'),
      ('roles',          'rol_id',     'seq_rol',          'rol'),
      ('categorias',     'cat_id',     'seq_cat',          'cat'),
      ('ingredientes',   'ing_id',     'seq_ing',          'ing'),
      ('platos',         'plat_id',    'seq_plat',         'plat'),
      ('plato_ingredientes','pling_id','seq_pling',        'pling'),
      ('mesas',          'mes_id',     'seq_mes',          'mes'),
      ('gastos',         'gast_id',    'seq_gast',         'gast'),
      ('empleados',      'emp_id',     'seq_emp',          'emp'),
      ('metodos_pago',   'metodo_id',  'seq_met',          'met'),
      ('productos',      'prod_id',    'seq_prod',         'prod'),
      ('det_exclusiones','excl_id',    'seq_excl',         'excl'),
      ('mensajes',       'mens_id',    'seq_mens',         'mens')
    ) AS t(tab, col, seq, pref)
  LOOP
    v_seq := r.seq;
    v_pref := r.pref;
    BEGIN
      -- OJO: filtra con WHERE a IDs que calzan EXACTO con 'prefijo' + dígitos
      -- antes de sacar el máximo. Si se hace con MAX(texto) transformado sin
      -- filtrar, una sola fila con un id "raro" (ej. un UUID en vez del
      -- patrón 'usuNNN', como pasó con un usuario creado por otra vía) puede
      -- colarse como el "máximo" de la comparación de texto y tumbar todo el
      -- cálculo silenciosamente (se vio en la migración: seq_usu se quedó en
      -- 2 en vez de 31 por exactamente este motivo — 2026-10-09).
      EXECUTE format(
        'SELECT max(substring(%I from %L)::bigint) FROM %I WHERE %I ~ %L',
        r.col, '[0-9]+$', r.tab, r.col, '^' || v_pref || '[0-9]+$') INTO v_max;
    EXCEPTION WHEN others THEN
      v_max := NULL;
    END;

    IF v_max IS NOT NULL THEN
      PERFORM setval(v_seq, v_max, true);
    END IF;
  END LOOP;

  -- número de factura: max(FACT-000011) → 11
  BEGIN
    SELECT max(NULLIF(regexp_replace(fact_numero, '[^0-9]', '', 'g'), ''))::bigint
    INTO v_max FROM facturas;
    IF v_max IS NOT NULL THEN
      PERFORM setval('seq_fact_numero', v_max, true);
    END IF;
  EXCEPTION WHEN others THEN NULL;
  END;
END $$;

-- ============================================================================
-- 9. VERIFICACIÓN — comparar con producción tras la importación
-- ============================================================================
-- Producción (2026-10-06): pedidos 1532, detalle_pedidos 2222, facturas 1438,
-- detalle_facturas 2056, pagos 1475, platos 108, productos 108, categorias 13,
-- ingredientes 158, plato_ingredientes 328, det_exclusiones 539,
-- det_opciones_elegidas 172, mesas 16, menu_dia 44, gastos 511,
-- categorias_gasto 6, cierres_caja 5, roles 5, metodos_pago 4, empleados 10,
-- asistencias 82, adelantos_empleado 2, saldos_pendientes_empleado 4,
-- pagos_empleado 5, descuentos_empleado 3, recetas 1, receta_secciones 2,
-- receta_ingredientes 11, push_subscripciones 7, grupo_opciones 15,
-- plato_grupos_opciones 4.

SELECT 'pedidos'             AS tabla, count(*) FROM pedidos
UNION ALL SELECT 'detalle_pedidos',    count(*) FROM detalle_pedidos
UNION ALL SELECT 'facturas',           count(*) FROM facturas
UNION ALL SELECT 'detalle_facturas',   count(*) FROM detalle_facturas
UNION ALL SELECT 'pagos',              count(*) FROM pagos
UNION ALL SELECT 'usuarios',           count(*) FROM usuarios
UNION ALL SELECT 'platos',             count(*) FROM platos
UNION ALL SELECT 'productos',          count(*) FROM productos
UNION ALL SELECT 'categorias',         count(*) FROM categorias
UNION ALL SELECT 'ingredientes',       count(*) FROM ingredientes
UNION ALL SELECT 'plato_ingredientes', count(*) FROM plato_ingredientes
UNION ALL SELECT 'det_exclusiones',    count(*) FROM det_exclusiones
UNION ALL SELECT 'det_opciones_elegidas', count(*) FROM det_opciones_elegidas
UNION ALL SELECT 'mesas',              count(*) FROM mesas
UNION ALL SELECT 'menu_dia',           count(*) FROM menu_dia
UNION ALL SELECT 'gastos',             count(*) FROM gastos
UNION ALL SELECT 'categorias_gasto',   count(*) FROM categorias_gasto
UNION ALL SELECT 'cierres_caja',       count(*) FROM cierres_caja
UNION ALL SELECT 'roles',              count(*) FROM roles
UNION ALL SELECT 'metodos_pago',       count(*) FROM metodos_pago
UNION ALL SELECT 'empleados',          count(*) FROM empleados
UNION ALL SELECT 'asistencias',        count(*) FROM asistencias
UNION ALL SELECT 'adelantos_empleado', count(*) FROM adelantos_empleado
UNION ALL SELECT 'saldos_pendientes_empleado', count(*) FROM saldos_pendientes_empleado
UNION ALL SELECT 'pagos_empleado',     count(*) FROM pagos_empleado
UNION ALL SELECT 'descuentos_empleado', count(*) FROM descuentos_empleado
UNION ALL SELECT 'recetas',            count(*) FROM recetas
UNION ALL SELECT 'receta_secciones',   count(*) FROM receta_secciones
UNION ALL SELECT 'receta_ingredientes', count(*) FROM receta_ingredientes
UNION ALL SELECT 'push_subscripciones', count(*) FROM push_subscripciones
UNION ALL SELECT 'grupo_opciones',     count(*) FROM grupo_opciones
UNION ALL SELECT 'plato_grupos_opciones', count(*) FROM plato_grupos_opciones
-- tablas nuevas (deben iniciar vacías o con el seed de config_sistema)
UNION ALL SELECT 'config_sistema',     count(*) FROM config_sistema
UNION ALL SELECT 'notificaciones',     count(*) FROM notificaciones
UNION ALL SELECT 'reservas',           count(*) FROM reservas
UNION ALL SELECT 'inventario_movimientos', count(*) FROM inventario_movimientos
UNION ALL SELECT 'contratos_empleado', count(*) FROM contratos_empleado
UNION ALL SELECT 'bonificaciones_empleado', count(*) FROM bonificaciones_empleado
UNION ALL SELECT 'horarios_empleado',  count(*) FROM horarios_empleado
UNION ALL SELECT 'log_api',            count(*) FROM log_api
UNION ALL SELECT 'log_errores',        count(*) FROM log_errores
UNION ALL SELECT 'sesion_jwt',         count(*) FROM sesion_jwt
UNION ALL SELECT 'audit_log',          count(*) FROM audit_log
ORDER BY 1;

-- Integridad de dinero (debe coincidir con producción)
SELECT count(*)                        AS facturas,
       sum(fact_subtotal)              AS suma_subtotales,
       sum(fact_iva)                   AS suma_iva,
       sum(fact_total)                 AS suma_totales
FROM facturas;

SELECT count(*)                        AS pagos,
       sum(pago_monto)                 AS suma_montos,
       sum(pago_cambio)                AS suma_cambio
FROM pagos;

-- Tablas protegidas por RLS en producción: verificar que llegaron
SELECT (SELECT count(*) FROM usuarios)        AS usuarios,
       (SELECT count(*) FROM sesiones_staff)  AS sesiones_staff,
       (SELECT count(*) FROM mensajes)        AS mensajes,
       (SELECT count(*) FROM usuario_rol)     AS usuario_rol,
       (SELECT count(*) FROM historial_pedido) AS historial_pedido;

-- ============================================================================
-- FIN
-- ============================================================================
