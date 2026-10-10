import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, money, fecha } from './ui';

interface Cliente {
  usu_id: string;
  usu_nombre: string;
  usu_apellido: string | null;
  usu_email: string | null;
  usu_telefono: string | null;
  usu_activo: boolean;
  usu_created_at: string;
  pedidos_total: string;
  gastado_total: string;
}

export function Clientes() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  async function cargar() {
    setCargando(true);
    try {
      const data = await api.get<Cliente[]>('/customers');
      setClientes(data);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudieron cargar los clientes.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter((c) => {
      const nombreCompleto = `${c.usu_nombre} ${c.usu_apellido ?? ''}`.toLowerCase();
      const email = (c.usu_email ?? '').toLowerCase();
      return nombreCompleto.includes(q) || email.includes(q);
    });
  }, [clientes, busqueda]);

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Clientes</h1>

      <div style={ui.toolbar}>
        <input
          style={ui.input}
          type="text"
          placeholder="Buscar por nombre o email…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <button onClick={cargar} style={ui.btnGhost}>↻ Actualizar</button>
      </div>

      {mensaje && <p style={ui.error}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : filtrados.length === 0 ? (
        <p style={ui.empty}>No se encontraron clientes.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Nombre</th>
              <th style={ui.th}>Email</th>
              <th style={ui.th}>Teléfono</th>
              <th style={ui.th}>Pedidos</th>
              <th style={ui.th}>Gastado</th>
              <th style={ui.th}>Registrado</th>
              <th style={ui.th}>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((c) => (
              <tr key={c.usu_id}>
                <td style={ui.td}>{c.usu_nombre} {c.usu_apellido ?? ''}</td>
                <td style={ui.td}>{c.usu_email ?? '—'}</td>
                <td style={ui.td}>{c.usu_telefono ?? '—'}</td>
                <td style={ui.td}>{c.pedidos_total}</td>
                <td style={ui.td}>{money(c.gastado_total)}</td>
                <td style={ui.td}>{fecha(c.usu_created_at)}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: c.usu_activo ? '#dcfce7' : '#fee2e2', color: c.usu_activo ? '#16a34a' : '#dc2626' }}>
                    {c.usu_activo ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
