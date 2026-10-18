import { useMemo, useState } from 'react';
import { BookOpen, ChefHat, Copy, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { Recetas } from '../api/client';
import { EmptyState, ErrorState, useAsync, useConfirm, useDebounce } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SCOPES } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import RecetaModal from './negocio/RecetaModal';
import { sinAcentos } from './negocio/comun';
import './negocio/negocio.css';
import { ResumenModulo } from './kit';

const porOrden = (k) => (a, b) => (a[k] ?? 0) - (b[k] ?? 0);
const contarIngredientes = (r) => (r.secciones ?? []).reduce((n, s) => n + (s.ingredientes?.length ?? 0), 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Detalle de una receta: secciones ordenadas y sus ingredientes (nombre — cantidad unidad). */
function DetalleReceta({ r, puedeGestionar, onEliminar, onDuplicar }) {
  const secciones = [...(r.secciones ?? [])].sort(porOrden('seccion_orden'));
  return (
    <article className="card sc-rec-detalle" aria-labelledby="rec-titulo">
      <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 16 }}>
        <div>
          <h2 id="rec-titulo" className="sc-rec-titulo">{r.rec_titulo}</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {plural(secciones.length, 'sección', 'secciones')} · {plural(contarIngredientes(r), 'ingrediente', 'ingredientes')}
          </p>
        </div>
        <div className="row sc-no-print">
          <button type="button" className="icon-btn" onClick={() => window.print()} aria-label="Imprimir receta" data-tip="Imprimir"><Printer size={18} aria-hidden="true" /></button>
          {puedeGestionar && (
            <>
              <button type="button" className="icon-btn" onClick={onDuplicar} aria-label="Duplicar como nueva receta" data-tip="Duplicar"><Copy size={18} aria-hidden="true" /></button>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={onEliminar}><Trash2 size={15} aria-hidden="true" /> Eliminar</button>
            </>
          )}
        </div>
      </div>
      {secciones.length === 0 ? (
        <p className="muted">Esta receta no tiene secciones registradas.</p>
      ) : (
        secciones.map((s) => {
          const ings = [...(s.ingredientes ?? [])].sort(porOrden('ingrec_orden'));
          return (
            <section key={s.seccion_id} className="sc-rec-seccion" aria-label={s.seccion_nombre}>
              <h3>{s.seccion_nombre}</h3>
              {ings.length === 0 ? (
                <p className="muted small">Sin ingredientes.</p>
              ) : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={`Tabla desplazable: ingredientes de ${s.seccion_nombre}`}>
                  <table className="table">
                    <caption className="sr-only">Ingredientes de {s.seccion_nombre}</caption>
                    <thead>
                      <tr><th scope="col">Ingrediente</th><th scope="col" className="num">Medida</th></tr>
                    </thead>
                    <tbody>
                      {ings.map((i) => (
                        <tr key={i.ingrec_id}>
                          <td>{i.ingrec_nombre}</td>
                          {/* Como el estático: la medida («500 g», «2,50») está en la unidad; si hay cantidad aparte, va delante */}
                          <td className="num nowrap">{[i.ingrec_cantidad, i.ingrec_unidad].filter((x) => x != null && String(x).trim() !== '').join(' ') || <span className="muted">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })
      )}
    </article>
  );
}

export default function RecetasAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const { hasScope } = useAuth();
  const puedeGestionar = hasScope(SCOPES.ADMIN); // crear y eliminar: admin:full (03 §17.2)
  const { data, loading, error, reload, setData } = useAsync(() => Recetas.list(), [], { clave: 'recetas' });
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null); // null | 'nueva' | receta base
  const dq = useDebounce(q, 200);

  const recetas = useMemo(() => [...(data ?? [])].sort((a, b) => a.rec_titulo.localeCompare(b.rec_titulo, 'es')), [data]);
  const filtradas = useMemo(() => {
    const t = sinAcentos(dq);
    if (!t) return recetas;
    return recetas.filter((r) =>
      sinAcentos(r.rec_titulo).includes(t) ||
      (r.secciones ?? []).some((s) => (s.ingredientes ?? []).some((i) => sinAcentos(i.ingrec_nombre).includes(t))));
  }, [recetas, dq]);
  const actual = filtradas.find((r) => r.rec_id === sel) ?? filtradas[0] ?? null;

  const eliminar = async (r) => {
    const ok = await confirm({
      title: '¿Eliminar esta receta?',
      message: <>Se eliminará <strong>{r.rec_titulo}</strong> con todas sus secciones e ingredientes. No se puede deshacer.</>,
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await Recetas.remove(r.rec_id);
      setData((list) => (list ?? []).filter((x) => x.rec_id !== r.rec_id));
      setSel(null);
      toast(`Receta «${r.rec_titulo}» eliminada.`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto={data ? `${plural(recetas.length, 'receta', 'recetas')} del restaurante` : 'Cargando…'} />
        </div>
        {puedeGestionar && (
          <button type="button" className="btn btn-primary" onClick={() => setModal('nueva')}><Plus size={18} aria-hidden="true" /> Nueva receta</button>
        )}
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" maxLength={LIMITES.busqueda} placeholder="Buscar por título o ingrediente" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar recetas" data-shortcut-search />
        </div>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="adm-split" aria-busy="true">
          <div className="skeleton" style={{ height: 320, borderRadius: 16 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 16 }} />
        </div>
      ) : recetas.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Aún no hay recetas registradas"
          action={puedeGestionar && <button type="button" className="btn btn-primary" onClick={() => setModal('nueva')}><Plus size={18} aria-hidden="true" /> Crear la primera</button>}
        >
          Guarda aquí las preparaciones de la cocina para que todo el equipo las tenga a mano.
        </EmptyState>
      ) : filtradas.length === 0 ? (
        <EmptyState icon={Search} title="Ninguna receta coincide con la búsqueda" action={<button type="button" className="btn" onClick={() => setQ('')}>Limpiar búsqueda</button>} />
      ) : (
        <div className="adm-split">
          <nav className="card sc-no-print" aria-label="Lista de recetas">
            <div className="sc-rec-list">
              {filtradas.map((r) => (
                <button key={r.rec_id} type="button" className="sc-rec-item" aria-pressed={actual?.rec_id === r.rec_id} onClick={() => setSel(r.rec_id)}>
                  <span className="sc-rec-icon" aria-hidden="true"><ChefHat size={19} /></span>
                  <span style={{ minWidth: 0 }}>
                    <strong>{r.rec_titulo}</strong>
                    <span className="muted tiny">{plural((r.secciones ?? []).length, 'sección', 'secciones')} · {plural(contarIngredientes(r), 'ingrediente', 'ingredientes')}</span>
                  </span>
                </button>
              ))}
            </div>
          </nav>
          {actual && (
            <DetalleReceta r={actual} puedeGestionar={puedeGestionar} onEliminar={() => eliminar(actual)} onDuplicar={() => setModal(actual)} />
          )}
        </div>
      )}

      {modal && (
        <RecetaModal
          base={modal === 'nueva' ? null : modal}
          onClose={() => setModal(null)}
          onCreated={(creada) => {
            setModal(null);
            if (creada?.rec_id) setSel(creada.rec_id);
            reload();
          }}
        />
      )}
    </>
  );
}
