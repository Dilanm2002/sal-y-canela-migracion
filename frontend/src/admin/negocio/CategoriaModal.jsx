import { useState } from 'react';
import { Tag } from 'lucide-react';
import { Catalogo } from '../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { LIMITES, texto } from '../../utils/validation';
import { PALETA_CATEGORIAS, sinAcentos } from './comun';

/**
 * «Nueva categoría» (04 §7.4): nombre 2..60 y color #RRGGBB (franja del catálogo y borde de la barra de
 * categorías del sitio). `onCreated(categoria | null)` recibe la fila creada si la API la devuelve.
 */
export default function CategoriaModal({ categorias = [], onClose, onCreated }) {
  const toast = useToast();
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState(PALETA_CATEGORIAS[0]);
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation(); // puede abrirse encima del formulario de plato
    const n = nombre.trim();
    const errs = {};
    errs.nombre = texto(n, { min: 2, max: LIMITES.categoria, que: 'El nombre' });
    if (!errs.nombre && categorias.some((c) => sinAcentos(c.cat_nombre) === sinAcentos(n))) errs.nombre = 'Ya existe una categoría con ese nombre.';
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) errs.color = 'Elige un color válido.';
    const limpio = Object.fromEntries(Object.entries(errs).filter(([, v]) => v));
    setErr(limpio);
    if (Object.keys(limpio).length) return;
    setSaving(true);
    try {
      const creada = await Catalogo.crearCategoria({ nombre: n, color });
      toast(`Categoría «${n}» creada.`, 'success');
      onCreated?.(creada && creada.cat_id ? creada : null, n);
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
      title="Nueva categoría"
      description="Aparecerá en la barra de categorías del menú y en el catálogo."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="cat-form" disabled={saving}>{saving && <Spinner />} Crear categoría</button>
        </>
      }
    >
      <form id="cat-form" onSubmit={submit} className="stack" noValidate>
        <RequiredLegend />
        {err.api && <Alert tone="danger">{err.api}</Alert>}
        <Field label="Nombre" required error={err.nombre} hint="Ej. Bebidas Frías, Postres">
          {(p) => <input {...p} className="input" maxLength={LIMITES.categoria} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Color de la categoría" error={err.color} id="cat-color">
          {(p) => (
            <div className="sc-swatches">
              <input {...p} type="color" className="sc-color-input" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} />
              {PALETA_CATEGORIAS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="sc-swatch"
                  style={{ background: c }}
                  aria-pressed={color.toUpperCase() === c.toUpperCase()}
                  aria-label={`Usar el color ${c}`}
                  data-tip={c}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          )}
        </Field>
        <div>
          <span className="small muted">Vista previa</span>
          <div style={{ marginTop: 6 }}>
            <span className="sc-cat-preview" style={{ '--cat-c': color }}><Tag size={14} aria-hidden="true" /> {nombre.trim() || 'Nueva categoría'}</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
