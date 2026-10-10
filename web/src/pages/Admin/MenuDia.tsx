import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui } from './ui';

interface MenuDiaRow {
  mendia_id: string;
  mendia_fecha: string;
  mendia_sopa_texto: string | null;
  mendia_plato_fuerte_texto: string | null;
  mendia_ensalada_texto: string | null;
  mendia_jugo_texto: string | null;
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}

export function MenuDia() {
  const [fecha, setFecha] = useState(hoy());
  const [sopa, setSopa] = useState('');
  const [platoFuerte, setPlatoFuerte] = useState('');
  const [ensalada, setEnsalada] = useState('');
  const [jugo, setJugo] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cargar(f: string) {
    setCargando(true);
    setError(null);
    try {
      const data = await api.get<MenuDiaRow | null>(`/menu-dia?fecha=${f}`);
      setSopa(data?.mendia_sopa_texto ?? '');
      setPlatoFuerte(data?.mendia_plato_fuerte_texto ?? '');
      setEnsalada(data?.mendia_ensalada_texto ?? '');
      setJugo(data?.mendia_jugo_texto ?? '');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar el menú del día.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    setMensaje(null);
    cargar(fecha);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  async function guardar() {
    setGuardando(true);
    setError(null);
    setMensaje(null);
    try {
      await api.put('/menu-dia', {
        fecha,
        sopa: sopa.trim() || null,
        platoFuerte: platoFuerte.trim() || null,
        ensalada: ensalada.trim() || null,
        jugo: jugo.trim() || null,
      });
      setMensaje('Menú del día guardado ✓');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo guardar el menú del día.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>📋 Menú del Día</h1>

      <div style={ui.card}>
        <label style={ui.label}>
          Fecha
          <input
            type="date"
            style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </label>

        {cargando ? (
          <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
        ) : (
          <>
            <label style={ui.label}>
              Sopa
              <input
                style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
                placeholder="Ej. Sopa de verduras"
                value={sopa}
                onChange={(e) => setSopa(e.target.value)}
              />
            </label>

            <label style={ui.label}>
              Plato fuerte
              <input
                style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
                placeholder="Ej. Seco de pollo"
                value={platoFuerte}
                onChange={(e) => setPlatoFuerte(e.target.value)}
              />
            </label>

            <label style={ui.label}>
              Ensalada
              <input
                style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
                placeholder="Ej. Ensalada mixta"
                value={ensalada}
                onChange={(e) => setEnsalada(e.target.value)}
              />
            </label>

            <label style={ui.label}>
              Jugo
              <input
                style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
                placeholder="Ej. Jugo de maracuyá"
                value={jugo}
                onChange={(e) => setJugo(e.target.value)}
              />
            </label>

            {error && <p role="alert" style={ui.error}>{error}</p>}
            {mensaje && <p role="status" style={ui.success}>{mensaje}</p>}

            <button style={ui.btn} onClick={guardar} disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
