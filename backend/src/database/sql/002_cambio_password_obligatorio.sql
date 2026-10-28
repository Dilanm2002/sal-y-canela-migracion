-- Contraseña temporal: el administrador le restablece la contraseña a un empleado que la olvidó y,
-- al entrar, el empleado debe crear una nueva antes de usar el sistema. Solo afecta a esa cuenta.
-- No destructiva: columna nueva con valor por defecto false (nadie queda marcado al aplicarla).
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS usu_debe_cambiar_password boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN usuarios.usu_debe_cambiar_password IS
  'true tras un restablecimiento de contraseña por el administrador: debe cambiarla al entrar';
