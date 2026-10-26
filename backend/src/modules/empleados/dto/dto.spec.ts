import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ActualizarEmpleadoDto, CrearEmpleadoDto, EstadoClienteDto } from './empleado.dto';
import { DescuentoDto, DescuentosQueryDto, MovimientoDto, PagoNominaDto, RangoFechasQueryDto } from './rrhh.dto';

type Clase<T> = new () => T;
const campos = <T extends object>(cls: Clase<T>, plano: object) =>
  validateSync(plainToInstance(cls, plano), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);

describe('DTOs de empleados', () => {
  const valido = { usuario: 'qa_maria', password: 'Quinoa7mesa', nombre: 'María', roles: ['mesero'], pagoDia: 25 };

  it('CrearEmpleadoDto válido y con opcionales vacíos', () => {
    expect(campos(CrearEmpleadoDto, valido)).toEqual([]);
    expect(campos(CrearEmpleadoDto, { ...valido, email: '', telefono: '', apellido: '', fechaIngreso: '' })).toEqual([]);
    expect(campos(CrearEmpleadoDto, { ...valido, roles: undefined, pagoDia: null })).toEqual([]);
  });

  it('CrearEmpleadoDto rechaza datos inválidos', () => {
    expect(campos(CrearEmpleadoDto, { ...valido, password: 'clave20' })).toEqual(['password']); // 7 caracteres
    expect(campos(CrearEmpleadoDto, { ...valido, password: 'soloLetras' })).toEqual(['password']);
    expect(campos(CrearEmpleadoDto, { ...valido, password: '12345678' })).toEqual(['password']);
    // Palabra típica + números: se adivina primero
    expect(campos(CrearEmpleadoDto, { ...valido, password: 'clave2026' })).toEqual(['password']);
    expect(campos(CrearEmpleadoDto, { ...valido, password: 'SalyCanela2026' })).toEqual(['password']);
    expect(campos(CrearEmpleadoDto, { ...valido, password: 'Contraseña1' })).toEqual(['password']);
    expect(campos(CrearEmpleadoDto, { ...valido, usuario: 'a b' })).toEqual(['usuario']);
    // Un usuario con @ podría coincidir con el correo de otra cuenta y bloquear su login
    expect(campos(CrearEmpleadoDto, { ...valido, usuario: 'admin@restaurante.com' })).toEqual(['usuario']);
    expect(campos(CrearEmpleadoDto, { ...valido, roles: ['usuario'] })).toEqual(['roles']);
    expect(campos(CrearEmpleadoDto, { ...valido, email: 'malo' })).toEqual(['email']);
    expect(campos(CrearEmpleadoDto, { ...valido, telefono: '123' })).toEqual(['telefono']);
    expect(campos(CrearEmpleadoDto, { ...valido, pagoDia: -1 })).toEqual(['pagoDia']);
    expect(campos(CrearEmpleadoDto, { ...valido, fechaIngreso: '2026-02-30' })).toEqual(['fechaIngreso']);
    expect(campos(CrearEmpleadoDto, { ...valido, extra: 1 })).toEqual(['extra']);
  });

  it('ActualizarEmpleadoDto es parcial y no admite usuario/password', () => {
    expect(campos(ActualizarEmpleadoDto, {})).toEqual([]);
    expect(campos(ActualizarEmpleadoDto, { activo: false, roles: ['cocinero'], pagoDia: 30 })).toEqual([]);
    expect(campos(ActualizarEmpleadoDto, { activo: 'no' })).toEqual(['activo']);
    expect(campos(ActualizarEmpleadoDto, { password: 'abcd' })).toEqual(['password']);
  });

  it('EstadoClienteDto exige boolean', () => {
    expect(campos(EstadoClienteDto, { activo: true })).toEqual([]);
    expect(campos(EstadoClienteDto, {})).toEqual(['activo']);
  });
});

describe('DTOs de RRHH', () => {
  it('rango de fechas obligatorio', () => {
    expect(campos(RangoFechasQueryDto, { desde: '2026-10-01', hasta: '2026-10-31' })).toEqual([]);
    expect(campos(RangoFechasQueryDto, { desde: '2026-10-01' })).toEqual(['hasta']);
    expect(campos(DescuentosQueryDto, { desde: '2026-10-01', hasta: '2026-10-31', usuId: 'usu000000001' })).toEqual([]);
    expect(campos(DescuentosQueryDto, { desde: '2026-10-01', hasta: '2026-10-31', usuId: 'x' })).toEqual(['usuId']);
  });

  it('movimientos: monto > 0 (convierte string) y motivo opcional', () => {
    expect(campos(MovimientoDto, { monto: '20.5' })).toEqual([]);
    expect(campos(MovimientoDto, { monto: 0 })).toEqual(['monto']);
    expect(campos(MovimientoDto, { monto: 1.234 })).toEqual(['monto']);
  });

  it('descuento: motivo obligatorio de 2..200', () => {
    expect(campos(DescuentoDto, { monto: 3, motivo: 'Rompió 2 vasos' })).toEqual([]);
    expect(campos(DescuentoDto, { monto: 3 })).toEqual(['motivo']);
    expect(campos(DescuentoDto, { monto: 3, motivo: ' a ' })).toEqual(['motivo']);
  });

  it('pago de nómina: montos ≥ 0 y días enteros', () => {
    const pago = { desde: '2026-10-05', hasta: '2026-10-11', dias: 6, subtotal: 150, descuentos: 0, adelanto: 0, saldoAnterior: 0, montoEntregado: 150 };
    expect(campos(PagoNominaDto, pago)).toEqual([]);
    expect(campos(PagoNominaDto, { ...pago, montoEntregado: -1 })).toEqual(['montoEntregado']);
    expect(campos(PagoNominaDto, { ...pago, dias: 1.5 })).toEqual(['dias']);
    expect(campos(PagoNominaDto, { ...pago, desde: 'ayer' })).toEqual(['desde']);
    const sinSubtotal: Record<string, unknown> = { ...pago };
    delete sinSubtotal.subtotal;
    expect(campos(PagoNominaDto, sinSubtotal)).toEqual(['subtotal']);
  });
});
