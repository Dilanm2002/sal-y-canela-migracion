import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui } from './ui';

interface Ingrediente {
  ingrec_id: string;
  ingrec_nombre: string;
  ingrec_unidad: string | null;
  ingrec_cantidad: string | null;
  ingrec_orden: number;
}

interface Seccion {
  seccion_id: string;
  seccion_nombre: string;
  seccion_orden: number;
  ingredientes: Ingrediente[];
}

interface Receta {
  rec_id: string;
  rec_titulo: string;
  secciones: Seccion[];
}

interface IngredienteForm {
  nombre: string;
  cantidad: string;
  unidad: string;
}

interface SeccionForm {
  nombre: string;
  ingredientes: IngredienteForm[];
}

function seccionVacia(): SeccionForm {
  return { nombre: '', ingredientes: [{ nombre: '', cantidad: '', unidad: '' }] };
}

export function Recetas() {
  const [recetas, setRecetas] = useState<Receta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandidas, setExpandidas] = useState<Record<string, boolean>>({});
  const [modalAbierto, setModalAbierto] = useState(false);

  async function cargar() {
    setCargando(true);
    try {
      setRecetas(await api.get<Receta[]>('/recipes'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar las recetas.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  function toggleExpandida(id: string) {
    setExpandidas((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function eliminar(id: string) {
    if (!window.confirm('¿Eliminar esta receta? Se eliminarán también sus secciones e ingredientes.')) return;
    try {
      await api.delete(`/recipes/${id}`);
      cargar();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo eliminar la receta.');
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>📖 Recetas</h1>

      <div style={ui.toolbar}>
        <button style={ui.btn} onClick={() => setModalAbierto(true)}>+ Nueva receta</button>
        <button style={ui.btnGhost} onClick={cargar}>↻ Actualizar</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : recetas.length === 0 ? (
        <p style={ui.empty}>No hay recetas registradas.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {recetas.map((r) => {
            const abierta = !!expandidas[r.rec_id];
            return (
              <div key={r.rec_id} style={ui.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    onClick={() => toggleExpandida(r.rec_id)}
                    style={{ background: 'none', border: 'none', textAlign: 'left', flex: 1, cursor: 'pointer', padding: 0 }}
                  >
                    <strong style={{ color: 'var(--brown-dark)', fontSize: '1.05rem' }}>{abierta ? '▾' : '▸'} {r.rec_titulo}</strong>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginLeft: '0.6rem' }}>
                      {r.secciones.length} {r.secciones.length === 1 ? 'sección' : 'secciones'}
                    </span>
                  </button>
                  <button style={ui.btnDanger} onClick={() => eliminar(r.rec_id)}>Eliminar</button>
                </div>

                {abierta && (
                  <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    {r.secciones
                      .slice()
                      .sort((a, b) => a.seccion_orden - b.seccion_orden)
                      .map((s) => (
                        <div key={s.seccion_id}>
                          <div style={{ fontWeight: 700, color: 'var(--brown-dark)', marginBottom: '0.35rem', fontSize: '0.92rem' }}>{s.seccion_nombre}</div>
                          <ul style={{ margin: 0, paddingLeft: '1.3rem' }}>
                            {s.ingredientes
                              .slice()
                              .sort((a, b) => a.ingrec_orden - b.ingrec_orden)
                              .map((ing) => (
                                <li key={ing.ingrec_id} style={{ fontSize: '0.88rem', marginBottom: '0.15rem' }}>
                                  {ing.ingrec_nombre}
                                  {(ing.ingrec_cantidad || ing.ingrec_unidad) && (
                                    <span style={{ color: 'var(--text-muted)' }}>
                                      {' '}— {ing.ingrec_cantidad ?? ''} {ing.ingrec_unidad ?? ''}
                                    </span>
                                  )}
                                </li>
                              ))}
                          </ul>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalAbierto && (
        <NuevaRecetaModal
          onClose={() => setModalAbierto(false)}
          onCreada={() => {
            setModalAbierto(false);
            cargar();
          }}
        />
      )}
    </div>
  );
}

function NuevaRecetaModal({ onClose, onCreada }: { onClose: () => void; onCreada: () => void }) {
  const [titulo, setTitulo] = useState('');
  const [secciones, setSecciones] = useState<SeccionForm[]>([seccionVacia()]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function agregarSeccion() {
    setSecciones((prev) => [...prev, seccionVacia()]);
  }

  function eliminarSeccion(idx: number) {
    setSecciones((prev) => prev.filter((_, i) => i !== idx));
  }

  function actualizarSeccion(idx: number, nombre: string) {
    setSecciones((prev) => prev.map((s, i) => (i === idx ? { ...s, nombre } : s)));
  }

  function agregarIngrediente(idxSeccion: number) {
    setSecciones((prev) =>
      prev.map((s, i) => (i === idxSeccion ? { ...s, ingredientes: [...s.ingredientes, { nombre: '', cantidad: '', unidad: '' }] } : s))
    );
  }

  function eliminarIngrediente(idxSeccion: number, idxIng: number) {
    setSecciones((prev) =>
      prev.map((s, i) => (i === idxSeccion ? { ...s, ingredientes: s.ingredientes.filter((_, j) => j !== idxIng) } : s))
    );
  }

  function actualizarIngrediente(idxSeccion: number, idxIng: number, campo: keyof IngredienteForm, valor: string) {
    setSecciones((prev) =>
      prev.map((s, i) =>
        i === idxSeccion
          ? { ...s, ingredientes: s.ingredientes.map((ing, j) => (j === idxIng ? { ...ing, [campo]: valor } : ing)) }
          : s
      )
    );
  }

  async function guardar() {
    if (!titulo.trim()) {
      setError('El título es obligatorio.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await api.post('/recipes', {
        titulo: titulo.trim(),
        secciones: secciones
          .filter((s) => s.nombre.trim())
          .map((s, idx) => ({
            nombre: s.nombre.trim(),
            orden: idx + 1,
            ingredientes: s.ingredientes
              .filter((ing) => ing.nombre.trim())
              .map((ing, idxIng) => ({
                nombre: ing.nombre.trim(),
                cantidad: ing.cantidad.trim() || undefined,
                unidad: ing.unidad.trim() || undefined,
                orden: idxIng + 1,
              })),
          })),
      });
      onCreada();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo crear la receta.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div style={ui.modalOverlay}>
      <div onClick={onClose} style={ui.modalBackdrop} />
      <div style={{ ...ui.modalBox, width: 'min(640px, 94vw)' }}>
        <h2 style={ui.modalTitle}>Nueva receta</h2>

        <label style={ui.label}>
          Título
          <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>

        {secciones.map((s, idxSeccion) => (
          <div key={idxSeccion} style={{ border: '1.5px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '0.9rem', marginBottom: '0.9rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.6rem' }}>
              <input
                style={{ ...ui.input, flex: 1 }}
                placeholder="Nombre de la sección"
                value={s.nombre}
                onChange={(e) => actualizarSeccion(idxSeccion, e.target.value)}
              />
              {secciones.length > 1 && (
                <button style={ui.btnDanger} onClick={() => eliminarSeccion(idxSeccion)}>Quitar</button>
              )}
            </div>

            {s.ingredientes.map((ing, idxIng) => (
              <div key={idxIng} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <input
                  style={{ ...ui.input, flex: 2 }}
                  placeholder="Ingrediente"
                  value={ing.nombre}
                  onChange={(e) => actualizarIngrediente(idxSeccion, idxIng, 'nombre', e.target.value)}
                />
                <input
                  style={{ ...ui.input, flex: 1 }}
                  placeholder="Cantidad"
                  value={ing.cantidad}
                  onChange={(e) => actualizarIngrediente(idxSeccion, idxIng, 'cantidad', e.target.value)}
                />
                <input
                  style={{ ...ui.input, flex: 1 }}
                  placeholder="Unidad"
                  value={ing.unidad}
                  onChange={(e) => actualizarIngrediente(idxSeccion, idxIng, 'unidad', e.target.value)}
                />
                {s.ingredientes.length > 1 && (
                  <button style={ui.btnDanger} onClick={() => eliminarIngrediente(idxSeccion, idxIng)}>×</button>
                )}
              </div>
            ))}

            <button style={ui.btnSm} onClick={() => agregarIngrediente(idxSeccion)}>+ Agregar ingrediente</button>
          </div>
        ))}

        <button style={ui.btnGhost} onClick={agregarSeccion}>+ Agregar sección</button>

        {error && <p style={{ ...ui.error, marginTop: '0.75rem' }}>{error}</p>}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button style={{ ...ui.btnGhost, flex: 1 }} onClick={onClose}>Cancelar</button>
          <button style={{ ...ui.btn, flex: 1 }} disabled={enviando} onClick={guardar}>
            {enviando ? 'Guardando…' : 'Guardar receta'}
          </button>
        </div>
      </div>
    </div>
  );
}
