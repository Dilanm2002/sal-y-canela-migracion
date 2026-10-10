import { Fragment, useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, money } from './ui';

interface Categoria {
  cat_id: string;
  cat_nombre: string;
  cat_descripcion: string | null;
  cat_color: string | null;
}

interface IngredientePlato {
  ing_id: string;
  ing_nombre: string;
  pi_descuento: boolean;
}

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

interface PlatoFormState {
  catId: string;
  nombre: string;
  descripcion: string;
  precio: string;
  imagen: string;
  tag: string;
  destacado: boolean;
  permiteExcluir: boolean;
  stockInicial: string;
}

function formVacio(): PlatoFormState {
  return { catId: '', nombre: '', descripcion: '', precio: '', imagen: '', tag: '', destacado: false, permiteExcluir: true, stockInicial: '0' };
}

function formDesdePlato(p: Plato): PlatoFormState {
  return {
    catId: p.cat_id ?? '',
    nombre: p.plat_nombre,
    descripcion: p.plat_descripcion ?? '',
    precio: p.plat_precio,
    imagen: p.plat_imagen ?? '',
    tag: p.plat_tag ?? '',
    destacado: p.plat_destacado,
    permiteExcluir: p.plat_permite_excluir,
    stockInicial: String(p.stock),
  };
}

export function Productos() {
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState('');
  const [catFiltro, setCatFiltro] = useState('');

  const [modalPlato, setModalPlato] = useState<'nuevo' | Plato | null>(null);
  const [modalCategoria, setModalCategoria] = useState(false);

  const [expandido, setExpandido] = useState<string | null>(null);
  const [ingredientesPorPlato, setIngredientesPorPlato] = useState<Record<string, IngredientePlato[]>>({});

  async function cargar() {
    setCargando(true);
    try {
      const [p, c] = await Promise.all([
        api.get<Plato[]>('/platos'),
        api.get<Categoria[]>('/categorias'),
      ]);
      setPlatos(p);
      setCategorias(c);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo cargar el catálogo.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function eliminar(p: Plato) {
    if (!window.confirm('¿Eliminar este plato?')) return;
    try {
      await api.delete(`/platos/${p.plat_id}`);
      setMensaje('Plato eliminado.');
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo eliminar el plato.');
    }
  }

  async function toggleExpandir(platId: string) {
    if (expandido === platId) {
      setExpandido(null);
      return;
    }
    setExpandido(platId);
    if (!ingredientesPorPlato[platId]) {
      try {
        const data = await api.get<IngredientePlato[]>(`/platos/${platId}/ingredientes`);
        setIngredientesPorPlato((prev) => ({ ...prev, [platId]: data }));
      } catch {
        // detalle opcional: si falla, simplemente no se muestran ingredientes
      }
    }
  }

  const platosFiltrados = platos.filter((p) => {
    const coincideNombre = p.plat_nombre.toLowerCase().includes(busqueda.toLowerCase());
    const coincideCat = !catFiltro || p.cat_id === catFiltro;
    return coincideNombre && coincideCat;
  });

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>🍽️ Productos</h1>

      <div style={ui.toolbar}>
        <button style={ui.btn} onClick={() => setModalPlato('nuevo')}>+ Nuevo plato</button>
        <button style={ui.btnGhost} onClick={() => setModalCategoria(true)}>+ Nueva categoría</button>
        <input
          style={{ ...ui.input, minWidth: 220 }}
          placeholder="Buscar por nombre…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <select style={ui.select} value={catFiltro} onChange={(e) => setCatFiltro(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.cat_id} value={c.cat_id}>{c.cat_nombre}</option>
          ))}
        </select>
        <button style={ui.btnGhost} onClick={cargar}>↻ Actualizar</button>
      </div>

      {mensaje && <p role="status" style={ui.success}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : platosFiltrados.length === 0 ? (
        <p style={ui.empty}>No hay platos que coincidan con el filtro.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Plato</th>
              <th style={ui.th}>Categoría</th>
              <th style={ui.th}>Precio</th>
              <th style={ui.th}>Destacado</th>
              <th style={ui.th}>Stock</th>
              <th style={ui.th}>Disponible</th>
              <th style={ui.th}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {platosFiltrados.map((p) => (
              <Fragment key={p.plat_id}>
                <tr>
                  <td style={ui.td}>
                    <button
                      onClick={() => toggleExpandir(p.plat_id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, color: 'var(--brown-dark)', padding: 0, textAlign: 'left' }}
                      title="Ver ingredientes"
                    >
                      {expandido === p.plat_id ? '▾' : '▸'} {p.plat_nombre}
                    </button>
                    {p.plat_tag && <span style={{ ...ui.badge, marginLeft: '0.5rem', background: 'var(--cream-dk)', color: 'var(--brown-dark)' }}>{p.plat_tag}</span>}
                  </td>
                  <td style={ui.td}>{p.cat_nombre ?? 'Sin categoría'}</td>
                  <td style={ui.td}>{money(p.plat_precio)}</td>
                  <td style={ui.td}>
                    {p.plat_destacado && <span style={{ ...ui.badge, background: 'var(--cinnamon)', color: '#fff' }}>★ Destacado</span>}
                  </td>
                  <td style={ui.td}>{p.stock}</td>
                  <td style={ui.td}>
                    <span style={{ ...ui.badge, background: p.disponible ? '#16a34a' : '#dc2626', color: '#fff' }}>
                      {p.disponible ? 'Disponible' : 'No disponible'}
                    </span>
                  </td>
                  <td style={ui.td}>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button style={ui.btnSm} onClick={() => setModalPlato(p)}>Editar</button>
                      <button style={ui.btnDanger} onClick={() => eliminar(p)}>Eliminar</button>
                    </div>
                  </td>
                </tr>
                {expandido === p.plat_id && (
                  <tr>
                    <td style={ui.td} colSpan={7}>
                      {p.plat_descripcion && <p style={{ margin: '0 0 0.5rem', color: 'var(--text-muted)' }}>{p.plat_descripcion}</p>}
                      {ingredientesPorPlato[p.plat_id] === undefined ? (
                        <span style={{ color: 'var(--text-muted)' }}>Cargando ingredientes…</span>
                      ) : ingredientesPorPlato[p.plat_id].length === 0 ? (
                        <span style={{ color: 'var(--text-muted)' }}>Sin ingredientes registrados.</span>
                      ) : (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          {ingredientesPorPlato[p.plat_id].map((ing) => (
                            <span key={ing.ing_id} style={{ ...ui.badge, background: 'var(--cream-dk)', color: 'var(--brown-dark)' }}>
                              {ing.ing_nombre}{ing.pi_descuento ? ' (excluible)' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      {modalPlato && (
        <PlatoModal
          plato={modalPlato === 'nuevo' ? null : modalPlato}
          categorias={categorias}
          onClose={() => setModalPlato(null)}
          onSaved={() => {
            setModalPlato(null);
            setMensaje('Plato guardado.');
            cargar();
          }}
        />
      )}

      {modalCategoria && (
        <CategoriaModal
          onClose={() => setModalCategoria(false)}
          onSaved={() => {
            setModalCategoria(false);
            setMensaje('Categoría creada.');
            cargar();
          }}
        />
      )}
    </div>
  );
}

function PlatoModal({ plato, categorias, onClose, onSaved }: { plato: Plato | null; categorias: Categoria[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<PlatoFormState>(plato ? formDesdePlato(plato) : formVacio());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    const nombre = form.nombre.trim();
    const precioNum = Number(form.precio);
    if (!nombre) {
      setError('El nombre es obligatorio.');
      return;
    }
    if (!form.precio || Number.isNaN(precioNum) || precioNum < 0) {
      setError('Ingresa un precio válido.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      if (plato) {
        await api.patch(`/platos/${plato.plat_id}`, {
          nombre,
          descripcion: form.descripcion.trim() || undefined,
          precio: precioNum,
          imagen: form.imagen.trim() || undefined,
          tag: form.tag.trim() || undefined,
          destacado: form.destacado,
          permiteExcluir: form.permiteExcluir,
        });
      } else {
        await api.post('/platos', {
          catId: form.catId || undefined,
          nombre,
          descripcion: form.descripcion.trim() || undefined,
          precio: precioNum,
          imagen: form.imagen.trim() || undefined,
          tag: form.tag.trim() || undefined,
          destacado: form.destacado,
          permiteExcluir: form.permiteExcluir,
          stockInicial: form.stockInicial ? Number(form.stockInicial) : undefined,
        });
      }
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo guardar el plato.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div style={ui.modalOverlay}>
      <div onClick={onClose} style={ui.modalBackdrop} />
      <div style={ui.modalBox}>
        <h2 style={ui.modalTitle}>{plato ? 'Editar plato' : 'Nuevo plato'}</h2>

        <label style={ui.label}>
          Nombre
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </label>

        <label style={ui.label}>
          Categoría
          {plato ? (
            <>
              <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={plato.cat_id ?? ''} disabled>
                <option value={plato.cat_id ?? ''}>{plato.cat_nombre ?? 'Sin categoría'}</option>
              </select>
              <span style={{ display: 'block', marginTop: '0.3rem', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                La categoría no se puede cambiar desde aquí.
              </span>
            </>
          ) : (
            <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={form.catId} onChange={(e) => setForm({ ...form, catId: e.target.value })}>
              <option value="">Sin categoría</option>
              {categorias.map((c) => (
                <option key={c.cat_id} value={c.cat_id}>{c.cat_nombre}</option>
              ))}
            </select>
          )}
        </label>

        <label style={ui.label}>
          Descripción
          <textarea
            style={{ ...ui.input, width: '100%', marginTop: '0.3rem', resize: 'vertical', minHeight: 70, fontFamily: 'inherit' }}
            value={form.descripcion}
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
          />
        </label>

        <label style={ui.label}>
          Precio
          <input
            type="number"
            step="0.01"
            min="0"
            style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
            value={form.precio}
            onChange={(e) => setForm({ ...form, precio: e.target.value })}
          />
        </label>

        <label style={ui.label}>
          Imagen (URL)
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.imagen} onChange={(e) => setForm({ ...form, imagen: e.target.value })} />
        </label>

        <label style={ui.label}>
          Tag (ej. Nuevo, Popular)
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} />
        </label>

        {!plato && (
          <label style={ui.label}>
            Stock inicial
            <input
              type="number"
              min="0"
              style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }}
              value={form.stockInicial}
              onChange={(e) => setForm({ ...form, stockInicial: e.target.value })}
            />
          </label>
        )}

        <label style={{ ...ui.label, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input type="checkbox" checked={form.destacado} onChange={(e) => setForm({ ...form, destacado: e.target.checked })} />
          Destacado
        </label>

        <label style={{ ...ui.label, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input type="checkbox" checked={form.permiteExcluir} onChange={(e) => setForm({ ...form, permiteExcluir: e.target.checked })} />
          Permite excluir ingredientes
        </label>

        {error && <p role="alert" style={ui.error}>{error}</p>}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button style={{ ...ui.btnGhost, flex: 1 }} onClick={onClose}>Cancelar</button>
          <button style={{ ...ui.btn, flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  );
}

function CategoriaModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState('#6b4423');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    if (!nombre.trim()) {
      setError('El nombre es obligatorio.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await api.post('/categorias', { nombre: nombre.trim(), color });
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo crear la categoría.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div style={ui.modalOverlay}>
      <div onClick={onClose} style={ui.modalBackdrop} />
      <div style={ui.modalBox}>
        <h2 style={ui.modalTitle}>Nueva categoría</h2>

        <label style={ui.label}>
          Nombre
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>

        <label style={ui.label}>
          Color
          <input type="color" style={{ display: 'block', marginTop: '0.3rem', width: 60, height: 36, border: '1.5px solid var(--border)', borderRadius: 'var(--radius-sm)' }} value={color} onChange={(e) => setColor(e.target.value)} />
        </label>

        {error && <p role="alert" style={ui.error}>{error}</p>}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button style={{ ...ui.btnGhost, flex: 1 }} onClick={onClose}>Cancelar</button>
          <button style={{ ...ui.btn, flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  );
}
