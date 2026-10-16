import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import '../styles/admin.css';
import { ExternalLink, Home, KeyRound, LogOut, Menu, X } from 'lucide-react';
import { Auth, Catalogo, Mensajes, Pedidos } from '../api/client';
import { Field, Modal, RequiredLegend, Spinner, useFocusTrap } from '../components/ui';
import { AsistenciaButton, CambiarRolButtons } from '../components/StaffTools';
import { LIMITES, password, PASSWORD_MIN } from '../utils/validation';
import { ROL_LABEL, useAuth } from '../context/AuthContext';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { initials } from '../utils/format';
import { STOCK_BAJO } from '../utils/negocio';
import { SCOPES } from '../utils/scopes';
import { NAV, itemDeRuta, navVisible } from './nav';

export { NAV };

const AdminCtx = createContext({ counts: {}, refreshCounts: () => {} });
/** { counts: { pendientes, unread, stockBajo }, refreshCounts() } */
export const useAdmin = () => useContext(AdminCtx);

function ChangePasswordModal({ onClose }) {
  const toast = useToast();
  const [f, setF] = useState({ actual: '', nueva: '' });
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!f.actual) errs.actual = 'Ingresa tu contraseña actual';
    const e2 = password(f.nueva);
    if (e2) errs.nueva = e2;
    else if (f.nueva === f.actual) errs.nueva = 'La nueva contraseña debe ser distinta de la actual';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await Auth.changePassword(f.actual, f.nueva);
      toast('Contraseña actualizada. Tus otras sesiones se cerraron.', 'success');
      onClose();
    } catch (e2) {
      setErr({ actual: e2.message });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Cambiar contraseña" footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" form="pw-form" disabled={saving}>{saving && <Spinner />} Guardar</button></>}>
      <form id="pw-form" onSubmit={submit} className="stack" noValidate>
        <RequiredLegend />
        <Field label="Contraseña actual" required error={err.actual}>{(p) => <input {...p} type="password" className="input" autoComplete="current-password" maxLength={200} value={f.actual} onChange={(e) => setF({ ...f, actual: e.target.value })} />}</Field>
        <Field label="Nueva contraseña" required error={err.nueva} hint={`Mínimo ${PASSWORD_MIN} caracteres, con letras y números`}>{(p) => <input {...p} type="password" className="input" autoComplete="new-password" maxLength={LIMITES.password} value={f.nueva} onChange={(e) => setF({ ...f, nueva: e.target.value })} />}</Field>
      </form>
    </Modal>
  );
}

export default function AdminLayout() {
  const { user, hasScope, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [counts, setCounts] = useState({ pendientes: 0, unread: 0, stockBajo: 0 });

  /** Contadores del sidebar: cada uno solo si el usuario tiene el scope de su fuente (02 §20.3). */
  const refreshCounts = useCallback(() => {
    if (hasScope(SCOPES.PEDIDOS_LEER)) Pedidos.activos().then((r) => setCounts((c) => ({ ...c, pendientes: r?.length ?? 0 }))).catch(() => {});
    if (hasScope(SCOPES.MENSAJES_LEER)) Mensajes.noLeidos().then((r) => setCounts((c) => ({ ...c, unread: r?.count ?? 0 }))).catch(() => {});
    if (hasScope(SCOPES.CATALOGO_ESCRIBIR)) {
      Catalogo.platos(true)
        .then((r) => setCounts((c) => ({ ...c, stockBajo: (r ?? []).filter((p) => p.plat_activo !== false && p.disponible && Number(p.stock) <= STOCK_BAJO).length })))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Al montar, cada 30 s y al recibir cambios por WebSocket
  useEffect(() => {
    refreshCounts();
    const t = setInterval(() => document.visibilityState !== 'hidden' && refreshCounts(), 30_000);
    return () => clearInterval(t);
  }, [refreshCounts]);
  useCanal('orders:changed', refreshCounts);
  useCanal('stock:changed', refreshCounts);
  useCanal('products:changed', refreshCounts);

  // Al cambiar de módulo: cerrar menú móvil y volver arriba (el contenido tiene scroll propio)
  useEffect(() => {
    setOpen(false);
    const c = document.querySelector('.adm-content');
    if (c) { c.scrollTop = 0; c.focus({ preventScroll: true }); }
  }, [pathname]);
  // Menú móvil: el foco queda DENTRO del menú; Esc o el velo lo cierran y el foco vuelve al botón
  const toggleRef = useRef(null);
  const sidebarRef = useRef(null);
  const cerrarMenu = useCallback(() => setOpen(false), []);
  useFocusTrap(sidebarRef, open, cerrarMenu);
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => (document.querySelector('#adm-sidebar .adm-nav-item.active') ?? document.querySelector('#adm-sidebar .adm-nav-item'))?.focus(), 40);
    return () => clearTimeout(t);
  }, [open]);

  const nav = navVisible(hasScope);
  const current = itemDeRuta(pathname) ?? NAV[0].items[0];
  const rolLabel = ROL_LABEL[user.rolActivo] ?? user.rolActivo;
  const rolColor = user.roles?.[0] ?? user.rolActivo;

  useEffect(() => {
    document.title = `${current.titulo ?? current.label} · Panel Sal y Canela`;
  }, [current]);

  return (
    <AdminCtx.Provider value={{ counts, refreshCounts }}>
      <a href="#adm-content" className="skip-link">Saltar al contenido</a>
      <div className="adm-layout">
        <aside
          ref={sidebarRef}
          className={`adm-sidebar ${open ? 'open' : ''}`}
          id="adm-sidebar"
          aria-label="Navegación del panel"
          {...(open ? { role: 'dialog', 'aria-modal': 'true' } : {})}
        >
          <button type="button" className="icon-btn adm-close" onClick={cerrarMenu} aria-label="Cerrar menú"><X size={20} aria-hidden="true" /></button>
          <Link to="/admin" className="adm-brand">
            <span className="brand-mark" aria-hidden="true"><img src="/favicon.svg" width="38" height="38" alt="" /></span>
            <span>
              <span className="adm-brand-name">Sal y Canela</span>
              <span className="adm-brand-sub">Panel {rolLabel}</span>
            </span>
          </Link>
          <nav className="adm-nav" aria-label="Módulos del panel">
            {nav.map((g) => (
              <div key={g.group} className="adm-nav-group">
                <span className="adm-nav-label">{g.group}</span>
                {g.items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `adm-nav-item ${isActive ? 'active' : ''}`}>
                    <i.icon size={18} aria-hidden="true" />
                    {i.label}
                    {i.badge && counts[i.badge] > 0 && (
                      <span className="adm-nav-badge" aria-label={`${counts[i.badge]} ${i.badge === 'unread' ? 'sin leer' : i.badge === 'stockBajo' ? 'con stock bajo' : 'pendientes'}`}>{counts[i.badge]}</span>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="adm-sidebar-foot">
            <div className="adm-user">
              <span className={`avatar rol-${rolColor}`} aria-hidden="true">{initials(user.nombre)}</span>
              <div style={{ minWidth: 0 }}>
                <span className="adm-user-name">{user.nombre}</span>
                <span className="adm-user-rol">{rolLabel}</span>
              </div>
              <button className="icon-btn" onClick={() => setPwOpen(true)} aria-label="Cambiar contraseña" data-tip="Cambiar contraseña"><KeyRound size={16} /></button>
            </div>
            <div className="adm-side-links">
              {/* En el celular el topbar no tiene espacio: asistencia y cambio de modo van aquí */}
              <div className="adm-side-staff">
                <AsistenciaButton className="adm-side-btn" />
                <CambiarRolButtons className="adm-side-btn" />
              </div>
              <Link to="/" className="adm-side-btn"><Home size={16} aria-hidden="true" /> Ir al sitio (Inicio)</Link>
              <button className="adm-side-btn logout" onClick={() => { logout(); navigate('/'); }}><LogOut size={16} aria-hidden="true" /> Cerrar sesión</button>
            </div>
          </div>
        </aside>
        {/* Velo: control real de cierre, fuera del orden de Tab (con teclado se cierra con Esc) */}
        <button type="button" className={`adm-overlay ${open ? 'open' : ''}`} onClick={cerrarMenu} aria-label="Cerrar menú" tabIndex={-1} />

        <div className="adm-main">
          <header className="adm-topbar">
            <button ref={toggleRef} className="icon-btn adm-menu-toggle" onClick={() => setOpen(true)} aria-label="Abrir menú" aria-expanded={open} aria-controls="adm-sidebar">
              <Menu size={22} aria-hidden="true" />
            </button>
            {/* Título completo como en el panel estático (_MOD_TITLES); la barra lateral usa el nombre corto */}
            <h1>{current.titulo ?? current.label}</h1>
            <div className="adm-topbar-right">
              <AsistenciaButton className="btn btn-sm hide-mobile" />
              <CambiarRolButtons className="btn btn-sm hide-mobile" />
              <span className="muted small hide-mobile">Atajo <span className="kbd">/</span> buscar</span>
              <span className="adm-topbar-user hide-mobile">{user.nombre.split(' ')[0]} · {rolLabel}</span>
              <Link to="/" className="icon-btn" aria-label="Ir al sitio público" data-tip="Ver sitio"><ExternalLink size={19} /></Link>
            </div>
          </header>
          <main className="adm-content" id="adm-content" tabIndex={-1}>
            <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}><Spinner label="Cargando…" /></div>}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </AdminCtx.Provider>
  );
}
