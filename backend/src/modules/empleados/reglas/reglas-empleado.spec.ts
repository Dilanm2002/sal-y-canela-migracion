import { Rol } from '../../../common/auth/scopes';
import {
  MSG_ADELANTO_EXCEDE, MSG_NOMINA_DESACTUALIZADA, MSG_SALDO_EXCEDE, errorPagoNomina,
  MSG_COCINERO_EXCLUSIVO, accionAsistencia, adelantoADescontar, calcularPago, calcularPreview, errorRoles,
  generaSaldoPendiente, normalizarRoles, rangoValido, repartir, round2, usuRolLegado,
} from './reglas-empleado';

describe('roles de empleado', () => {
  it('normalizarRoles: vacío → cajero y quita repetidos', () => {
    expect(normalizarRoles(undefined)).toEqual([Rol.CAJERO]);
    expect(normalizarRoles([])).toEqual([Rol.CAJERO]);
    expect(normalizarRoles(['mesero', 'mesero', 'cajero'])).toEqual([Rol.MESERO, Rol.CAJERO]);
  });
  it('cocinero es exclusivo', () => {
    expect(errorRoles(['cocinero'])).toBeNull();
    expect(errorRoles(['cajero', 'mesero'])).toBeNull();
    expect(errorRoles(['cocinero', 'mesero'])).toBe(MSG_COCINERO_EXCLUSIVO);
    expect(errorRoles(['cajero', 'cocinero'])).toBe(MSG_COCINERO_EXCLUSIVO);
  });
  it('usu_rol legado = rol principal', () => {
    expect(usuRolLegado(['mesero', 'cajero'])).toBe(Rol.CAJERO);
    expect(usuRolLegado(['mesero', 'administrador'])).toBe(Rol.ADMINISTRADOR);
    expect(usuRolLegado(['cocinero'])).toBe(Rol.COCINERO);
  });
});

describe('nómina (03 §17.9)', () => {
  it('round2 y rango', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(rangoValido('2026-10-01', '2026-10-01')).toBe(true);
    expect(rangoValido('2026-10-02', '2026-10-01')).toBe(false);
    expect(rangoValido('', '2026-10-01')).toBe(false);
  });

  it('total y diferencia = max(total - entregado, 0)', () => {
    const base = { subtotal: 150, descuentos: 5, adelanto: 20, saldoAnterior: 10 };
    expect(calcularPago({ ...base, montoEntregado: 135 })).toEqual({ total: 135, diferencia: 0 });
    expect(calcularPago({ ...base, montoEntregado: 100 })).toEqual({ total: 135, diferencia: 35 });
    // Entregar de más no deja diferencia negativa
    expect(calcularPago({ ...base, montoEntregado: 200 })).toEqual({ total: 135, diferencia: 0 });
    // Decimales: 0.1 + 0.2 no deja residuos
    expect(calcularPago({ subtotal: 0.1, descuentos: 0, adelanto: 0, saldoAnterior: 0.2, montoEntregado: 0 })).toEqual({ total: 0.3, diferencia: 0.3 });
  });

  it('saldo pendiente solo si la diferencia supera medio centavo', () => {
    expect(generaSaldoPendiente(0)).toBe(false);
    expect(generaSaldoPendiente(0.004)).toBe(false);
    expect(generaSaldoPendiente(0.01)).toBe(true);
  });

  it('adelanto a descontar no supera lo que se le debe tras descuentos', () => {
    expect(adelantoADescontar(100, 10, 30)).toBe(30);
    expect(adelantoADescontar(100, 90, 30)).toBe(10);
    expect(adelantoADescontar(10, 20, 30)).toBe(0);
    expect(adelantoADescontar(100, 0, 0)).toBe(0);
  });

  it('repartir aplica en orden, sin pasarse, en centavos', () => {
    const filas = [
      { id: 'a', falta: '10.00' },
      { id: 'b', falta: '0' },
      { id: 'c', falta: 5.5 },
      { id: 'd', falta: '7.25' },
    ];
    expect(repartir(12.3, filas)).toEqual([
      { id: 'a', aplicar: 10 },
      { id: 'c', aplicar: 2.3 },
    ]);
    expect(repartir(100, filas)).toEqual([
      { id: 'a', aplicar: 10 },
      { id: 'c', aplicar: 5.5 },
      { id: 'd', aplicar: 7.25 },
    ]);
    expect(repartir(0, filas)).toEqual([]);
    expect(repartir(0.1 + 0.2, [{ id: 'x', falta: '0.30' }])).toEqual([{ id: 'x', aplicar: 0.3 }]);
  });

  it('preview: subtotal = días × pago/día y total con adelanto limitado', () => {
    expect(calcularPreview({ dias: 5, pagoDia: 25, descuentos: 3.5, adelantoPendiente: 40, saldoAnterior: 12 })).toEqual({
      dias: 5, pagoDia: 25, subtotal: 125, descuentos: 3.5, adelanto: 40, adelantoPendiente: 40, saldoAnterior: 12, total: 93.5,
    });
    // Sin días: el adelanto no se descuenta, solo queda el saldo a favor
    expect(calcularPreview({ dias: 0, pagoDia: 25, descuentos: 0, adelantoPendiente: 40, saldoAnterior: 12 }).total).toBe(12);
  });
});

describe('asistencia: entrada → salida → completa', () => {
  it('decide la acción según la fila de hoy', () => {
    expect(accionAsistencia(null)).toBe('insertar');
    expect(accionAsistencia({ asis_entrada: null, asis_salida: null })).toBe('entrada');
    expect(accionAsistencia({ asis_entrada: '2026-10-13T13:00:00Z', asis_salida: null })).toBe('salida');
    expect(accionAsistencia({ asis_entrada: '2026-10-13T13:00:00Z', asis_salida: '2026-10-13T22:00:00Z' })).toBe('completa');
  });
});


describe('errorPagoNomina', () => {
  const real = { dias: 2, pagoDia: 20, descuentos: 3.5, adelantoPendiente: 20, saldoPendiente: 0 };
  const ok = { dias: 2, subtotal: 40, descuentos: 3.5, adelanto: 20, saldoAnterior: 0 };

  it('acepta un pago que coincide con la base', () => {
    expect(errorPagoNomina(ok, real)).toBeNull();
    expect(errorPagoNomina({ ...ok, adelanto: 10 }, real)).toBeNull();
  });
  it('409 si días, subtotal o descuentos no coinciden (período ya pagado o datos nuevos)', () => {
    expect(errorPagoNomina({ ...ok, dias: 1 }, real)).toBe(MSG_NOMINA_DESACTUALIZADA);
    expect(errorPagoNomina(ok, { ...real, dias: 0 })).toBe(MSG_NOMINA_DESACTUALIZADA);
    expect(errorPagoNomina({ ...ok, subtotal: 60 }, real)).toBe(MSG_NOMINA_DESACTUALIZADA);
    expect(errorPagoNomina({ ...ok, descuentos: 0 }, real)).toBe(MSG_NOMINA_DESACTUALIZADA);
  });
  it('rechaza adelanto o saldo anterior mayores a lo pendiente', () => {
    expect(errorPagoNomina({ ...ok, adelanto: 50 }, real)).toBe(MSG_ADELANTO_EXCEDE);
    expect(errorPagoNomina({ ...ok, saldoAnterior: 30 }, real)).toBe(MSG_SALDO_EXCEDE);
  });
});
