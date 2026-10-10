import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, money, fecha } from './ui';

interface Gasto {
  gast_id: string;
  gast_descripcion: string;
  gast_monto: string;
  gast_fecha: string;
  gast_hora: string;
  gast_metodo_pago: string;
  usu_id: string;
  catgast_nombre: string | null;
}

interface Categoria {
  catgast_id: string;
  catgast_nombre: string;
}

type MetodoPago = 'efectivo' | 'transferencia' | 'externo';

function hace30Dias() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}

const METODO_LABEL: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  externo: 'Externo',
};

const METODO_COLOR: Record<string, string> = {
  efectivo: '#16a34a',
  transferencia: '#2563eb',
  externo: '#9333ea',
};

export function Gastos() {
  const [desde, setDesde] = useState(hace30Dias());
  const [hasta, setHasta] = useState(hoy());
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);

  async function cargar() {
    setCargando(true);
    try {
      setGastos(await api.get<Gasto[]>(`/gastos?desde=${desde}&hasta=${hasta}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los gastos.');
    } finally {
      setCargando(false);
    }
  }

  async function cargarCategorias() {
    try {
      setCategorias(await api.get<Categoria[]>('/gastos/categorias'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar las categorías.');
    }
  }

  useEffect(() => {
    cargarCategorias();
  }, []);

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta]);

  async function eliminar(id: string) {
    if (!window.confirm('¿Eliminar este gasto?')) return;
    try {
      await api.delete(`/gastos/${id}`);
      cargar();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo eliminar el gasto.');
    }
  }

  const total = gastos.reduce((s, g) => s + Number(g.gast_monto), 0);

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>💸 Gastos</h1>

      <div style={ui.kpiRow}>
        <div style={ui.kpi}>
          <div style={ui.kpiVal}>{money(total)}</div>
          <div style={ui.kpiLabel}>TOTAL EN EL RANGO</div>
        </div>
        <div style={ui.kpi}>
          <div style={ui.kpiVal}>{gastos.length}</div>
          <div style={ui.kpiLabel}>GASTOS REGISTRADOS</div>
        </div>
      </div>

      <div style={ui.toolbar}>
        <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          Desde{' '}
          <input type="date" style={ui.input} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          Hasta{' '}
          <input type="date" style={ui.input} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <button style={ui.btn} onClick={() => setModalAbierto(true)}>+ Nuevo gasto</button>
        <button style={ui.btnGhost} onClick={cargar}>↻ Actualizar</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : gastos.length === 0 ? (
        <p style={ui.empty}>No hay gastos en el rango seleccionado.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Fecha</th>
              <th style={ui.th}>Hora</th>
              <th style={ui.th}>Descripción</th>
              <th style={ui.th}>Categoría</th>
              <th style={ui.th}>Método</th>
              <th style={ui.th}>Monto</th>
              <th style={ui.th}></th>
            </tr>
          </thead>
          <tbody>
            {gastos.map((g) => (
              <tr key={g.gast_id}>
                <td style={ui.td}>{fecha(g.gast_fecha)}</td>
                <td style={ui.td}>{g.gast_hora}</td>
                <td style={ui.td}>{g.gast_descripcion}</td>
                <td style={ui.td}>{g.catgast_nombre ?? '—'}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: `${METODO_COLOR[g.gast_metodo_pago] ?? '#6b7280'}22`, color: METODO_COLOR[g.gast_metodo_pago] ?? '#6b7280' }}>
                    {METODO_LABEL[g.gast_metodo_pago] ?? g.gast_metodo_pago}
                  </span>
                </td>
                <td style={ui.td}>{money(g.gast_monto)}</td>
                <td style={ui.td}>
                  <button style={ui.btnDanger} onClick={() => eliminar(g.gast_id)}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {modalAbierto && (
        <NuevoGastoModal
          categorias={categorias}
          onClose={() => setModalAbierto(false)}
          onCreado={() => {
            setModalAbierto(false);
            cargar();
          }}
        />
      )}
    </div>
  );
}

function NuevoGastoModal({
  categorias,
  onClose,
  onCreado,
}: {
  categorias: Categoria[];
  onClose: () => void;
  onCreado: () => void;
}) {
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    if (!descripcion.trim() || !monto || Number(monto) <= 0) {
      setError('Descripción y monto (mayor a 0) son obligatorios.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await api.post('/gastos', {
        descripcion: descripcion.trim(),
        monto: Number(monto),
        categoriaId: categoriaId || undefined,
        metodoPago,
      });
      onCreado();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo crear el gasto.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div style={ui.modalOverlay}>
      <div onClick={onClose} style={ui.modalBackdrop} />
      <div style={ui.modalBox}>
        <h2 style={ui.modalTitle}>Nuevo gasto</h2>

        <label style={ui.label}>
          Descripción
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </label>

        <label style={ui.label}>
          Monto
          <input
            type="number"
            step="0.01"
            style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
          />
        </label>

        <label style={ui.label}>
          Categoría
          <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
            <option value="">— Sin categoría —</option>
            {categorias.map((c) => (
              <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>
            ))}
          </select>
        </label>

        <label style={ui.label}>
          Método de pago
          <select
            style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }}
            value={metodoPago}
            onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
          >
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
            <option value="externo">Externo</option>
          </select>
        </label>

        {error && <p style={ui.error}>{error}</p>}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button style={{ ...ui.btnGhost, flex: 1 }} onClick={onClose}>Cancelar</button>
          <button style={{ ...ui.btn, flex: 1 }} disabled={enviando} onClick={guardar}>
            {enviando ? 'Guardando…' : 'Guardar gasto'}
          </button>
        </div>
      </div>
    </div>
  );
}
