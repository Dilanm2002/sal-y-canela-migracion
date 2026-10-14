import { Rol, rolPrincipal } from '../../../common/auth/scopes';

/**
 * Reglas puras del módulo de empleados, RRHH y nómina (03 §8 y §17.9). No tocan la base:
 * se prueban en reglas-empleado.spec.ts y las usan EmpleadosService y RrhhService.
 */

/** Roles que se pueden asignar desde «Empleados» (el rol `usuario` es solo de clientes). */
export const ROLES_EMPLEADO = [Rol.ADMINISTRADOR, Rol.CAJERO, Rol.MESERO, Rol.COCINERO] as const;

/** Rol por defecto si el formulario no envía ninguno (igual que migracion/server). */
export const ROL_POR_DEFECTO = Rol.CAJERO;

export const MSG_COCINERO_EXCLUSIVO = 'El rol cocinero no se puede combinar con otros roles.';
export const MSG_RANGO_FECHAS = 'Rango de fechas no válido.';
export const MSG_EMPLEADO_NO_EXISTE = 'El empleado no existe.';
export const MOTIVO_PAGO_PARCIAL = 'Pago parcial del período';

/** Quita repetidos y aplica el rol por defecto cuando la lista llega vacía. */
export function normalizarRoles(roles?: readonly string[] | null): Rol[] {
  const unicos = [...new Set(roles ?? [])] as Rol[];
  return unicos.length ? unicos : [ROL_POR_DEFECTO];
}

/** Devuelve el mensaje de error o null si la combinación es válida (cocinero es exclusivo). */
export function errorRoles(roles: readonly string[]): string | null {
  if (roles.includes(Rol.COCINERO) && roles.length > 1) return MSG_COCINERO_EXCLUSIVO;
  return null;
}

/** Valor de la columna legada `usuarios.usu_rol` (la lee `verificar_login` del sitio estático). */
export const usuRolLegado = (roles: readonly string[]): Rol => rolPrincipal([...roles]);

/** Redondeo monetario a 2 decimales sin el error de 1.005 → 1.00. */
export const round2 = (v: number): number => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

const aCentavos = (v: unknown): number => Math.round(Number(v ?? 0) * 100);

/** `desde <= hasta` (ambas 'YYYY-MM-DD'; la comparación de texto basta con ese formato). */
export const rangoValido = (desde: string, hasta: string): boolean => !!desde && !!hasta && desde <= hasta;

export interface MontosPago {
  subtotal: number;
  descuentos: number;
  adelanto: number;
  saldoAnterior: number;
  montoEntregado: number;
}

/**
 * Paso 1 de 03 §17.9: `total = round2(subtotal + saldoAnterior - descuentos - adelanto)` y
 * `diferencia = max(total - montoEntregado, 0)` (lo que queda debiéndose al empleado; es la
 * semántica que el sitio estático ya guardó en producción).
 */
export function calcularPago(m: MontosPago): { total: number; diferencia: number } {
  const total = round2(m.subtotal + m.saldoAnterior - m.descuentos - m.adelanto);
  const diferencia = round2(Math.max(total - m.montoEntregado, 0));
  return { total, diferencia };
}

/** Si la diferencia amerita un saldo pendiente nuevo (mismo umbral del estático). */
export const generaSaldoPendiente = (diferencia: number): boolean => diferencia > 0.004;

/**
 * Adelanto que se descuenta en el período: no más de lo que se le debe al empleado después de
 * sus descuentos (`vista-admin.js` L3818: `min(saldoAdelantos, max(subtotal - descuentos, 0))`).
 */
export function adelantoADescontar(subtotal: number, descuentos: number, adelantoPendiente: number): number {
  return round2(Math.min(Math.max(adelantoPendiente, 0), Math.max(subtotal - descuentos, 0)));
}

export interface FilaPendiente {
  id: string;
  falta: number | string;
}

/**
 * Reparte `monto` sobre las filas pendientes en orden (las más antiguas primero), sin pasarse de
 * lo que falta en cada una. Es el bucle de 03 §8.8, en centavos para no arrastrar decimales.
 * Devuelve solo las filas a las que se les aplica algo.
 */
export function repartir(monto: number, filas: readonly FilaPendiente[]): { id: string; aplicar: number }[] {
  let restante = aCentavos(monto);
  const out: { id: string; aplicar: number }[] = [];
  for (const f of filas) {
    if (restante <= 0) break;
    const falta = aCentavos(f.falta);
    if (falta <= 0) continue;
    const aplicar = Math.min(falta, restante);
    out.push({ id: f.id, aplicar: aplicar / 100 });
    restante -= aplicar;
  }
  return out;
}

export interface MarcaExistente {
  asis_entrada: string | Date | null;
  asis_salida: string | Date | null;
}

/** Qué hace POST /attendance según la fila de hoy: entrada → salida → completa (idempotente). */
export function accionAsistencia(existente: MarcaExistente | null): 'insertar' | 'entrada' | 'salida' | 'completa' {
  if (!existente) return 'insertar';
  if (!existente.asis_entrada) return 'entrada';
  if (!existente.asis_salida) return 'salida';
  return 'completa';
}

export interface DatosPreview {
  dias: number;
  pagoDia: number;
  descuentos: number;
  adelantoPendiente: number;
  saldoAnterior: number;
}

/** Cálculo de GET /employees/:usuId/payroll-preview a partir de los agregados de la base. */
export function calcularPreview(d: DatosPreview) {
  const subtotal = round2(d.dias * d.pagoDia);
  const descuentos = round2(d.descuentos);
  const adelanto = adelantoADescontar(subtotal, descuentos, d.adelantoPendiente);
  const saldoAnterior = round2(d.saldoAnterior);
  const { total } = calcularPago({ subtotal, descuentos, adelanto, saldoAnterior, montoEntregado: 0 });
  return { dias: d.dias, pagoDia: round2(d.pagoDia), subtotal, descuentos, adelanto, adelantoPendiente: round2(d.adelantoPendiente), saldoAnterior, total };
}

export const MSG_NOMINA_DESACTUALIZADA =
  'Los datos de la nómina cambiaron desde la vista previa (días, subtotal o descuentos). Vuelve a calcularla antes de pagar.';
export const MSG_ADELANTO_EXCEDE = 'El adelanto a descontar supera los adelantos pendientes del empleado.';
export const MSG_SALDO_EXCEDE = 'El saldo anterior supera los saldos pendientes del empleado.';

export interface NominaReal {
  dias: number;
  pagoDia: number;
  descuentos: number;
  adelantoPendiente: number;
  saldoPendiente: number;
}

/**
 * Contrasta lo que manda el cliente con lo que hay en la base (dentro de la tx, con el empleado
 * bloqueado). Devuelve el mensaje del 409 o null si el pago es coherente. Compara en centavos.
 */
export function errorPagoNomina(
  dto: { dias: number; subtotal: number; descuentos: number; adelanto: number; saldoAnterior: number },
  real: NominaReal,
): string | null {
  if (
    dto.dias !== real.dias ||
    aCentavos(dto.subtotal) !== aCentavos(real.dias * real.pagoDia) ||
    aCentavos(dto.descuentos) !== aCentavos(real.descuentos)
  ) return MSG_NOMINA_DESACTUALIZADA;
  if (aCentavos(dto.adelanto) > aCentavos(real.adelantoPendiente)) return MSG_ADELANTO_EXCEDE;
  if (aCentavos(dto.saldoAnterior) > aCentavos(real.saldoPendiente)) return MSG_SALDO_EXCEDE;
  return null;
}
