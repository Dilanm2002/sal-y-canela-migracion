import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronDown, KeyRound, Pencil, Receipt, RefreshCw, UtensilsCrossed } from 'lucide-react';
import { Auth, Catalogo, Pedidos } from '../api/client';
import { DetalleLinea } from '../components/CartDrawer';
import { Alert, EmptyState, ErrorState, Field, InputClave, Modal, RequiredLegend, Spinner, StatusBadge, useAsync, useConfirm, usePageTitle } from '../components/ui';
import { normalizarPlato } from '../components/publico/catalogo';
import { ROL_LABEL, useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { dinero, fmtDate, fmtHora, initials, num, round2, textoMesa } from '../utils/format';
import { lineIdDe } from '../utils/reglas-pedido';
import { LIMITES, limpiar, password as validarPassword, PASSWORD_MIN } from '../utils/validation';
import '../components/publico/publico.css';
import MiTrabajo from '../components/staff/MiTrabajo';

/** Línea de la API (03 §17.7) → opciones en camelCase del carrito. */
const opcionesDe = (item) => (item.opciones ?? []).map((o) => ({
  grupoId: o.grupo_id ?? o.grupoId, grupoNombre: o.grupo_nombre ?? o.grupoNombre, opcionId: o.opcion_id ?? o.opcionId, opcionNombre: o.opcion_nombre ?? o.opcionNombre,
}));

/** `sinPrecios`: cuenta del personal (cajero, mesero…): solo qué se pidió y cuándo, sin montos ni «Pedir de nuevo». */
function PedidoCard({ ped, pendiente, puedeEditar, ocupado, onRepetir, onEditar, sinPrecios = false }) {
  const [abierto, setAbierto] = useState(false);
  const detId = useId();
  const items = ped.items ?? [];
  const fotos = items.filter((i) => i.plat_imagen).slice(0, 3);
  const meta = pendiente
    ? `${textoMesa(ped)}${ped.ped_hora ? ` · ${fmtHora(ped.ped_hora)}` : ''}`
    : sinPrecios
      // Personal: la hora en que tomó el pedido
      ? `${fmtDate(ped.ped_fecha)}${ped.ped_hora ? ` · ${fmtHora(ped.ped_hora)}` : ''}`
      : `${fmtDate(ped.ped_fecha)}${ped.ped_cobrado_en ? ` · ${fmtHora(ped.ped_cobrado_en)}` : ped.ped_hora ? ` · ${fmtHora(ped.ped_hora)}` : ''}`;
  // Personal: a qué mesa y para quién fue el pedido (constancia de lo que registró)
  const paraQuien = sinPrecios && !pendiente ? [textoMesa(ped), ped.cliente_nombre].filter(Boolean).join(' · ') : '';
  return (
    <li className={`ped-card ${pendiente ? 'pend' : ''}`}>
      <div className="ped-card__head">
        <span className="ped-card__meta">{pendiente ? <UtensilsCrossed size={14} aria-hidden="true" /> : <CalendarDays size={14} aria-hidden="true" />} {meta}</span>
        <StatusBadge status={ped.ped_estado} />
      </div>
      <div className="ped-card__body">
        <div className="ped-thumbs" aria-hidden="true">
          {fotos.length ? fotos.map((i) => <img key={i.detped_id} src={i.plat_imagen} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />)
            : <span className="ped-thumb-ph"><UtensilsCrossed size={18} /></span>}
        </div>
        <div className="grow-min">
          {paraQuien && <p className="ped-card__quien">{paraQuien}</p>}
          <p className="ped-card__nombres">{items.map((i) => `${i.cantidad}× ${i.plat_nombre}`).join(' · ')}</p>
          <button type="button" className="ped-toggle" aria-expanded={abierto} aria-controls={detId} onClick={() => setAbierto((v) => !v)}>
            <ChevronDown size={16} aria-hidden="true" /> {abierto ? 'Ocultar detalle' : 'Ver detalle'}
          </button>
        </div>
      </div>
      <ul className="ped-items" id={detId} hidden={!abierto}>
        {items.map((i) => (
          <li key={i.detped_id}>
            <span className="qty-x">{i.cantidad}×</span>
            <div>
              <div>{i.plat_nombre}</div>
              <DetalleLinea exclusiones={i.exclusiones ?? []} opciones={i.opciones ?? []} paraLlevar={!!i.para_llevar} pedidoParaLlevar={!!ped.es_para_llevar} />
            </div>
            {!sinPrecios && <span className="sub">{dinero(i.subtotal ?? num(i.precio_unit) * i.cantidad)}</span>}
          </li>
        ))}
      </ul>
      {!sinPrecios && (
      <div className="ped-card__foot">
        <span className="ped-card__total">Total<strong>{dinero(ped.ped_total)}</strong></span>
        {pendiente ? (
          puedeEditar && (
            <button type="button" className="btn btn-sm" onClick={() => onEditar(ped)} disabled={ocupado}>
              {ocupado ? <Spinner /> : <Pencil size={16} aria-hidden="true" />} Editar pedido
            </button>
          )
        ) : (
          <button type="button" className="btn btn-sm btn-cta" onClick={() => onRepetir(ped)} disabled={ocupado}>
            {ocupado ? <Spinner /> : <RefreshCw size={16} aria-hidden="true" />} Pedir de nuevo
          </button>
        )}
      </div>
      )}
    </li>
  );
}

/** «Cambiar contraseña» en una ventana: solo aparece cuando la persona lo pide desde su perfil. */
function CambiarPassword({ onClose }) {
  const toast = useToast();
  const [form, setForm] = useState({ actual: '', nueva: '', confirmar: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); if (errors[k]) setErrors((x) => ({ ...x, [k]: null })); };

  const submit = async (e) => {
    e.preventDefault();
    const errs = limpiar({
      actual: form.actual ? null : 'Ingresa tu contraseña actual',
      nueva: validarPassword(form.nueva) ?? (form.nueva === form.actual ? 'La nueva contraseña debe ser distinta de la actual' : null),
      confirmar: form.confirmar === form.nueva ? null : 'Las contraseñas no coinciden',
    });
    setErrors(errs);
    setError(null);
    if (Object.keys(errs).length) return;
    setSending(true);
    try {
      await Auth.changePassword(form.actual, form.nueva);
      toast('Contraseña actualizada. Cerramos tus sesiones en otros dispositivos.', 'success');
      onClose();
    } catch (err) {
      setError(err.message);
      if (err.fieldErrors) setErrors(limpiar(err.fieldErrors));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Cambiar contraseña"
      description="Al cambiarla se cierran tus sesiones en otros dispositivos."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" form="cambiar-pw" className="btn btn-primary" disabled={sending}>
            {sending && <Spinner />} {sending ? 'Guardando…' : 'Actualizar contraseña'}
          </button>
        </>
      }
    >
      <form id="cambiar-pw" className="stack" onSubmit={submit} noValidate>
        <RequiredLegend />
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Contraseña actual" required error={errors.actual}>
          {(p) => <InputClave {...p} autoComplete="current-password" maxLength={LIMITES.password} value={form.actual} onChange={set('actual')} />}
        </Field>
        <Field label="Nueva contraseña" required error={errors.nueva} hint={`Al menos ${PASSWORD_MIN} caracteres, con letras y números`}>
          {(p) => <InputClave {...p} autoComplete="new-password" maxLength={LIMITES.password} value={form.nueva} onChange={set('nueva')} />}
        </Field>
        <Field label="Repite la nueva contraseña" required error={errors.confirmar}>
          {(p) => <InputClave {...p} autoComplete="new-password" maxLength={LIMITES.password} value={form.confirmar} onChange={set('confirmar')} />}
        </Field>
      </form>
    </Modal>
  );
}

/**
 * Mi cuenta (perfil del estático, `irAlPerfil`): datos de la sesión, «Mis pedidos» de GET /pedidos/mios
 * ({ pendientes, cobrados }, 03 §17.2) y cambio de contraseña.
 * - Cobrados: «Pedir de nuevo» carga las líneas en «Mi Orden» con el precio y stock de hoy.
 * - Pendiente propio sin mesa (cliente): «Editar pedido» lo carga en la orden; al confirmar,
 *   POST /pedidos reemplaza ese pendiente (03 §17.3 paso 3).
 */
export default function MiCuenta() {
  const [cambiarPw, setCambiarPw] = useState(false);
  usePageTitle('Mi cuenta');
  const { user } = useAuth();
  const { items: enOrden, agregar, cambiarCantidad, vaciar, abrir } = useCart();
  const toast = useToast();
  const confirm = useConfirm();
  // El cocinero no toma pedidos: no tiene historial (ni se pide)
  const sinPedidos = user?.rolActivo === 'cocinero';
  const { data, loading, error, reload } = useAsync(() => (sinPedidos ? Promise.resolve({ pendientes: [], cobrados: [] }) : Pedidos.mios()), [sinPedidos], { clave: sinPedidos ? 'pedidos:mios:no' : 'pedidos:mios' });
  const [ocupado, setOcupado] = useState(null);

  const pendientes = data?.pendientes ?? [];
  const cobrados = data?.cobrados ?? [];
  useCanal('orders:changed', () => reload());
  usePollingRespaldo(reload, pendientes.length ? 30000 : 0);

  const nombre = [user?.nombre, user?.apellido].filter(Boolean).join(' ') || user?.usuario || 'Mi cuenta';
  const gastado = round2(cobrados.reduce((s, p) => s + num(p.ped_total), 0));
  const esCliente = user?.rolActivo === 'usuario';

  /** Pasa las líneas de un pedido a «Mi Orden» (precio, categoría y stock actuales). */
  const cargarEnOrden = async (ped, editar) => {
    if (enOrden.length) {
      const ok = await confirm({
        title: editar ? 'Editar pedido' : 'Pedir de nuevo',
        message: <>Tu orden actual tiene productos. Se reemplazará con los de este pedido.</>,
        confirmText: 'Reemplazar mi orden',
      });
      if (!ok) return;
    }
    setOcupado(ped.ped_id);
    try {
      const platos = new Map(((await Catalogo.platos()) ?? []).map(normalizarPlato).map((p) => [p.id, p]));
      // Se juntan las líneas iguales para fijar la cantidad una sola vez
      const lineas = new Map();
      const faltan = [];
      for (const it of ped.items ?? []) {
        const p = platos.get(it.plat_id);
        if (!p || p.agotado) { faltan.push(it.plat_nombre); continue; }
        const exclusiones = (it.exclusiones ?? []).map((e) => ({ id: e.id ?? e.ing_id, nombre: e.nombre ?? e.ing_nombre }));
        const opciones = opcionesDe(it);
        const llevar = !!it.para_llevar && !ped.es_para_llevar;
        const id = lineIdDe(p.id, exclusiones, llevar, opciones);
        const prev = lineas.get(id);
        lineas.set(id, { p, exclusiones, opciones, llevar, cantidad: (prev?.cantidad ?? 0) + num(it.cantidad) });
      }
      if (!lineas.size) {
        toast('Ninguno de los platos de ese pedido está disponible hoy.', 'warning');
        return;
      }
      vaciar();
      lineas.forEach((l, id) => {
        agregar(l.p, l.exclusiones, l.llevar, l.opciones);
        const cant = Math.min(l.cantidad, l.p.stock > 0 ? l.p.stock : l.cantidad);
        if (cant > 1) cambiarCantidad(id, cant);
      });
      if (faltan.length) toast(`No están disponibles hoy: ${faltan.join(', ')}.`, 'warning', { duration: 6000 });
      if (editar) toast('Revisa tu orden y confírmala: reemplazará tu pedido pendiente.', 'info', { duration: 6000 });
      abrir();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="cuenta-page">
      <div className="container">
        <header className="cuenta-perfil">
          <span className={`avatar rol-${user?.roles?.[0] ?? user?.rolActivo}`} aria-hidden="true">{initials(nombre)}</span>
          <div className="grow-min">
            <h1>{nombre}</h1>
            <p className="cuenta-sub">
              {/* El cliente entra con su correo; el usuario solo lo usa el personal */}
              {user?.usuario && user?.rolActivo !== 'usuario' && <span>@{user.usuario}</span>}
              {user?.email && <span>{user.email}</span>}
              {user?.telefono && <span>{user.telefono}</span>}
            </p>
            <div className="cuenta-acciones">
              <span className="badge cuenta-rol">{ROL_LABEL[user?.rolActivo] ?? user?.rolActivo}</span>
              <button type="button" className="cuenta-pw-btn" onClick={() => setCambiarPw(true)} aria-haspopup="dialog">
                <KeyRound size={16} aria-hidden="true" /> Cambiar contraseña
              </button>
            </div>
          </div>
          {/* Pedidos y total gastado: solo para clientes (en una cuenta del personal no aportan) */}
          {esCliente && (
            <dl className="cuenta-stats">
              <div className="cuenta-stat"><dt><span>Pedidos</span></dt><dd><strong>{data ? pendientes.length + cobrados.length : '—'}</strong></dd></div>
              <div className="cuenta-stat"><dt><span>Total gastado</span></dt><dd><strong>{data ? dinero(gastado) : '—'}</strong></dd></div>
            </dl>
          )}
        </header>

        {/* El personal ve su asistencia, multas y montos a favor (no su pago) */}
        {!esCliente && <MiTrabajo />}

        {!sinPedidos && (
        <div>
          <div>
            {error ? (
              <ErrorState error={error} onRetry={reload} />
            ) : loading && !data ? (
              <div className="stack" aria-busy="true" aria-label="Cargando tus pedidos">
                {[0, 1, 2].map((i) => <div key={i} className="skeleton cuenta-skel" />)}
              </div>
            ) : !pendientes.length && !cobrados.length ? (
              esCliente ? (
                <EmptyState icon={Receipt} title="Sin pedidos aún" action={<Link to="/" className="btn btn-primary">Ver el menú</Link>}>
                  ¡Haz tu primer pedido y aparecerá aquí!
                </EmptyState>
              ) : (
                <EmptyState icon={Receipt} title="Sin pedidos registrados">Aquí verás los pedidos que registres con tu cuenta.</EmptyState>
              )
            ) : (
              <>
                {pendientes.length > 0 && (
                  <section className="ped-section" aria-labelledby="ped-pend">
                    <h2 id="ped-pend"><span className="ped-dot" aria-hidden="true" /> En proceso ({pendientes.length})</h2>
                    <ul className="ped-list">
                      {pendientes.map((p) => (
                        <PedidoCard key={p.ped_id} ped={p} pendiente ocupado={ocupado === p.ped_id} sinPrecios={!esCliente}
                          puedeEditar={esCliente && p.ped_estado === 'pendiente' && !p.mes_numero}
                          onEditar={(x) => cargarEnOrden(x, true)} />
                      ))}
                    </ul>
                  </section>
                )}
                {cobrados.length > 0 && (
                  <section className="ped-section" aria-labelledby="ped-hist">
                    <h2 id="ped-hist"><span className="ped-dot done" aria-hidden="true" /> {esCliente ? 'Historial de pedidos' : 'Pedidos que registraste'} ({cobrados.length})</h2>
                    <ul className="ped-list">
                      {cobrados.map((p) => (
                        <PedidoCard key={p.ped_id} ped={p} ocupado={ocupado === p.ped_id} onRepetir={(x) => cargarEnOrden(x, false)} sinPrecios={!esCliente} />
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
        )}
        {cambiarPw && <CambiarPassword onClose={() => setCambiarPw(false)} />}
      </div>
    </div>
  );
}
