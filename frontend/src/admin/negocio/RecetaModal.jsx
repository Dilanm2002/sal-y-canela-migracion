import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Recetas } from '../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { LIMITES, texto } from '../../utils/validation';

const nuevaKey = () => Math.random().toString(36).slice(2);
const ingVacio = () => ({ key: nuevaKey(), nombre: '', cantidad: '', unidad: '' });
const seccionVacia = (nombre = '') => ({ key: nuevaKey(), nombre, ingredientes: [ingVacio()] });

/** Copia una receta existente al formulario (para «Duplicar como nueva»: la API no edita recetas). */
const desdeReceta = (r) =>
  [...(r?.secciones ?? [])]
    .sort((a, b) => a.seccion_orden - b.seccion_orden)
    .map((s) => ({
      key: nuevaKey(),
      nombre: s.seccion_nombre ?? '',
      ingredientes: [...(s.ingredientes ?? [])]
        .sort((a, b) => a.ingrec_orden - b.ingrec_orden)
        .map((i) => ({ key: nuevaKey(), nombre: i.ingrec_nombre ?? '', cantidad: i.ingrec_cantidad != null ? String(i.ingrec_cantidad) : '', unidad: i.ingrec_unidad ?? '' })),
    }));

const MAX_SECCION = 80;
const MAX_CANT = 20;
const MAX_UNIDAD = 30;

/**
 * Nueva receta (04 §7.8): título + secciones con ingredientes (nombre, cantidad, unidad).
 * Se descartan secciones e ingredientes sin nombre; el orden es el de la pantalla.
 */
export default function RecetaModal({ base, onClose, onCreated }) {
  const toast = useToast();
  const [titulo, setTitulo] = useState(base ? `${base.rec_titulo} (copia)`.slice(0, LIMITES.receta) : '');
  const [secciones, setSecciones] = useState(() => (base ? desdeReceta(base) : [seccionVacia('Ingredientes')]));
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);

  const setSec = (i, cambios) => setSecciones((ss) => ss.map((s, j) => (j === i ? { ...s, ...cambios } : s)));
  const setIng = (i, k, campo, v) =>
    setSecciones((ss) => ss.map((s, j) => (j === i ? { ...s, ingredientes: s.ingredientes.map((g, m) => (m === k ? { ...g, [campo]: v } : g)) } : s)));

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    const t = texto(titulo, { min: 2, max: LIMITES.receta, que: 'El título' });
    if (t) errs.titulo = t;
    secciones.forEach((s, i) => {
      const conIng = s.ingredientes.some((g) => g.nombre.trim());
      if (conIng && !s.nombre.trim()) errs[`sec-${i}`] = 'Ponle nombre a la sección (ej. Masa, Relleno)';
      s.ingredientes.forEach((g, k) => {
        if (!g.nombre.trim() && (g.cantidad.trim() || g.unidad.trim())) errs[`ing-${i}-${k}`] = 'Falta el nombre del ingrediente';
        else if (g.nombre.trim().length > LIMITES.ingrediente) errs[`ing-${i}-${k}`] = `Máximo ${LIMITES.ingrediente} caracteres`;
      });
    });
    setErr(errs);
    if (Object.keys(errs).length) return;
    const body = {
      titulo: titulo.trim(),
      secciones: secciones
        .filter((s) => s.nombre.trim())
        .map((s, idx) => ({
          nombre: s.nombre.trim(),
          orden: idx + 1,
          ingredientes: s.ingredientes
            .filter((g) => g.nombre.trim())
            .map((g, k) => ({ nombre: g.nombre.trim(), cantidad: g.cantidad.trim() || undefined, unidad: g.unidad.trim() || undefined, orden: k + 1 })),
        })),
    };
    setSaving(true);
    try {
      const creada = await Recetas.create(body);
      toast(`Receta «${body.titulo}» guardada.`, 'success');
      onCreated?.(creada);
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="modal-lg"
      closeOnBackdrop={false}
      title={base ? 'Duplicar receta' : 'Nueva receta'}
      description="Organiza los ingredientes por secciones (ej. Masa, Relleno, Salsa)."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="receta-form" disabled={saving}>{saving && <Spinner />} Guardar receta</button>
        </>
      }
    >
      <form id="receta-form" onSubmit={submit} className="stack" noValidate>
        <RequiredLegend />
        {err.api && <Alert tone="danger" title="No se pudo guardar">{err.api}</Alert>}
        <Field label="Título" required error={err.titulo}>
          {(p) => <input {...p} className="input" maxLength={LIMITES.receta} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Empanadas de verde" autoComplete="off" />}
        </Field>

        {secciones.map((s, i) => (
          <fieldset key={s.key} className="sc-rec-sec-form" style={{ margin: 0, marginTop: 12, minWidth: 0 }}>
            <legend className="sr-only">Sección {i + 1}</legend>
            <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 8 }}>
              <Field label={`Sección ${i + 1}`} error={err[`sec-${i}`]} className="" id={`sec-${s.key}`}>
                {(p) => <input {...p} className="input" maxLength={MAX_SECCION} value={s.nombre} onChange={(e) => setSec(i, { nombre: e.target.value })} placeholder="Ej. Masa" />}
              </Field>
              {secciones.length > 1 && (
                <button type="button" className="icon-btn sm" style={{ marginTop: 28 }} onClick={() => setSecciones((ss) => ss.filter((_, j) => j !== i))} aria-label={`Quitar la sección ${s.nombre || i + 1}`} data-tip="Quitar sección">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="small muted" style={{ margin: '10px 0 6px' }} id={`ing-h-${s.key}`}>Ingredientes: nombre, cantidad y unidad</p>
            {s.ingredientes.map((g, k) => (
              <div key={g.key}>
                <div className="sc-rec-ing" role="group" aria-labelledby={`ing-h-${s.key}`}>
                  <input className="input" aria-label={`Ingrediente ${k + 1} de la sección ${i + 1}`} aria-invalid={err[`ing-${i}-${k}`] ? true : undefined} maxLength={LIMITES.ingrediente} value={g.nombre} onChange={(e) => setIng(i, k, 'nombre', e.target.value)} placeholder="Ingrediente" />
                  <input className="input" aria-label={`Cantidad del ingrediente ${k + 1}`} maxLength={MAX_CANT} value={g.cantidad} onChange={(e) => setIng(i, k, 'cantidad', e.target.value)} placeholder="Cantidad" inputMode="decimal" />
                  <input className="input" aria-label={`Unidad del ingrediente ${k + 1}`} maxLength={MAX_UNIDAD} value={g.unidad} onChange={(e) => setIng(i, k, 'unidad', e.target.value)} placeholder="Unidad" list="receta-unidades" />
                  {s.ingredientes.length > 1 ? (
                    <button type="button" className="icon-btn sm" onClick={() => setSec(i, { ingredientes: s.ingredientes.filter((_, m) => m !== k) })} aria-label={`Quitar el ingrediente ${g.nombre || k + 1}`} data-tip="Quitar">
                      <X size={16} aria-hidden="true" />
                    </button>
                  ) : <span aria-hidden="true" />}
                </div>
                {err[`ing-${i}-${k}`] && <span className="error-text" role="alert">{err[`ing-${i}-${k}`]}</span>}
              </div>
            ))}
            <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setSec(i, { ingredientes: [...s.ingredientes, ingVacio()] })}>
              <Plus size={15} aria-hidden="true" /> Agregar ingrediente
            </button>
          </fieldset>
        ))}
        <datalist id="receta-unidades">
          {['g', 'kg', 'ml', 'l', 'taza', 'tazas', 'cda', 'cdta', 'unidad', 'unidades', 'pizca', 'al gusto', 'lb', 'oz'].map((u) => <option key={u} value={u} />)}
        </datalist>
        <button type="button" className="btn btn-sm" onClick={() => setSecciones((ss) => [...ss, seccionVacia()])}>
          <Plus size={15} aria-hidden="true" /> Agregar sección
        </button>
      </form>
    </Modal>
  );
}
