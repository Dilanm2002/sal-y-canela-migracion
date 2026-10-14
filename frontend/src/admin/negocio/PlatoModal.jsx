import { useEffect, useId, useMemo, useState } from 'react';
import { ImageOff, ListChecks, Plus, Settings2, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { Catalogo, Platos } from '../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner, Switch } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { num } from '../../utils/format';
import { LIMITES, PRECIO_MAX, limpiar, mascaraNumero, numero, soloDigitos, texto } from '../../utils/validation';
import CategoriaModal from './CategoriaModal';
import { CATS_ORDER, ordenarCategorias, sinAcentos } from './comun';

const TAGS_SUGERIDOS = ['Nuevo', 'Popular', 'Recomendado', 'De la casa', 'Picante', 'Vegetariano'];
const STOCK_INICIAL = '20'; // default del estático (05 §3.2 paso 4)

const grupoVacio = () => ({ key: Math.random().toString(36).slice(2), nombre: '', opciones: '' });

function formDesde(plato) {
  if (!plato) {
    return {
      catId: '', nombre: '', descripcion: '', precio: '', imagen: '', tag: '',
      destacado: false, permiteExcluir: true, activo: true, stockInicial: STOCK_INICIAL,
      ingredientes: [], grupos: [],
    };
  }
  return {
    catId: plato.cat_id ?? '',
    nombre: plato.plat_nombre ?? '',
    descripcion: plato.plat_descripcion ?? '',
    precio: plato.plat_precio != null ? String(num(plato.plat_precio).toFixed(2)) : '',
    imagen: plato.plat_imagen ?? '',
    tag: plato.plat_tag ?? '',
    destacado: !!plato.plat_destacado,
    permiteExcluir: plato.plat_permite_excluir !== false,
    activo: plato.plat_activo !== false,
    stockInicial: STOCK_INICIAL,
    ingredientes: (plato.ingredientes ?? []).map((i) => i.ing_nombre).filter(Boolean),
    grupos: (plato.grupos_opciones ?? []).map((g) => ({
      key: g.grupo_id ?? Math.random().toString(36).slice(2),
      nombre: g.grupo_nombre ?? '',
      opciones: (g.opciones ?? []).map((o) => o.opcion_nombre).join(', '),
    })),
  };
}

const esUrlImagen = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

/** Opciones de un grupo escritas «separadas por coma» (únicas, sin vacíos). */
const opcionesDe = (txt) => {
  const vistas = new Set();
  return String(txt ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o && !vistas.has(sinAcentos(o)) && vistas.add(sinAcentos(o)));
};

/** Entrada de ingredientes como etiquetas (Enter o coma agrega; Retroceso quita la última). */
function IngredientesInput({ id, value, onChange, sugerencias, describedBy }) {
  const [draft, setDraft] = useState('');
  const listId = useId();
  const agregar = (raw) => {
    const n = raw.replace(/,/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, LIMITES.ingrediente);
    setDraft('');
    if (!n || value.some((v) => sinAcentos(v) === sinAcentos(n))) return;
    onChange([...value, n]);
  };
  return (
    <>
      <div className="tag-input">
        {value.map((ing) => (
          <span key={ing} className="chip">
            {ing}
            <button type="button" className="chip-remove" onClick={() => onChange(value.filter((v) => v !== ing))} aria-label={`Quitar ${ing}`}>
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          list={listId}
          value={draft}
          maxLength={LIMITES.ingrediente}
          placeholder={value.length ? 'Agregar otro…' : 'Ej. Queso, Cebolla, Aguacate'}
          aria-describedby={describedBy}
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(',')) agregar(v.slice(0, -1));
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); agregar(draft); }
            if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft.trim() && agregar(draft)}
        />
      </div>
      <datalist id={listId}>
        {sugerencias.filter((s) => !value.some((v) => sinAcentos(v) === sinAcentos(s))).map((s) => <option key={s} value={s} />)}
      </datalist>
    </>
  );
}

/**
 * Crear / editar plato (04 §7.4 + 05 §3.2 + DTO 03 §17.5): categoría, precio, imagen URL, tag, destacado,
 * permite excluir, visible en el menú, ingredientes por nombre y grupos de opciones (≥ 2 opciones).
 */
export default function PlatoModal({ plato, platos = [], categorias = [], onClose, onSaved, onCategoriaCreada }) {
  const toast = useToast();
  const editando = !!plato;
  const [f, setF] = useState(() => formDesde(plato));
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [imgRota, setImgRota] = useState(false);
  const [sugIng, setSugIng] = useState([]);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  // Sugerencias de ingredientes existentes (no bloquea el formulario si falla)
  useEffect(() => {
    let vivo = true;
    Catalogo.ingredientes()
      .then((r) => vivo && setSugIng([...new Set((r ?? []).map((i) => i.ing_nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))))
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  // Si la API aún no trae los ingredientes dentro del plato, se piden aparte (03 §17.2, compatibilidad)
  useEffect(() => {
    if (!plato || Array.isArray(plato.ingredientes)) return undefined;
    let vivo = true;
    Platos.ingredientes(plato.plat_id)
      .then((r) => vivo && setF((s) => (s.ingredientes.length ? s : { ...s, ingredientes: (r ?? []).map((i) => i.ing_nombre) })))
      .catch(() => {});
    return () => { vivo = false; };
  }, [plato]);

  useEffect(() => { setImgRota(false); }, [f.imagen]);

  const catsOrdenadas = useMemo(() => {
    const porNombre = new Map(categorias.map((c) => [c.cat_nombre, c]));
    return ordenarCategorias([...porNombre.keys()]).map((n) => porNombre.get(n));
  }, [categorias]);
  const faltantes = CATS_ORDER.filter((n) => !categorias.some((c) => c.cat_nombre === n));
  const catActual = categorias.find((c) => c.cat_id === f.catId);

  const validar = () => {
    const nombre = f.nombre.trim();
    const e = {
      nombre: texto(nombre, { min: 2, max: LIMITES.nombrePlato, que: 'El nombre' }),
      catId: f.catId ? null : 'Elige la categoría del plato',
      precio: numero(f.precio, { min: 0.01, max: PRECIO_MAX, que: 'El precio' }),
      descripcion: f.descripcion.trim() ? texto(f.descripcion, { min: 3, max: LIMITES.descripcion, que: 'La descripción', maxDigitos: 12 }) : null,
      imagen: f.imagen.trim() && !esUrlImagen(f.imagen.trim()) ? 'Pega un enlace que empiece con https://' : null,
      tag: f.tag.trim().length > LIMITES.tag ? `Máximo ${LIMITES.tag} caracteres` : null,
      stockInicial: editando ? null : numero(f.stockInicial, { min: 0, max: 9999, decimales: 0, que: 'El stock inicial' }),
    };
    // Duplicado: solo bloquea si el nombre cambió (_prodFormNombreOriginal del estático)
    if (!e.nombre && sinAcentos(nombre) !== sinAcentos(plato?.plat_nombre ?? '') &&
      platos.some((p) => p.plat_id !== plato?.plat_id && sinAcentos(p.plat_nombre) === sinAcentos(nombre))) {
      e.nombre = 'Ya existe un plato con ese nombre.';
    }
    f.grupos.forEach((g, i) => {
      const ops = opcionesDe(g.opciones);
      if (!g.nombre.trim() && !ops.length) return; // fila vacía: se ignora
      if (!g.nombre.trim()) e[`grupo-${i}-nombre`] = 'Ponle nombre al grupo (ej. Proteína)';
      else if (g.nombre.trim().length > LIMITES.opcion) e[`grupo-${i}-nombre`] = `Máximo ${LIMITES.opcion} caracteres`;
      if (ops.length < 2) e[`grupo-${i}-opciones`] = 'Escribe al menos 2 opciones separadas por coma';
      else if (ops.some((o) => o.length > LIMITES.opcion)) e[`grupo-${i}-opciones`] = `Cada opción admite hasta ${LIMITES.opcion} caracteres`;
    });
    return limpiar(e);
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validar();
    setErr(e);
    if (Object.keys(e).length) {
      toast('Revisa los campos marcados.', 'warning');
      return;
    }
    const body = {
      catId: f.catId,
      nombre: f.nombre.trim(),
      descripcion: f.descripcion.trim(),
      precio: Number(Number(f.precio).toFixed(2)),
      imagen: f.imagen.trim(),
      tag: f.tag.trim(),
      destacado: f.destacado,
      permiteExcluir: f.permiteExcluir,
      activo: f.activo,
      ingredientes: f.ingredientes,
      gruposOpciones: f.grupos
        .map((g) => ({ nombre: g.nombre.trim(), opciones: opcionesDe(g.opciones) }))
        .filter((g) => g.nombre && g.opciones.length >= 2),
    };
    if (!editando) body.stockInicial = Number(f.stockInicial);
    setSaving(true);
    try {
      if (editando) await Platos.update(plato.plat_id, body);
      else await Platos.create(body);
      toast(editando ? `«${body.nombre}» se actualizó.` : `«${body.nombre}» se agregó al catálogo.`, 'success');
      onSaved?.();
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  const setGrupo = (i, k, v) => set('grupos', f.grupos.map((g, j) => (j === i ? { ...g, [k]: v } : g)));

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="modal-lg"
        closeOnBackdrop={false}
        title={editando ? 'Editar plato' : 'Nuevo plato'}
        description={editando ? plato.plat_nombre : 'Completa los datos; los cambios se ven al instante en el menú.'}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" form="plato-form" disabled={saving}>{saving && <Spinner />} {editando ? 'Guardar cambios' : 'Agregar plato'}</button>
          </>
        }
      >
        <form id="plato-form" onSubmit={submit} noValidate>
          <RequiredLegend />
          {err.api && <div style={{ margin: '10px 0' }}><Alert tone="danger" title="No se pudo guardar">{err.api}</Alert></div>}

          <div className="form-section">
            <h3><UtensilsCrossed size={18} aria-hidden="true" /> Datos del plato</h3>
            <div className="form-grid">
              <Field label="Nombre" required error={err.nombre} className="span-2">
                {(p) => <input {...p} className="input" maxLength={LIMITES.nombrePlato} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} autoComplete="off" placeholder="Ej. Seco de pollo" />}
              </Field>
              <Field label="Categoría" required error={err.catId} hint={catActual ? undefined : faltantes.length ? `¿No está? Créala: ${faltantes.slice(0, 3).join(', ')}…` : undefined}>
                {(p) => (
                  <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                    <select {...p} className="select" value={f.catId} onChange={(e) => set('catId', e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                      <option value="">Elige una categoría…</option>
                      {catsOrdenadas.map((c) => <option key={c.cat_id} value={c.cat_id}>{c.cat_nombre}</option>)}
                    </select>
                    <button type="button" className="icon-btn" onClick={() => setCatOpen(true)} aria-label="Crear categoría nueva" data-tip="Nueva categoría">
                      <Plus size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </Field>
              <Field label="Precio (USD)" required error={err.precio} hint={`Entre $0.01 y $${PRECIO_MAX}`}>
                {(p) => (
                  <input {...p} className="input" inputMode="decimal" value={f.precio} placeholder="0.00"
                    onChange={(e) => set('precio', mascaraNumero(e.target.value, { enteros: 3, decimales: 2 }))} />
                )}
              </Field>
              <Field label="Descripción" error={err.descripcion} className="span-2" hint={`${f.descripcion.length}/${LIMITES.descripcion}`}>
                {(p) => <textarea {...p} className="textarea" rows={3} maxLength={LIMITES.descripcion} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} placeholder="Ingredientes principales, acompañantes, tamaño de la porción…" />}
              </Field>
              <Field label="Imagen (URL)" error={err.imagen} hint="Enlace https a una foto del plato. Sin foto se muestra el ícono de la categoría.">
                {(p) => <input {...p} className="input" type="url" inputMode="url" value={f.imagen} onChange={(e) => set('imagen', e.target.value.trim())} placeholder="https://…" />}
              </Field>
              <div className="field">
                <span className="label" aria-hidden="true">Vista previa</span>
                <div className="sc-img-preview">
                  {f.imagen && esUrlImagen(f.imagen) && !imgRota
                    ? <img src={f.imagen} alt={`Vista previa de ${f.nombre || 'el plato'}`} onError={() => setImgRota(true)} />
                    : <span className="stack" style={{ textAlign: 'center' }}><ImageOff size={26} aria-hidden="true" /><span className="tiny">{imgRota ? 'No se pudo cargar la imagen' : 'Sin imagen'}</span></span>}
                </div>
              </div>
              <Field label="Etiqueta" error={err.tag} hint="Opcional. Se muestra sobre la foto (ej. Nuevo, Popular).">
                {(p) => (
                  <>
                    <input {...p} className="input" list="plato-tags" maxLength={LIMITES.tag} value={f.tag} onChange={(e) => set('tag', e.target.value)} autoComplete="off" />
                    <datalist id="plato-tags">{TAGS_SUGERIDOS.map((t) => <option key={t} value={t} />)}</datalist>
                  </>
                )}
              </Field>
              {!editando ? (
                <Field label="Stock inicial" required error={err.stockInicial} hint="Porciones disponibles al publicar. Luego se ajusta en Stock.">
                  {(p) => <input {...p} className="input" inputMode="numeric" value={f.stockInicial} onChange={(e) => set('stockInicial', soloDigitos(e.target.value).slice(0, 4))} />}
                </Field>
              ) : (
                <div className="field">
                  <span className="label">Stock</span>
                  <p className="hint" style={{ margin: 0 }}>Actual: <strong>{num(plato.stock)}</strong> porciones. Ajústalo desde el módulo Stock.</p>
                </div>
              )}
            </div>
          </div>

          <div className="form-section">
            <h3><Settings2 size={18} aria-hidden="true" /> Visibilidad</h3>
            <div className="stack">
              <Switch checked={f.activo} onChange={(v) => set('activo', v)} label="Visible en el menú (si lo apagas queda «Oculto»)" />
              <Switch checked={f.destacado} onChange={(v) => set('destacado', v)} label="Destacado (aparece en «Destacados» del inicio)" />
              <Switch checked={f.permiteExcluir} onChange={(v) => set('permiteExcluir', v)} label="El cliente puede quitar ingredientes" />
            </div>
          </div>

          <div className="form-section">
            <h3><ListChecks size={18} aria-hidden="true" /> Ingredientes</h3>
            <Field label="Ingredientes" hint="Escribe y pulsa Enter o coma. Si el ingrediente no existe, se crea." id="plato-ingredientes">
              {(p) => <IngredientesInput id={p.id} describedBy={p['aria-describedby']} value={f.ingredientes} onChange={(v) => set('ingredientes', v)} sugerencias={sugIng} />}
            </Field>
            {!f.permiteExcluir && f.ingredientes.length > 0 && (
              <p className="hint" style={{ marginTop: 6 }}>Con «puede quitar ingredientes» apagado, la lista solo se muestra como información.</p>
            )}
          </div>

          <div className="form-section">
            <h3><ListChecks size={18} aria-hidden="true" /> Opciones para elegir</h3>
            <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>
              Grupos en los que el cliente debe escoger una opción (ej. Proteína: Pollo, Carne, Cerdo). Solo se guardan los grupos con 2 o más opciones.
            </p>
            {f.grupos.map((g, i) => (
              <div key={g.key} className="sc-grupo">
                <Field label={`Grupo ${i + 1}`} error={err[`grupo-${i}-nombre`]}>
                  {(p) => <input {...p} className="input" maxLength={LIMITES.opcion} value={g.nombre} onChange={(e) => setGrupo(i, 'nombre', e.target.value)} placeholder="Ej. Proteína" />}
                </Field>
                <Field label="Opciones (separadas por coma)" error={err[`grupo-${i}-opciones`]}>
                  {(p) => <input {...p} className="input" maxLength={600} value={g.opciones} onChange={(e) => setGrupo(i, 'opciones', e.target.value)} placeholder="Ej. Pollo, Carne, Cerdo" />}
                </Field>
                <button type="button" className="icon-btn sm" onClick={() => set('grupos', f.grupos.filter((_, j) => j !== i))} aria-label={`Quitar el grupo ${g.nombre || i + 1}`} data-tip="Quitar grupo">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => set('grupos', [...f.grupos, grupoVacio()])}>
              <Plus size={16} aria-hidden="true" /> Agregar grupo de opciones
            </button>
          </div>
        </form>
      </Modal>

      {catOpen && (
        <CategoriaModal
          categorias={categorias}
          onClose={() => setCatOpen(false)}
          onCreated={async (cat, nombre) => {
            setCatOpen(false);
            const nueva = cat ?? (await onCategoriaCreada?.(nombre));
            if (nueva?.cat_id) set('catId', nueva.cat_id);
            if (cat) onCategoriaCreada?.(nombre);
          }}
        />
      )}
    </>
  );
}
