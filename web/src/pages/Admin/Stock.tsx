import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui } from './ui';

interface Plato {
  plat_id: string;
  cat_id: string | null;
  cat_nombre: string | null;
  plat_nombre: string;
  plat_descripcion: string | null;
  plat_precio: string;
  plat_imagen: string | null;
  plat_tag: string | null;
  plat_destacado: boolean;
  plat_activo: boolean;
  plat_permite_excluir: boolean;
  stock: number;
  disponible: boolean;
}

interface Edicion {
  stock: string;
  disponible: boolean;
}

const LIMITE_STOCK_BAJO = 5;

export function Stock() {
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [ediciones, setEdiciones] = useState<Record<string, Edicion>>({});
  const [guardandoId, setGuardandoId] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      const data = await api.get<Plato[]>('/platos');
      setPlatos(data);
      setEdiciones(Object.fromEntries(data.map((p) => [p.plat_id, { stock: String(p.stock), disponible: p.disponible }])));
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo cargar el stock.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function cambiarStock(id: string, valor: string) {
    setEdiciones((prev) => ({ ...prev, [id]: { ...prev[id], stock: valor } }));
  }

  function sumarStock(id: string, delta: number) {
    setEdiciones((prev) => {
      const actual = Number(prev[id]?.stock ?? 0);
      const nuevo = Math.max(0, actual + delta);
      return { ...prev, [id]: { ...prev[id], stock: String(nuevo) } };
    });
  }

  function cambiarDisponible(id: string, valor: boolean) {
    setEdiciones((prev) => ({ ...prev, [id]: { ...prev[id], disponible: valor } }));
  }

  async function guardar(p: Plato) {
    const edicion = ediciones[p.plat_id];
    const stockNum = Number(edicion?.stock);
    if (!edicion || Number.isNaN(stockNum) || stockNum < 0) {
      setMensaje('Stock inválido.');
      return;
    }
    setGuardandoId(p.plat_id);
    try {
      await api.patch(`/platos/${p.plat_id}/stock`, { stock: stockNum, disponible: edicion.disponible });
      setMensaje(`Stock de "${p.plat_nombre}" actualizado.`);
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo actualizar el stock.');
    } finally {
      setGuardandoId(null);
    }
  }

  const platosFiltrados = platos.filter((p) => p.plat_nombre.toLowerCase().includes(busqueda.toLowerCase()));

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>📦 Stock</h1>

      <div style={ui.toolbar}>
        <input
          style={{ ...ui.input, minWidth: 260 }}
          placeholder="Buscar por nombre…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <button style={ui.btnGhost} onClick={cargar}>↻ Actualizar</button>
      </div>

      {mensaje && <p role="status" style={ui.success}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : platosFiltrados.length === 0 ? (
        <p style={ui.empty}>No hay platos que coincidan con la búsqueda.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Plato</th>
              <th style={ui.th}>Categoría</th>
              <th style={ui.th}>Stock actual</th>
              <th style={ui.th}>Nuevo stock</th>
              <th style={ui.th}>Disponible</th>
              <th style={ui.th}>Acción</th>
            </tr>
          </thead>
          <tbody>
            {platosFiltrados.map((p) => {
              const edicion = ediciones[p.plat_id] ?? { stock: String(p.stock), disponible: p.disponible };
              const bajo = p.stock <= LIMITE_STOCK_BAJO;
              return (
                <tr key={p.plat_id} style={bajo ? { background: 'rgba(220,38,38,0.08)' } : undefined}>
                  <td style={ui.td}>
                    {p.plat_nombre}
                    {bajo && <span style={{ ...ui.badge, marginLeft: '0.5rem', background: '#dc2626', color: '#fff' }}>Stock bajo</span>}
                  </td>
                  <td style={ui.td}>{p.cat_nombre ?? 'Sin categoría'}</td>
                  <td style={ui.td}>{p.stock}</td>
                  <td style={ui.td}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <button style={ui.btnGhost} onClick={() => sumarStock(p.plat_id, -1)}>−</button>
                      <input
                        type="number"
                        min="0"
                        style={{ ...ui.input, width: 80, textAlign: 'center' }}
                        value={edicion.stock}
                        onChange={(e) => cambiarStock(p.plat_id, e.target.value)}
                      />
                      <button style={ui.btnGhost} onClick={() => sumarStock(p.plat_id, 1)}>+</button>
                    </div>
                  </td>
                  <td style={ui.td}>
                    <input
                      type="checkbox"
                      checked={edicion.disponible}
                      onChange={(e) => cambiarDisponible(p.plat_id, e.target.checked)}
                    />
                  </td>
                  <td style={ui.td}>
                    <button style={ui.btnSm} onClick={() => guardar(p)} disabled={guardandoId === p.plat_id}>
                      {guardandoId === p.plat_id ? 'Guardando…' : 'Guardar'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
