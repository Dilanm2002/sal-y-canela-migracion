import { EventEmitter } from 'events';
import type { WebSocket } from 'ws';
import { CIERRE_SESION_REVOCADA, RealtimeService } from './realtime.service';

function socketFalso() {
  const ee = new EventEmitter() as EventEmitter & { readyState: number; enviados: string[]; send: jest.Mock; close: jest.Mock };
  ee.readyState = 1;
  ee.enviados = [];
  ee.send = jest.fn((m: string) => ee.enviados.push(m));
  ee.close = jest.fn(() => ee.emit('close'));
  return ee;
}

describe('RealtimeService', () => {
  it('difunde a todo el personal y dirige a un usuario', () => {
    const rt = new RealtimeService();
    const a = socketFalso();
    const b = socketFalso();
    rt.registrar(a as unknown as WebSocket, 'usuA', { personal: true });
    rt.registrar(b as unknown as WebSocket, 'usuB', { personal: true });

    rt.difundir('orders:changed', { pedId: 'ped1', tipo: 'creado' });
    expect(a.enviados).toHaveLength(1);
    expect(b.enviados).toHaveLength(1);
    expect(JSON.parse(a.enviados[0])).toMatchObject({ canal: 'orders:changed', payload: { pedId: 'ped1', tipo: 'creado' } });
    expect(JSON.parse(a.enviados[0]).ts).toEqual(expect.any(String));

    rt.aUsuario('usuB', 'waiter:called', { meseroId: 'usuB' });
    expect(a.enviados).toHaveLength(1);
    expect(b.enviados).toHaveLength(2);
  });

  it('no envía a sockets cerrados y los olvida al cerrarse', () => {
    const rt = new RealtimeService();
    const a = socketFalso();
    rt.registrar(a as unknown as WebSocket, 'usuA');
    a.readyState = 3;
    rt.difundir('menu:changed', { fecha: '2026-10-13' });
    expect(a.send).not.toHaveBeenCalled();
    a.emit('close');
    expect(rt.conectados()).toBe(0);
  });

  it('sesionRevocada avisa y cerrarSesionesDe corta con 4001', () => {
    const rt = new RealtimeService();
    const a = socketFalso();
    rt.registrar(a as unknown as WebSocket, 'usuA');
    rt.sesionRevocada('usuA');
    expect(JSON.parse(a.enviados[0])).toMatchObject({ canal: 'session:revoked', payload: { usuId: 'usuA' } });
    rt.cerrarSesionesDe('usuA');
    expect(a.close).toHaveBeenCalledWith(CIERRE_SESION_REVOCADA, 'Sesión revocada');
    expect(rt.conectados()).toBe(0);
  });
});
