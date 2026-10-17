import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Catalogo, Platos } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { num } from '../../utils/format';
import { LIMITES, PRECIO_MAX, limpiar, mascaraNumero, numero, soloDigitos, texto } from '../../utils/validation';
import CategoriaModal from './CategoriaModal';
import { CATS_ORDER, ordenarCategorias, sinAcentos } from './comun';

/** Etiquetas del formulario de producto del sitio estático (select #pf-tag). */
const ETIQUETAS = ['🔥 Popular', '⭐ Especial', '❤️ Favorito', '🌿 Tradicional', '🏠 Casero', '🌱 Saludable', '🍳 Clásico', '✨ Nuevo', '🌶️ Picante', '🥗 Ligero', '🌾 Artesanal', '🥦 Sin carne', '☕ Caliente', '🧊 Frío', '💛 Completo'];
const STOCK_INICIAL = '20'; // default del estático (05 §3.2 paso 4)
const NUEVA_CATEGORIA = '__nueva__';

const clave = () => Math.random().toString(36).slice(2);
const grupoVacio = () => ({ key: clave(), nombre: '', opciones: '' });
const ingredienteVacio = () => ({ key: clave(), nombre: '' });

function formDesde(plato) {
  if (!plato) {
    return {
      catId: '', nombre: '', descripcion: '', precio: '', imagen: '', tag: '',
      destacado: false, permiteExcluir: true, activo: true, stockInicial: STOCK_INICIAL,
      ingredientes: [ingredienteVacio()], grupos: [],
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
    ingredientes: (plato.ingredientes ?? []).map((i) => ({ key: clave(), nombre: i.ing_nombre ?? '' })).filter((i) => i.nombre),
    grupos: (plato.grupos_opciones ?? []).map((g) => ({
      key: g.grupo_id ?? clave(),
      nombre: g.grupo_nombre ?? '',
      opciones: (g.opciones ?? []).map((o) => o.opcion_nombre).join(', '),
    })),
  };
}

/** Opciones de un grupo escritas «separadas por coma» (únicas, sin vacíos). */
const opcionesDe = (txt) => {
  const vistas = new Set();
  return String(txt ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o && !vistas.has(sinAcentos(o)) && vistas.add(sinAcentos(o)));
};

/** Ingredientes escritos (sin vacíos ni repetidos). */
const ingredientesDe = (lista) => {
  const vistos = new Set();
  return lista
    .map((i) => i.nombre.replace(/\s{2,}/g, ' ').trim().slice(0, LIMITES.ingrediente))
    .filter((n) => n && !vistos.has(sinAcentos(n)) && vistos.add(sinAcentos(n)));
};

/** Igual que comprimirImagen del estático: máx. 600×450, JPEG calidad 0.75 → data URL. */
function comprimirImagen(file, maxW = 600, maxH = 450, calidad = 0.75) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    lector.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', calidad));
      };
      img.src = e.target.result;
    };
    lector.readAsDataURL(file);
  });
}

/**
 * Crear / editar plato con la misma estructura que el formulario de producto del sitio estático:
 * nombre · categoría y precio · descripción · ingredientes uno por fila · etiqueta y stock · foto
 * (arrastrar o elegir del dispositivo; se sube a Supabase Storage al guardar) · visibilidad · grupos
 * de opciones (nombre + opciones separadas por coma, ≥ 2).
 */
export default function PlatoModal({ plato, platos = [], categorias = [], onClose, onSaved, onCategoriaCreada }) {
  const toast = useToast();
  const editando = !!plato;
  const uid = useId();
  const [f, setF] = useState(() => formDesde(plato));
  const [fotoNueva, setFotoNueva] = useState(null); // data URL comprimida, pendiente de subir
  const [arrastrando, setArrastrando] = useState(false);
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false); // false | 'foto' | 'datos'
  const [catOpen, setCatOpen] = useState(false);
  const [sugIng, setSugIng] = useState([]);
  const archivoRef = useRef(null);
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
      .then((r) => vivo && setF((s) => (s.ingredientes.length ? s : { ...s, ingredientes: (r ?? []).map((i) => ({ key: clave(), nombre: i.ing_nombre })) })))
      .catch(() => {});
    return () => { vivo = false; };
  }, [plato]);

  const catsOrdenadas = useMemo(() => {
    const porNombre = new Map(categorias.map((c) => [c.cat_nombre, c]));
    return ordenarCategorias([...porNombre.keys()]).map((n) => porNombre.get(n));
  }, [categorias]);
  const faltantes = CATS_ORDER.filter((n) => !categorias.some((c) => c.cat_nombre === n));
  const etiquetas = f.tag && !ETIQUETAS.includes(f.tag) ? [f.tag, ...ETIQUETAS] : ETIQUETAS; // conserva una etiqueta antigua
  const vistaPrevia = fotoNueva || f.imagen;

  const elegirFoto = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setErr((x) => ({ ...x, imagen: 'Solo se aceptan imágenes (JPG, PNG o WebP).' })); return; }
    try {
      setFotoNueva(await comprimirImagen(file));
      setErr((x) => ({ ...x, imagen: undefined }));
    } catch (e) {
      setErr((x) => ({ ...x, imagen: e.message }));
    }
  };

  const validar = () => {
    const nombre = f.nombre.trim();
    const e = {
      nombre: texto(nombre, { min: 2, max: LIMITES.nombrePlato, que: 'El nombre' }),
      catId: f.catId ? null : 'Elige la categoría del plato',
      precio: numero(f.precio, { min: 0.01, max: PRECIO_MAX, que: 'El precio' }),
      descripcion: f.descripcion.trim() ? texto(f.descripcion, { min: 3, max: LIMITES.descripcion, que: 'La descripción', maxDigitos: 12 }) : null,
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
      if (!g.nombre.trim()) e[`grupo-${i}-nombre`] = 'Ponle nombre al grupo (ej. Elige tu bebida)';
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
    setSaving(fotoNueva ? 'foto' : 'datos');
    try {
      // La foto elegida se sube primero (como subirImagenStorage del estático) y se guarda su URL
      let imagen = f.imagen.trim();
      if (fotoNueva) {
        try {
          imagen = (await Platos.subirImagen(fotoNueva)).url;
          setSaving('datos');
        } catch (e3) {
          setErr({ imagen: e3.message });
          return;
        }
      }
      const body = {
        catId: f.catId,
        nombre: f.nombre.trim(),
        descripcion: f.descripcion.trim(),
        precio: Number(Number(f.precio).toFixed(2)),
        imagen,
        tag: f.tag,
        destacado: f.destacado,
        permiteExcluir: f.permiteExcluir,
        activo: f.activo,
        ingredientes: ingredientesDe(f.ingredientes),
        gruposOpciones: f.grupos
          .map((g) => ({ nombre: g.nombre.trim(), opciones: opcionesDe(g.opciones) }))
          .filter((g) => g.nombre && g.opciones.length >= 2),
      };
      if (!editando) body.stockInicial = Number(f.stockInicial);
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

  const setIngrediente = (i, v) => set('ingredientes', f.ingredientes.map((x, j) => (j === i ? { ...x, nombre: v } : x)));
  const setGrupo = (i, k, v) => set('grupos', f.grupos.map((g, j) => (j === i ? { ...g, [k]: v } : g)));

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="plato-form"
        closeOnBackdrop={false}
        title={editando ? 'Editar Producto' : 'Agregar Producto'}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" form="plato-form" disabled={!!saving}>{saving && <Spinner />} {saving === 'foto' ? 'Subiendo foto…' : saving ? 'Guardando…' : 'Guardar'}</button>
          </>
        }
      >
        <form id="plato-form" className="plato-form" onSubmit={submit} noValidate>
          {err.api && <Alert tone="danger" title="No se pudo guardar">{err.api}</Alert>}

          <div className="plato-form__grid">
            <Field label="Nombre del plato" required error={err.nombre} className="span-2">
              {(p) => <input {...p} className="input" maxLength={LIMITES.nombrePlato} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} autoComplete="off" placeholder="Ej: Ceviche de Camarón" />}
            </Field>

            <Field label="Categoría" required error={err.catId} hint={!f.catId && faltantes.length ? `¿No está? Elige «+ Agregar categoría nueva…»` : undefined}>
              {(p) => (
                <select
                  {...p}
                  className="select"
                  value={f.catId}
                  onChange={(e) => (e.target.value === NUEVA_CATEGORIA ? setCatOpen(true) : set('catId', e.target.value))}
                >
                  <option value="">Elige una categoría…</option>
                  {catsOrdenadas.map((c) => <option key={c.cat_id} value={c.cat_id}>{c.cat_nombre}</option>)}
                  <option value={NUEVA_CATEGORIA}>+ Agregar categoría nueva…</option>
                </select>
              )}
            </Field>
            <Field label="Precio (USD)" required error={err.precio}>
              {(p) => (
                <input {...p} className="input" inputMode="decimal" value={f.precio} placeholder="0.00"
                  onChange={(e) => set('precio', mascaraNumero(e.target.value, { enteros: 3, decimales: 2 }))} />
              )}
            </Field>

            <Field label="Descripción" error={err.descripcion} className="span-2">
              {(p) => <textarea {...p} className="textarea" rows={3} maxLength={LIMITES.descripcion} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} placeholder="Breve descripción del plato..." />}
            </Field>

            {/* Ingredientes: uno por fila con su «×», como #pf-ingredientes-lista */}
            <fieldset className="field span-2 plato-form__lista">
              <legend className="label">Ingredientes</legend>
              <datalist id={`${uid}-ing`}>{sugIng.map((s) => <option key={s} value={s} />)}</datalist>
              {f.ingredientes.map((ing, i) => (
                <div key={ing.key} className="plato-form__fila">
                  <input
                    className="input"
                    list={`${uid}-ing`}
                    maxLength={LIMITES.ingrediente}
                    value={ing.nombre}
                    onChange={(e) => setIngrediente(i, e.target.value)}
                    placeholder="Ej: Arroz"
                    aria-label={`Ingrediente ${i + 1}`}
                  />
                  <button type="button" className="plato-form__quitar" onClick={() => set('ingredientes', f.ingredientes.filter((_, j) => j !== i))} aria-label={`Quitar ${ing.nombre || `ingrediente ${i + 1}`}`}>
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              ))}
              <button type="button" className="plato-form__agregar" onClick={() => set('ingredientes', [...f.ingredientes, ingredienteVacio()])}>+ Agregar ingrediente</button>
            </fieldset>

            <Field label="Etiqueta" error={err.tag}>
              {(p) => (
                <select {...p} className="select" value={f.tag} onChange={(e) => set('tag', e.target.value)}>
                  <option value="">— Sin etiqueta —</option>
                  {etiquetas.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              )}
            </Field>
            {!editando ? (
              <Field label="Stock inicial" required error={err.stockInicial}>
                {(p) => <input {...p} className="input" inputMode="numeric" value={f.stockInicial} placeholder="20" onChange={(e) => set('stockInicial', soloDigitos(e.target.value).slice(0, 4))} />}
              </Field>
            ) : (
              <Field label="Stock actual" hint="Se ajusta desde el módulo Stock.">
                {(p) => <input {...p} className="input" value={num(plato.stock)} readOnly />}
              </Field>
            )}

            {/* Foto: arrastrar o elegir del dispositivo (#pf-img-preview + #btn-elegir-imagen) */}
            <div className="field span-2">
              <span className="label" id={`${uid}-img`}>Imagen del plato <small className="plato-form__opcional">(opcional)</small></span>
              <div
                className={`plato-form__img ${arrastrando ? 'arrastrando' : ''}`}
                role="img"
                aria-labelledby={`${uid}-img`}
                onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={(e) => { e.preventDefault(); setArrastrando(false); elegirFoto(e.dataTransfer.files?.[0]); }}
              >
                {vistaPrevia ? <img src={vistaPrevia} alt="" /> : <span>Arrastra una imagen aquí</span>}
              </div>
              <button type="button" className="plato-form__elegir" onClick={() => archivoRef.current?.click()} aria-describedby={err.imagen ? `${uid}-img-err` : undefined}>
                📁 Elegir imagen desde el dispositivo
              </button>
              {vistaPrevia && (
                <button type="button" className="plato-form__quitar-img" onClick={() => { setFotoNueva(null); set('imagen', ''); }}>Quitar imagen</button>
              )}
              <input ref={archivoRef} type="file" accept="image/*" hidden onChange={(e) => { elegirFoto(e.target.files?.[0]); e.target.value = ''; }} />
              {err.imagen && <span className="error-text" id={`${uid}-img-err`} role="alert">{err.imagen}</span>}
            </div>

            <div className="span-2 plato-form__checks">
              <label className="plato-form__check"><input type="checkbox" checked={f.activo} onChange={(e) => set('activo', e.target.checked)} /> Visible en el menú y para meseros</label>
              <label className="plato-form__check"><input type="checkbox" checked={f.destacado} onChange={(e) => set('destacado', e.target.checked)} /> Mostrar en "Destacados"</label>
              <label className="plato-form__check"><input type="checkbox" checked={f.permiteExcluir} onChange={(e) => set('permiteExcluir', e.target.checked)} /> Permitir que el cliente excluya ingredientes al ordenar</label>
            </div>

            {/* Grupos de opciones: nombre + opciones por coma, como #pf-grupos-lista */}
            <fieldset className="field span-2 plato-form__lista">
              <legend className="label">Grupos de opciones <small className="plato-form__opcional">(el cliente elige una opción de cada grupo — ej. "Elige tu bebida")</small></legend>
              {f.grupos.map((g, i) => (
                <div key={g.key}>
                  <div className="plato-form__fila plato-form__fila--grupo">
                    <input className="input" maxLength={LIMITES.opcion} value={g.nombre} onChange={(e) => setGrupo(i, 'nombre', e.target.value)} placeholder="Ej: Bebida" aria-label={`Nombre del grupo ${i + 1}`} aria-invalid={!!err[`grupo-${i}-nombre`]} />
                    <input className="input" maxLength={600} value={g.opciones} onChange={(e) => setGrupo(i, 'opciones', e.target.value)} placeholder="Ej: Café, Té, Jugo" aria-label={`Opciones del grupo ${i + 1}, separadas por coma`} aria-invalid={!!err[`grupo-${i}-opciones`]} />
                    <button type="button" className="plato-form__quitar" onClick={() => set('grupos', f.grupos.filter((_, j) => j !== i))} aria-label={`Quitar el grupo ${g.nombre || i + 1}`}>
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>
                  {(err[`grupo-${i}-nombre`] || err[`grupo-${i}-opciones`]) && (
                    <span className="error-text" role="alert">{err[`grupo-${i}-nombre`] || err[`grupo-${i}-opciones`]}</span>
                  )}
                </div>
              ))}
              <button type="button" className="plato-form__agregar" onClick={() => set('grupos', [...f.grupos, grupoVacio()])}>+ Agregar grupo de opciones</button>
            </fieldset>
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
