import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui } from './ui';

interface Mensaje {
  mens_id: string;
  mens_nombre: string;
  mens_email: string;
  mens_telefono: string | null;
  mens_mensaje: string;
  mens_leido: boolean;
  mens_enviado_en: string;
}

export function Mensajes() {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      const data = await api.get<Mensaje[]>('/messages');
      const ordenados = [...data].sort(
        (a, b) => new Date(b.mens_enviado_en).getTime() - new Date(a.mens_enviado_en).getTime()
      );
      setMensajes(ordenados);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudieron cargar los mensajes.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function marcarLeido(mensId: string) {
    try {
      await api.patch(`/messages/${mensId}/read`);
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo marcar como leído.');
    }
  }

  const sinLeer = mensajes.filter((m) => !m.mens_leido).length;

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Mensajes</h1>

      <div style={ui.toolbar}>
        <div style={ui.kpi}>
          <div style={ui.kpiVal}>{sinLeer}</div>
          <div style={ui.kpiLabel}>SIN LEER</div>
        </div>
        <button onClick={cargar} style={ui.btnGhost}>↻ Actualizar</button>
      </div>

      {mensaje && <p style={ui.error}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : mensajes.length === 0 ? (
        <p style={ui.empty}>No hay mensajes.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {mensajes.map((m) => (
            <div
              key={m.mens_id}
              style={{
                ...ui.card,
                borderLeft: m.mens_leido ? '4px solid var(--border)' : '4px solid var(--cinnamon)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ color: 'var(--brown-dark)', fontWeight: m.mens_leido ? 600 : 800 }}>
                    {m.mens_nombre}
                  </strong>
                  {!m.mens_leido && (
                    <span style={{ ...ui.badge, background: 'var(--cinnamon)', color: '#fff', marginLeft: '0.5rem' }}>Nuevo</span>
                  )}
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    {m.mens_email}{m.mens_telefono ? ` · ${m.mens_telefono}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {new Date(m.mens_enviado_en).toLocaleString('es-EC')}
                  </div>
                  {!m.mens_leido && (
                    <button onClick={() => marcarLeido(m.mens_id)} style={{ ...ui.btnSm, marginTop: '0.4rem' }}>
                      Marcar leído
                    </button>
                  )}
                </div>
              </div>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.9rem', color: 'var(--text)' }}>{m.mens_mensaje}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
