-- 004 · Cocina: cuántas sopas de cada pedido ya salieron (y cuándo).
-- La cantidad (no un sí/no) permite saber si después se agregaron más almuerzos con sopa.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS ped_sopas_despachadas integer NOT NULL DEFAULT 0;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS ped_sopas_en timestamptz;
