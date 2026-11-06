-- Multa por no registrar el menú del día: registro de los días ya revisados. Cada día hábil se revisa
-- una sola vez, al vencer su plazo; así, si el administrador quita una multa equivocada, no vuelve a
-- crearse. No destructiva: solo crea una tabla nueva.
CREATE TABLE IF NOT EXISTS multas_menu_dia (
  mmd_fecha        date PRIMARY KEY,
  mmd_con_menu     boolean NOT NULL,
  mmd_multados     integer NOT NULL DEFAULT 0,
  mmd_revisado_en  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE multas_menu_dia IS 'Días hábiles ya revisados para la multa por menú del día sin registrar';
