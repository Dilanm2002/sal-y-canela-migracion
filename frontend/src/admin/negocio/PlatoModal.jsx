import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Eye, FolderOpen, ImagePlus, ListChecks, Plus, Sparkles, Star, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { Catalogo, Platos } from '../../api/client';
import { Alert, Field, Modal, Spinner, Switch } from '../../components/ui';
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
    // Al editar, el campo muestra el stock actual y se puede cambiar aquí mismo
    stockInicial: String(num(plato.stock ?? 0)),
    ingredientes: (plato.ingredientes ?? [])
      .map((i) => ({ key: clave(), nombre: i.ing_nombre ?? '', descuento: num(i.pi_descuento) > 0 ? num(i.pi_descuento).toFixed(2) : '' }))
      .filter((i) => i.nombre),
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

/** Sección del formulario en tarjeta con encabezado (fuera del componente: si no, cada tecla remonta los campos). */
function Seccion({ icono: Icono, titulo, sub, extra, children }) {
  return (
    <section className="fsec">
      <header className="fsec__head">
        <span className="fsec__ico" aria-hidden="true"><Icono size={18} /></span>
        <div className="fsec__tit">
          <h3>{titulo}</h3>
          {sub && <p>{sub}</p>}
        </div>
        {extra}
      </header>
      <div className="fsec__body">{children}</div>
    </section>
  );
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
  const [nuevoIng, setNuevoIng] = useState('');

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
      stockInicial: numero(f.stockInicial, { min: 0, max: 9999, decimales: 0, que: editando ? 'El stock' : 'El stock inicial' }),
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
        // Cuánto baja el precio si el cliente quita cada ingrediente (los vacíos quedan en 0)
        descuentosIngredientes: f.permiteExcluir
          ? f.ingredientes.filter((i) => i.nombre.trim() && Number(i.descuento) > 0).map((i) => ({ nombre: i.nombre.trim(), monto: Number(Number(i.descuento).toFixed(2)) }))
          : [],
        gruposOpciones: f.grupos
          .map((g) => ({ nombre: g.nombre.trim(), opciones: opcionesDe(g.opciones) }))
          .filter((g) => g.nombre && g.opciones.length >= 2),
      };
      if (!editando) body.stockInicial = Number(f.stockInicial);
      if (editando) {
        await Platos.update(plato.plat_id, body);
        // El stock solo se toca si se cambió (mismo ajuste que el módulo Stock: con stock vuelve a estar disponible)
        const stockNuevo = Number(f.stockInicial);
        if (stockNuevo !== num(plato.stock ?? 0)) await Platos.ajustarStock(plato.plat_id, { stock: stockNuevo });
      } else await Platos.create(body);
      toast(editando ? `«${body.nombre}» se actualizó.` : `«${body.nombre}» se agregó al catálogo.`, 'success');
      onSaved?.();
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  // Ingredientes como fichas: se escribe y Enter (o coma) agrega; varios a la vez separados por coma
  const agregarIngredientes = (txt) => {
    const nuevos = String(txt).split(',').map((x) => x.replace(/\s{2,}/g, ' ').trim().slice(0, LIMITES.ingrediente)).filter(Boolean);
    if (!nuevos.length) return;
    setF((st) => {
      const ya = new Set(st.ingredientes.map((x) => sinAcentos(x.nombre)));
      const add = nuevos.filter((n) => !ya.has(sinAcentos(n)) && ya.add(sinAcentos(n))).map((n) => ({ key: clave(), nombre: n }));
      return { ...st, ingredientes: [...st.ingredientes.filter((x) => x.nombre.trim()), ...add] };
    });
    setNuevoIng('');
  };
  const listaIng = f.ingredientes.filter((x) => x.nombre.trim());
  const setGrupo = (i, k, v) => set('grupos', f.grupos.map((g, j) => (j === i ? { ...g, [k]: v } : g)));

  return (
    <>
      <Modal
        open
        onClose={onClose}
        closeOnBackdrop={false}
        size="plato-form modal-producto"
        title={editando ? 'Editar producto' : 'Nuevo producto'}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" form="plato-form" disabled={!!saving}>{saving && <Spinner />} {saving === 'foto' ? 'Subiendo foto…' : saving ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear producto'}</button>
          </>
        }
      >
        <form id="plato-form" className="plato-form fform" onSubmit={submit} noValidate>
          {err.api && <Alert tone="danger" title="No se pudo guardar">{err.api}</Alert>}

          <Seccion icono={UtensilsCrossed} titulo="Información del plato" sub="Lo que verán los clientes en la carta">
            <div className="plato-form__grid">
              <Field label="Nombre del plato" required error={err.nombre} className="span-2">
                {(p) => <input {...p} className="input" maxLength={LIMITES.nombrePlato} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} autoComplete="off" placeholder="Ej: Ceviche de camarón" />}
              </Field>
              <Field label="Categoría" required error={err.catId} hint={!f.catId && faltantes.length ? '¿No está? Elige «+ Agregar categoría nueva…»' : undefined}>
                {(p) => (
                  <select {...p} className="select" value={f.catId} onChange={(e) => (e.target.value === NUEVA_CATEGORIA ? setCatOpen(true) : set('catId', e.target.value))}>
                    <option value="">Elige una categoría…</option>
                    {catsOrdenadas.map((c) => <option key={c.cat_id} value={c.cat_id}>{c.cat_nombre}</option>)}
                    <option value={NUEVA_CATEGORIA}>+ Agregar categoría nueva…</option>
                  </select>
                )}
              </Field>
              <Field label="Precio (USD)" required error={err.precio}>
                {(p) => (
                  <div className="fform-dinero">
                    <span aria-hidden="true">$</span>
                    <input {...p} className="input" inputMode="decimal" value={f.precio} placeholder="0.00"
                      onChange={(e) => set('precio', mascaraNumero(e.target.value, { enteros: 3, decimales: 2 }))} />
                  </div>
                )}
              </Field>
              <Field label="Descripción" error={err.descripcion} className="span-2" hint={`${f.descripcion.length}/${LIMITES.descripcion} caracteres`}>
                {(p) => <textarea {...p} className="textarea" rows={2} maxLength={LIMITES.descripcion} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} placeholder="Ej: Camarones frescos en limón con cebolla, tomate y cilantro" />}
              </Field>
            </div>
          </Seccion>

          {/* Foto: toda la zona es un botón (tocar o arrastrar); se sube a Supabase Storage al guardar */}
          <Seccion icono={ImagePlus} titulo="Foto" sub="Opcional · se ve en la carta y en el detalle del plato">
            <div className="fform-foto">
              <button
                type="button"
                className={`fform-foto__zona${arrastrando ? ' arrastrando' : ''}${vistaPrevia ? ' con-foto' : ''}`}
                onClick={() => archivoRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={(e) => { e.preventDefault(); setArrastrando(false); elegirFoto(e.dataTransfer.files?.[0]); }}
                aria-describedby={err.imagen ? `${uid}-img-err` : undefined}
              >
                {vistaPrevia ? (
                  <>
                    <img src={vistaPrevia} alt={`Foto de ${f.nombre || 'el plato'}`} />
                    <span className="fform-foto__cambiar"><ImagePlus size={16} aria-hidden="true" /> Cambiar foto</span>
                  </>
                ) : (
                  <span className="fform-foto__vacia">
                    <ImagePlus size={30} aria-hidden="true" />
                    <strong>Toca para elegir una foto</strong>
                    <span>o arrástrala aquí · JPG o PNG</span>
                  </span>
                )}
              </button>
              <button type="button" className="plato-form__elegir" onClick={() => archivoRef.current?.click()}>
                <FolderOpen size={18} aria-hidden="true" /> Elegir imagen desde el dispositivo
              </button>
              {vistaPrevia && (
                <button type="button" className="fform-foto__quitar" onClick={() => { setFotoNueva(null); set('imagen', ''); }}>
                  <Trash2 size={15} aria-hidden="true" /> Quitar foto
                </button>
              )}
              <input ref={archivoRef} type="file" accept="image/*" hidden onChange={(e) => { elegirFoto(e.target.files?.[0]); e.target.value = ''; }} />
              {err.imagen && <span className="error-text" id={`${uid}-img-err`} role="alert">{err.imagen}</span>}
            </div>
          </Seccion>

          <Seccion
            icono={ListChecks}
            titulo="Ingredientes"
            sub="Escribe uno y presiona Enter (o sepáralos con coma)"
            extra={listaIng.length > 0 && <span className="fsec__cuenta">{listaIng.length}</span>}
          >
            <datalist id={`${uid}-ing`}>{sugIng.map((x) => <option key={x} value={x} />)}</datalist>
            <div className="fform-ing">
              <input
                className="input"
                list={`${uid}-ing`}
                maxLength={LIMITES.ingrediente * 4}
                value={nuevoIng}
                onChange={(e) => (e.target.value.includes(',') ? agregarIngredientes(e.target.value) : setNuevoIng(e.target.value))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarIngredientes(nuevoIng); } }}
                placeholder="Ej: Arroz"
                aria-label="Nuevo ingrediente"
              />
              <button type="button" className="btn" onClick={() => agregarIngredientes(nuevoIng)} disabled={!nuevoIng.trim()}>
                <Plus size={16} aria-hidden="true" /> Agregar
              </button>
            </div>
            {listaIng.length ? (
              <ul className="fform-chips" aria-label="Ingredientes del plato">
                {listaIng.map((ing) => (
                  <li key={ing.key}>
                    {ing.nombre}
                    <button type="button" onClick={() => set('ingredientes', f.ingredientes.filter((x) => x.key !== ing.key))} aria-label={`Quitar ${ing.nombre}`}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fform-vacio">Sin ingredientes todavía.</p>
            )}
            <div className="fform-switch">
              <Switch checked={f.permiteExcluir} onChange={(v) => set('permiteExcluir', v)} label="El cliente puede quitar ingredientes al pedir (ej. «sin cebolla»)" />
            </div>
            {f.permiteExcluir && listaIng.length > 0 && (
              <fieldset className="fform-desc">
                <legend>Si el cliente lo quita, el plato baja</legend>
                <p className="fform-desc__ayuda">Déjalo vacío si el precio no cambia. Ej.: Desayuno Continental sin jugo, 0.50.</p>
                <ul>
                  {listaIng.map((ing) => (
                    <li key={ing.key}>
                      <label htmlFor={`${uid}-desc-${ing.key}`}>{ing.nombre}</label>
                      <span className="fform-desc__monto">
                        <span aria-hidden="true">−$</span>
                        <input
                          id={`${uid}-desc-${ing.key}`}
                          className="input"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          max={f.precio || undefined}
                          step="0.05"
                          placeholder="0.00"
                          value={ing.descuento ?? ''}
                          onChange={(e) => set('ingredientes', f.ingredientes.map((x) => (x.key === ing.key ? { ...x, descuento: e.target.value } : x)))}
                          aria-describedby={`${uid}-desc-ayuda`}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
                <span id={`${uid}-desc-ayuda`} className="sr-only">Descuento en dólares al quitar este ingrediente</span>
              </fieldset>
            )}
          </Seccion>

          {/* Grupos de opciones: el cliente elige UNA opción de cada grupo */}
          <Seccion
            icono={Sparkles}
            titulo="Opciones para elegir"
            sub="Opcional · el cliente elige una de cada grupo (ej. Bebida: Café, Té, Jugo)"
            extra={f.grupos.length > 0 && <span className="fsec__cuenta">{f.grupos.length}</span>}
          >
            {f.grupos.map((g, i) => {
              const ops = opcionesDe(g.opciones);
              return (
                <div key={g.key} className="fform-grupo">
                  <div className="fform-grupo__fila">
                    <input className="input" maxLength={LIMITES.opcion} value={g.nombre} onChange={(e) => setGrupo(i, 'nombre', e.target.value)} placeholder="Nombre del grupo (ej. Bebida)" aria-label={`Nombre del grupo ${i + 1}`} aria-invalid={!!err[`grupo-${i}-nombre`]} />
                    <button type="button" className="fform-grupo__quitar" onClick={() => set('grupos', f.grupos.filter((_, j) => j !== i))} aria-label={`Quitar el grupo ${g.nombre || i + 1}`}>
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </div>
                  <input className="input" maxLength={600} value={g.opciones} onChange={(e) => setGrupo(i, 'opciones', e.target.value)} placeholder="Opciones separadas por coma: Café, Té, Jugo" aria-label={`Opciones del grupo ${i + 1}, separadas por coma`} aria-invalid={!!err[`grupo-${i}-opciones`]} />
                  {ops.length > 0 && (
                    <div className="fform-grupo__vista" aria-hidden="true">
                      {ops.map((o, k) => <span key={o} className={k === 0 ? 'on' : ''}>{o}</span>)}
                    </div>
                  )}
                  {(err[`grupo-${i}-nombre`] || err[`grupo-${i}-opciones`]) && (
                    <span className="error-text" role="alert">{err[`grupo-${i}-nombre`] || err[`grupo-${i}-opciones`]}</span>
                  )}
                </div>
              );
            })}
            <button type="button" className="plato-form__agregar" onClick={() => set('grupos', [...f.grupos, grupoVacio()])}>
              <Plus size={16} aria-hidden="true" /> Agregar grupo de opciones
            </button>
          </Seccion>

          <Seccion icono={Eye} titulo="Publicación y stock">
            <div className="plato-form__grid">
              <Field label="Etiqueta" error={err.tag} hint="Aparece sobre la foto en la carta">
                {(p) => (
                  <select {...p} className="select" value={f.tag} onChange={(e) => set('tag', e.target.value)}>
                    <option value="">— Sin etiqueta —</option>
                    {etiquetas.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                )}
              </Field>
              {!editando ? (
                <Field label="Stock inicial" required error={err.stockInicial} hint="Porciones disponibles para vender">
                  {(p) => <input {...p} className="input" inputMode="numeric" value={f.stockInicial} placeholder="20" onChange={(e) => set('stockInicial', soloDigitos(e.target.value).slice(0, 4))} />}
                </Field>
              ) : (
                <Field label="Stock" required error={err.stockInicial} hint={`Porciones disponibles ahora: ${num(plato.stock ?? 0)}. Cámbialo para ajustarlo.`}>
                  {(p) => <input {...p} className="input" inputMode="numeric" value={f.stockInicial} placeholder="0" onChange={(e) => set('stockInicial', soloDigitos(e.target.value).slice(0, 4))} />}
                </Field>
              )}
            </div>
            <div className="fform-toggles">
              <label className={`fform-toggle${f.activo ? ' on' : ''}`}>
                <input type="checkbox" className="sr-only" checked={f.activo} onChange={(e) => set('activo', e.target.checked)} />
                <span className="fform-toggle__ico" aria-hidden="true"><Eye size={18} /></span>
                <span className="fform-toggle__txt"><strong>Visible</strong><span>{f.activo ? 'Aparece en la carta y para los meseros' : 'Oculto: nadie lo ve ni lo puede pedir'}</span></span>
                <span className="fform-toggle__sw" aria-hidden="true" />
              </label>
              <label className={`fform-toggle${f.destacado ? ' on' : ''}`}>
                <input type="checkbox" className="sr-only" checked={f.destacado} onChange={(e) => set('destacado', e.target.checked)} />
                <span className="fform-toggle__ico" aria-hidden="true"><Star size={18} /></span>
                <span className="fform-toggle__txt"><strong>Destacado</strong><span>{f.destacado ? 'Se muestra en «Destacados» de la portada' : 'No sale en «Destacados»'}</span></span>
                <span className="fform-toggle__sw" aria-hidden="true" />
              </label>
            </div>
          </Seccion>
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
