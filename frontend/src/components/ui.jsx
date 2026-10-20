import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Clock, Eye, EyeOff, Info, Minus, Plus, Star, X, XCircle } from 'lucide-react';
import { STATUS } from '../utils/format';
import { tokenStore } from '../api/client';

// ── Hooks utilitarios ───────────────────────────────────────────────────
export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Sal y Canela` : 'Sal y Canela · Restaurante artesanal en Quito';
  }, [title]);
}

export function useDebounce(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Carga asíncrona con estados loading/error/data y recarga manual.
 * `deps` decide cuándo recargar; la función se lee siempre en su versión más reciente
 * (ref), así que no hay closures obsoletas aunque use valores que no estén en `deps` (WEB-010).
 * Si una RECARGA (mismos deps) falla se CONSERVAN los datos anteriores (`error && data`): las vistas en vivo
 * (Caja, Cocina, Mesero…) solo muestran ErrorState cuando `!data`.
 */
/** Última respuesta de cada consulta con `clave` (por sesión y deps). Acotada para no crecer sin límite. */
const cacheAsync = new Map();
const CACHE_MAX = 80;
const claveCache = (clave, deps) => (clave ? `${tokenStore.get() ?? ''}|${clave}|${JSON.stringify(deps)}` : null);
const guardarCache = (k, data) => {
  if (!k) return;
  cacheAsync.delete(k);
  cacheAsync.set(k, data);
  if (cacheAsync.size > CACHE_MAX) cacheAsync.delete(cacheAsync.keys().next().value);
};

/** Trae en segundo plano los datos de una pantalla aún no visitada (misma clave y deps que su useAsync). */
export function precalentar(clave, deps, fn) {
  const k = claveCache(clave, deps);
  if (cacheAsync.has(k)) return;
  fn().then((data) => { if (!cacheAsync.has(k)) guardarCache(k, data); }).catch(() => {});
}

/**
 * Carga asíncrona con estado. Con `{ clave }` (p. ej. 'pedidos:activos') la pantalla arranca con la
 * última respuesta conocida y se actualiza al llegar la nueva: navegar entre pantallas es instantáneo.
 */
export function useAsync(fn, deps = [], { clave } = {}) {
  const kInicial = claveCache(clave, deps);
  const [state, setState] = useState(() => ({ loading: true, error: null, data: kInicial && cacheAsync.has(kInicial) ? cacheAsync.get(kInicial) : null }));
  const kRef = useRef(kInicial);
  kRef.current = claveCache(clave, deps);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const prevDeps = useRef(null);
  useEffect(() => {
    let alive = true;
    // ¿Cambiaron los deps (otra consulta) o es una recarga de la misma? Solo en la recarga se
    // conservan los datos ante un fallo; con otros deps serían datos de otra consulta.
    const previos = prevDeps.current;
    const otraConsulta = !previos || previos.length !== deps.length || deps.some((d, i) => !Object.is(d, previos[i]));
    prevDeps.current = deps;
    const k = kRef.current;
    const enCache = k && cacheAsync.has(k);
    setState((s) => ({ ...s, loading: true, error: null, ...(otraConsulta && enCache ? { data: cacheAsync.get(k) } : {}) }));
    fnRef.current()
      .then((data) => { guardarCache(k, data); if (alive) setState({ loading: false, error: null, data }); })
      .catch((error) => alive && setState((s) => ({ loading: false, error, data: otraConsulta ? null : s.data })));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return {
    ...state,
    reload: () => setTick((t) => t + 1),
    setData: (d) => setState((s) => {
      const data = typeof d === 'function' ? d(s.data) : d;
      guardarCache(kRef.current, data);
      return { ...s, data };
    }),
  };
}

// ── Modal accesible ─────────────────────────────────────────────────────
/** Pila de modales abiertos: solo el de arriba responde a Esc/Tab. */
const modalStack = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Atrapa el foco dentro de `ref` mientras `active`: enfoca el primer control al abrir,
 * cicla con Tab, cierra con Escape y devuelve el foco al elemento que lo tenía (ACC-004).
 */
export function useFocusTrap(ref, active, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    const token = {};
    modalStack.push(token);
    const previous = document.activeElement;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => {
      const el = ref.current;
      (el?.querySelector('[data-autofocus]') ?? el?.querySelector(`.modal-body :is(${FOCUSABLE})`) ?? el?.querySelector(FOCUSABLE))?.focus();
    }, 30);
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current?.(); }
      if (e.key === 'Tab' && ref.current) {
        const els = [...ref.current.querySelectorAll(FOCUSABLE)];
        if (!els.length) return;
        const [f, l] = [els[0], els[els.length - 1]];
        // Si el foco quedó fuera (p. ej. Tab justo al abrir, antes del foco inicial), se trae adentro
        if (!ref.current.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? l : f).focus(); return; }
        if (e.shiftKey && document.activeElement === f) { e.preventDefault(); l.focus(); }
        else if (!e.shiftKey && document.activeElement === l) { e.preventDefault(); f.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      const i = modalStack.indexOf(token);
      if (i >= 0) modalStack.splice(i, 1);
      // El scroll se restaura siempre al cerrar el último, aunque devolver el foco falle (WEB-012)
      try {
        if (previous?.isConnected) previous.focus?.();
      } finally {
        if (!modalStack.length) document.body.style.overflow = '';
      }
    };
  }, [active, ref]);
}

/** Panel lateral modal (menú móvil, filtros): mismo contrato de foco que Modal. */
export function Drawer({ open, onClose, label, id, className = '', side = 'right', children }) {
  const ref = useRef(null);
  useFocusTrap(ref, open, onClose);
  if (!open) return null;
  // Portal en <body>: ningún contenedor (max-width, overflow, transform) puede recortar el fondo
  return createPortal(
    <div className={`drawer-backdrop ${className}`} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} id={id} className={`drawer drawer-${side}`} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Modal({ open, onClose, title, description, children, footer, size = '', closeOnBackdrop = true }) {
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  useFocusTrap(ref, open, onClose);

  if (!open) return null;
  // Portal en <body>: el fondo oscuro cubre toda la ventana aunque el modal se abra
  // dentro del panel (antes `.adm-content > * { max-width }` lo recortaba en pantallas anchas)
  return createPortal(
    // .adm-modal conserva el estilo del panel aunque el modal ya no viva dentro de .adm-content
    <div
      className={`modal-backdrop modal-sc-backdrop ${document.querySelector('.adm-layout') ? 'adm-modal' : ''}`}
      onMouseDown={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose?.()}
    >
      <div ref={ref} className={`modal modal-sc ${size}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined}>
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descId} className="muted small">{description}</p>}
          </div>
          <button className="icon-btn sm" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ── Confirmación (prevención de errores) ────────────────────────────────
const ConfirmCtx = createContext(null);

/**
 * Confirmación centrada con ícono grande, como los «¿Eliminar gasto?» del sitio estático
 * (tarjeta blanca, 🗑️, título, texto y «Cancelar» / «Sí, eliminar»).
 */
function ConfirmCentrado({ opts, onClose }) {
  const ref = useRef(null);
  const titleId = useId();
  useFocusTrap(ref, true, () => onClose(false));
  return createPortal(
    <div className="modal-backdrop confirm-c-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div ref={ref} className={`confirm-c${opts.tono ? ` confirm-c--${opts.tono}` : ''}`} role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={`confirm-c__icono${typeof opts.icono === 'string' ? '' : ' confirm-c__icono--svg'}`} aria-hidden="true">{opts.icono}</div>
        <h2 id={titleId} className="confirm-c__titulo">{opts.title}</h2>
        <div className="confirm-c__texto">{opts.message}</div>
        <div className="confirm-c__acciones">
          <button type="button" className="confirm-c__cancelar" onClick={() => onClose(false)}>{opts.cancelText ?? 'Cancelar'}</button>
          <button type="button" className={`confirm-c__ok ${opts.danger ? 'peligro' : ''}`} onClick={() => onClose(true)} data-autofocus>
            {opts.confirmText ?? 'Confirmar'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * const ok = await confirm({ title, message, confirmText, danger, icono?, tono? }) — con `icono`, la variante
 * centrada. `icono` puede ser un emoji o un ícono SVG (va en un círculo de color); `tono` = 'entrada' | 'salida'
 * colorea ese círculo y pone el botón de confirmar en verde.
 */
export function ConfirmProvider({ children }) {
  const [opts, setOpts] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback((o) => new Promise((res) => { resolver.current = res; setOpts(o); }), []);
  const close = (v) => { resolver.current?.(v); setOpts(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {opts?.icono && <ConfirmCentrado opts={opts} onClose={close} />}
      <Modal
        open={!!opts && !opts.icono}
        onClose={() => close(false)}
        title={opts?.title}
        footer={
          <>
            <button className="btn" onClick={() => close(false)}>{opts?.cancelText ?? 'Cancelar'}</button>
            <button className={`btn ${opts?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} data-autofocus>
              {opts?.confirmText ?? 'Confirmar'}
            </button>
          </>
        }
      >
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          {opts?.danger && <AlertTriangle size={24} color="var(--danger)" style={{ flexShrink: 0 }} aria-hidden="true" />}
          <div>{opts?.message}</div>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

// ── Piezas pequeñas ─────────────────────────────────────────────────────
export function Stars({ value = 0, size = 16, label = true }) {
  const full = Math.round(value);
  return (
    <span className="stars" role={label ? 'img' : undefined} aria-label={label ? `${Number(value).toFixed(1)} de 5 estrellas` : undefined}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} className={i <= full ? '' : 'off'} fill="currentColor" strokeWidth={0} aria-hidden="true" />
      ))}
    </span>
  );
}

export function RatingInline({ ratings, showCount = true }) {
  if (!ratings?.number_of_reviews) return <span className="badge badge-primary">Nuevo</span>;
  return (
    <span className="rating-inline">
      <Star size={16} fill="var(--cta)" color="var(--cta)" aria-hidden="true" />
      <strong>{Number(ratings.score).toFixed(1)}</strong>
      {showCount && <span className="muted">({ratings.number_of_reviews})</span>}
      <span className="sr-only">de 5, {ratings.number_of_reviews} reseñas</span>
    </span>
  );
}

export function StatusBadge({ status }) {
  const s = STATUS[status] ?? { label: status, tone: '' };
  // Pendiente / en proceso: reloj con las agujas girando mientras el pedido sigue sin cobrarse
  const vivo = status === 'pendiente' || status === 'en_proceso';
  const Icon = vivo ? Clock : s.tone === 'success' ? CheckCircle2 : s.tone === 'warning' ? AlertCircle : s.tone === 'info' ? Info : XCircle;
  return (
    <span className={`badge badge-${s.tone}`}>
      <Icon size={13} className={vivo ? 'reloj-vivo' : undefined} aria-hidden="true" /> {s.label}
    </span>
  );
}

/**
 * Sin `label` es decorativo (va junto a un texto visible, p. ej. dentro de un botón).
 * Con `label` muestra el texto visible y lo anuncia como estado (WEB-014).
 */
export function Spinner({ label }) {
  if (!label) return <span className="spinner" aria-hidden="true" />;
  return (
    <span className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function EmptyState({ icon: Icon = Info, title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon size={28} aria-hidden="true" /></div>
      <p className="empty-title">{title}</p>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <EmptyState icon={AlertTriangle} title="No pudimos cargar esta información" action={onRetry && <button className="btn btn-primary" onClick={onRetry}>Reintentar</button>}>
      {error?.message ?? 'Intenta nuevamente en unos segundos.'}
    </EmptyState>
  );
}

export function Alert({ tone = 'info', title, children, icon }) {
  const Icon = icon ?? (tone === 'success' ? CheckCircle2 : tone === 'warning' ? AlertTriangle : tone === 'danger' ? XCircle : Info);
  return (
    // danger/warning interrumpen (alert); info/success se anuncian con cortesía (status) — ACC-011
    <div className={`alert alert-${tone}`} role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden="true" />
      <div>
        {title && <div className="alert-title">{title}</div>}
        {children}
      </div>
    </div>
  );
}

/** Campo de formulario: etiqueta, ayuda y error junto al input (reconocer y recuperarse de errores). */
/** Campo de contraseña con el botón 👁 para verla u ocultarla (mismo que el de Iniciar sesión). */
export function InputClave({ className = 'input', ...p }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="input-clave">
      <input {...p} className={className} type={ver ? 'text' : 'password'} />
      <button type="button" className="icon-btn sm" onClick={() => setVer((v) => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
        {ver ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

export function Field({ label, required, hint, error, children, className = '', id: idProp }) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const showHint = hint && !error;
  // required llega al control para que el lector de pantalla lo anuncie (ACC-010);
  // describedby solo apunta a elementos que realmente se renderizan (ACC-027)
  const child = typeof children === 'function'
    ? children({
        id,
        required: required || undefined,
        'aria-required': required || undefined,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [showHint && hintId, error && errId].filter(Boolean).join(' ') || undefined,
      })
    : children;
  return (
    <div className={`field ${className}`}>
      {label && (
        <label htmlFor={id}>
          {label}
          {required && <span className="req" aria-hidden="true">*</span>}
        </label>
      )}
      {child}
      {showHint && <span id={hintId} className="hint">{hint}</span>}
      {error && (
        <span id={errId} className="error-text" role="alert">
          <AlertCircle size={15} aria-hidden="true" /> {error}
        </span>
      )}
    </div>
  );
}

/** Leyenda de campos obligatorios, una vez por formulario (ACC-010). */
export const RequiredLegend = () => (
  <p className="hint req-legend">
    Los campos marcados con <span className="req" aria-hidden="true">*</span><span className="sr-only">asterisco</span> son obligatorios.
  </p>
);

/** Grupo de botones excluyentes con aria-pressed (sin semántica de tabs, ACC-008). */
export function Segmented({ options, value, onChange, label, className = '' }) {
  return (
    <div className={`segmented ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Breadcrumbs({ items }) {
  return (
    <nav className="breadcrumbs" aria-label="Ruta de navegación">
      <ol>
        {items.map((it, i) => (
          <li key={i}>
            {i > 0 && <ChevronRight size={14} aria-hidden="true" />}
            {it.to && i < items.length - 1 ? <Link to={it.to}>{it.label}</Link> : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Qty({ value, onChange, min = 0, max = 99, label }) {
  return (
    <div className="qty" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Quitar ${label}`}>
        <Minus size={18} />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`Agregar ${label}`}>
        <Plus size={18} />
      </button>
    </div>
  );
}

/** `ariaLabel` da un nombre único por fila cuando la etiqueta visible se repite (ACC-022). */
export function Switch({ checked, onChange, label, disabled, ariaLabel }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} aria-label={ariaLabel} />
      <span className="track" aria-hidden="true" />
      {label && <span>{label}</span>}
    </label>
  );
}

export function CardSkeleton() {
  return (
    <div className="a-card a-card-skel" aria-hidden="true">
      <div className="a-card-img skeleton" style={{ borderRadius: 0 }} />
      <div className="a-card-body">
        <div className="skeleton line" style={{ width: '40%' }} />
        <div className="skeleton line" style={{ width: '90%' }} />
        <div className="skeleton line" style={{ width: '70%' }} />
        <div className="skeleton line" style={{ width: '35%', height: 22, marginTop: 14 }} />
      </div>
    </div>
  );
}
