import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown,
  BookOpen, ChefHat, ClipboardList, Clock, Home, LayoutDashboard, LogIn, LogOut, Mail, MapPin, Menu, Phone, Receipt, Search, ShoppingBag, User, UtensilsCrossed, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AccesoLegacy, useAccesoLink } from './AuthModal';
import { useCart } from '../context/CartContext';
import { primeraRutaAdmin } from '../admin/nav';
import { initials } from '../utils/format';
import { CORREO_NEGOCIO, DIRECCION_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO, RUC_NEGOCIO, TELEFONO_NEGOCIO } from '../utils/negocio';
import { INICIO_POR_ROL, STAFF_PANTALLAS } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import Actividad from './Actividad';
import CartDrawer from './CartDrawer';
import { AsistenciaButton, CambiarRolButtons } from './StaffTools';
import { Drawer, Spinner } from './ui';

/** Logo: la taza del favicon (04 Anexo D). */
export function BrandMark({ size = 20 }) {
  return (
    <span className="brand-mark" aria-hidden="true">
      <img src="/favicon.svg" width={size + 18} height={size + 18} alt="" />
    </span>
  );
}

/** «Sal y Canela» + «Restaurante» */
export function BrandText({ sub = true }) {
  return (
    <span className="brand-text">
      <span>Sal <b>y</b> Canela</span>
      {sub && <small className="brand-sub">Restaurante</small>}
    </span>
  );
}

const NAV = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/menu', label: 'Carta', icon: BookOpen },
  { to: '/contacto', label: 'Contacto', icon: Mail },
];

const STAFF_ICON = { caja: Receipt, mesero: UtensilsCrossed, cocina: ChefHat };

/** Accesos del personal según scope: Caja / Mesero / Cocina / Admin (primera sección del panel que puede ver). */
function useAccesosStaff() {
  const auth = useAuth();
  if (!auth.isStaff) return [];
  const accesos = Object.entries(STAFF_PANTALLAS)
    .filter(([, p]) => p.puede(auth))
    .map(([k, p]) => ({ to: p.to, label: p.label, icon: STAFF_ICON[k] }));
  const admin = primeraRutaAdmin(auth.hasScope);
  if (admin) accesos.push({ to: admin === '/admin' ? '/admin' : admin, label: 'Admin', icon: LayoutDashboard });
  return accesos;
}

/**
 * Menú de cuenta con patrón disclosure: botón con aria-expanded/aria-controls y una lista de
 * enlaces normal, navegable con Tab. Esc cierra y devuelve el foco al botón.
 */
function UserMenu() {
  const { user, isStaff, logout } = useAuth();
  const { pathname } = useLocation();
  // Sin la pantalla en la que ya está (en Mesero no se ofrece «Mesero»)
  const accesos = useAccesosStaff().filter((a) => !(a.to === '/admin' ? pathname.startsWith('/admin') : pathname.startsWith(a.to)));
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const btnRef = useRef(null);
  const panelId = useId();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && !e.target.closest?.('.modal-backdrop') && setOpen(false);
    const esc = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.modal-backdrop')) return;
      setOpen(false);
      btnRef.current?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const nombre = user.nombre || user.usuario || 'Mi cuenta';
  return (
    <div className="dropdown" ref={ref}>
      <button
        ref={btnRef}
        className="user-btn"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Cuenta de ${nombre}`}
      >
        <span className={`avatar rol-${user.roles?.[0] ?? user.rolActivo}`} aria-hidden="true">{initials(nombre)}</span>
        <span className="hide-mobile" style={{ fontWeight: 600 }} aria-hidden="true">{nombre.split(' ')[0]}</span>
        <ChevronDown size={16} className="user-btn__chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="dropdown-menu" id={panelId} onClick={(e) => e.target.closest('a') && setOpen(false)}>
          {/* Sin cabecera con nombre y correo: el nombre ya está en el botón que abre el menú */}
          {/* Cliente en el celular: la navegación del sitio vive aquí (sin «☰» aparte) */}
          {!isStaff && (
            <>
              <div className="dropdown-sec solo-movil" aria-hidden="true">Navegar</div>
              <ul className="dropdown-list solo-movil">
                {NAV.map((n) => (
                  <li key={n.to}><Link to={n.to} aria-current={(n.end ? pathname === n.to : pathname.startsWith(n.to)) ? 'page' : undefined}><n.icon size={18} aria-hidden="true" /> {n.label}</Link></li>
                ))}
              </ul>
              <hr className="solo-movil" aria-hidden="true" />
            </>
          )}
          {accesos.length > 0 && <div className="dropdown-sec" aria-hidden="true">Pantallas</div>}
          <ul className="dropdown-list">
            {accesos.map((a) => (
              // Pantallas del personal (Caja, Mesero, Cocina, panel): en el menú de la cuenta, no en la barra
              <li key={a.to} className="dropdown-staff"><Link to={a.to}><a.icon size={18} aria-hidden="true" /> {a.label === 'Admin' ? 'Panel de administración' : a.label}</Link></li>
            ))}
          </ul>
          {accesos.length > 0 && <hr aria-hidden="true" />}
          <div className="dropdown-sec" aria-hidden="true">Mi cuenta</div>
          <ul className="dropdown-list">
            {/* El cocinero no registra pedidos: su cuenta es solo su perfil */}
            <li><Link to="/mi-cuenta"><ClipboardList size={18} aria-hidden="true" /> {user.rolActivo === 'cocinero' ? 'Mi cuenta' : 'Mi cuenta y mis pedidos'}</Link></li>
          </ul>
          {isStaff && (
            <>
              <AsistenciaButton className="" />
              <CambiarRolButtons className="" onDone={() => setOpen(false)} />
            </>
          )}
          <hr aria-hidden="true" />
          <button type="button" className="dropdown-salir" onClick={() => { setOpen(false); logout(); navigate('/'); }}><LogOut size={18} aria-hidden="true" /> Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}

/** Buscador del header conectado a la carta: escribe ?q= en / o /menu (el atajo «/» lo enfoca). */
function HeaderSearch() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const enCarta = pathname === '/' || pathname === '/menu';
  const [q, setQ] = useState(() => (enCarta ? params.get('q') ?? '' : ''));
  useEffect(() => { if (enCarta) setQ(params.get('q') ?? ''); }, [enCarta, params]);
  const cambiar = (v) => {
    setQ(v);
    if (!enCarta) return;
    const next = new URLSearchParams(params);
    if (v.trim()) next.set('q', v); else next.delete('q');
    setParams(next, { replace: true });
  };
  return (
    <form className="header-search" role="search" onSubmit={(e) => { e.preventDefault(); if (!enCarta) navigate(`/?q=${encodeURIComponent(q.trim())}#menu`); }}>
      <Search size={17} aria-hidden="true" />
      <input id="sb-q" type="search" value={q} onChange={(e) => cambiar(e.target.value)} maxLength={LIMITES.busqueda} placeholder="Buscar platillo o bebida…" aria-label="Buscar en el menú" autoComplete="off" />
    </form>
  );
}

export function Header() {
  const { isAuth, isStaff, user } = useAuth();
  // El logo lleva al inicio solo a clientes y visitantes; el personal vuelve a su pantalla de trabajo
  const inicio = isStaff ? INICIO_POR_ROL[user?.rolActivo] ?? '/mi-cuenta' : '/';
  const { count, abrir } = useCart();
  const accesos = useAccesosStaff();
  const { pathname } = useLocation();
  const [mobile, setMobile] = useState(false);
  const acceso = useAccesoLink('login');
  const registro = useAccesoLink('registro');

  useEffect(() => { setMobile(false); }, [pathname]);

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link to={inicio} className="brand" aria-label={isStaff ? 'Sal y Canela, ir a mi pantalla' : 'Sal y Canela, ir al inicio'}>
          <BrandMark />
          <BrandText />
        </Link>
        {/* Inicio · Carta · Contacto son para clientes y visitantes; el personal solo ve el logo */}
        {!isStaff && (
          <nav className="main-nav" aria-label="Principal">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        )}
        {/* El buscador de la carta es para clientes (y visitantes); el personal usa el de cada pantalla */}
        {/* En Iniciar sesión / Registrarse no hace falta (vuelve al ir al inicio o a la carta) */}
        {!isStaff && !/^\/(login|registro)/.test(pathname) && <HeaderSearch />}
        <div className="header-actions">
          {/* «Mi Orden»: clientes y visitantes siempre; el personal solo en Mesero (en Caja/Cocina no arma pedidos) */}
          {(!isStaff || pathname.startsWith('/mesero')) && (
          <button type="button" className="cart-btn" onClick={abrir} aria-label={`Mi Orden (${count} ${count === 1 ? 'producto' : 'productos'})`} aria-haspopup="dialog">
            <ShoppingBag size={18} aria-hidden="true" />
            <span className="hide-xs">Mi Orden</span>
            <span className="fav-count" aria-hidden="true">{count}</span>
          </button>
          )}
          {isAuth ? (
            <UserMenu />
          ) : (
            <Link {...acceso} className="staff-link" aria-label="Iniciar sesión">
              <LogIn size={16} aria-hidden="true" /> <span className="hide-xs">Ingresar</span>
            </Link>
          )}
          {/* Con sesión (cliente o personal) todo está en el menú de usuario: el «☰» queda solo para visitantes */}
          {!isAuth && (
          <button className="icon-btn menu-toggle" onClick={() => setMobile(true)} aria-label="Abrir menú" aria-expanded={mobile} aria-controls="menu-movil" aria-haspopup="dialog">
            <Menu size={22} aria-hidden="true" />
          </button>
          )}
        </div>
      </div>
      <Drawer open={mobile} onClose={() => setMobile(false)} label="Menú" id="menu-movil" className="mobile-nav">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <span className="brand"><BrandMark /> <BrandText /></span>
          <button className="icon-btn" onClick={() => setMobile(false)} aria-label="Cerrar menú"><X size={22} aria-hidden="true" /></button>
        </div>
        <nav aria-label="Menú móvil" className="mobile-nav-links">
          {!isStaff && NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="nav-link"><n.icon size={20} aria-hidden="true" /> {n.label}</NavLink>
          ))}
          {isAuth && <NavLink to="/mi-cuenta" className="nav-link"><User size={20} aria-hidden="true" /> Mi cuenta y mis pedidos</NavLink>}
          {accesos.length > 0 && (
            <>
              <hr className="mobile-nav-sep" aria-hidden="true" />
              <span className="mobile-nav-label">Personal</span>
              {accesos.map((a) => (
                <NavLink key={a.to} to={a.to} end={a.to === '/admin'} className="nav-link"><a.icon size={20} aria-hidden="true" /> {a.label === 'Admin' ? 'Panel de administración' : a.label}</NavLink>
              ))}
            </>
          )}
          {isStaff && (
            <>
              <hr className="mobile-nav-sep" aria-hidden="true" />
              <AsistenciaButton className="btn btn-block" />
              <CambiarRolButtons className="btn btn-block" onDone={() => setMobile(false)} />
            </>
          )}
          {!isAuth && (
            <>
              <hr className="mobile-nav-sep" aria-hidden="true" />
              <Link {...acceso} className="nav-link" onClick={() => setMobile(false)}><LogIn size={20} aria-hidden="true" /> Iniciar sesión</Link>
              <Link {...registro} className="nav-link" onClick={() => setMobile(false)}><User size={20} aria-hidden="true" /> Crear cuenta</Link>
            </>
          )}
        </nav>
      </Drawer>
    </header>
  );
}

export function Footer() {
  const { isStaff, user } = useAuth();
  // El personal no usa Inicio ni la Carta: su logo y sus enlaces van a su pantalla
  const inicio = isStaff ? INICIO_POR_ROL[user?.rolActivo] ?? '/mi-cuenta' : '/';
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-marca">
            <Link to={inicio} className="brand"><BrandMark /> <BrandText /></Link>
            <p>{LEMA_NEGOCIO}</p>
          </div>
          {!isStaff && (
            <nav className="footer-col footer-col--menu" aria-label="Menú del sitio">
              <h2>Menú</h2>
              <ul>
                <li><Link to="/">Inicio</Link></li>
                <li><Link to="/menu">Carta</Link></li>
              </ul>
            </nav>
          )}
          <div className="footer-col footer-col--contacto">
            <h2>Contacto</h2>
            <ul className="footer-contacto">
              <li><MapPin size={16} aria-hidden="true" /> <span>{DIRECCION_NEGOCIO}</span></li>
              <li><Phone size={16} aria-hidden="true" /> <a href={`tel:${TELEFONO_NEGOCIO.replace(/s/g, '')}`}>{TELEFONO_NEGOCIO}</a></li>
              <li><Mail size={16} aria-hidden="true" /> <a href={`mailto:${CORREO_NEGOCIO}`}>{CORREO_NEGOCIO}</a></li>
              <li><Clock size={16} aria-hidden="true" /> <span>{HORARIO_NEGOCIO}</span></li>
            </ul>
          </div>
          <nav className="footer-col footer-col--legal" aria-label="Legal">
            <h2>Legal</h2>
            <ul>
              <li><Link to="/privacidad">Política de privacidad</Link></li>
              {!isStaff && <li><Link to="/contacto">Escríbenos</Link></li>}
            </ul>
          </nav>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Sal y Canela · RUC {RUC_NEGOCIO}</span>
          <span>Quito, Ecuador</span>
        </div>
      </div>
    </footer>
  );
}

/** Pantallas operativas: sin pie de página para aprovechar el alto en el celular. */
const SIN_FOOTER = /^\/(caja|mesero|cocina|login|registro)(\/|$)/;

export default function PublicLayout() {
  const { pathname, hash, key } = useLocation();
  const mainRef = useRef(null);
  const first = useRef(true);
  // Al navegar: arriba del todo y foco en <main> para que el lector anuncie la vista nueva.
  // En la carga inicial no se mueve el foco (el navegador ya empieza en el documento).
  // Con #ancla (p. ej. /#menu-del-dia o /?q=…#menu) React Router no desplaza: se busca el id
  // tras pintar y se reintenta mientras llega (el Menú del día aparece después de su carga).
  // `key` cambia en cada navegación, así funciona también si ya se está en «/».
  useEffect(() => {
    const inicial = first.current;
    first.current = false;
    if (!inicial) mainRef.current?.focus({ preventScroll: true });
    if (!hash) {
      window.scrollTo(0, 0);
      return undefined;
    }
    const id = decodeURIComponent(hash.slice(1));
    let intentos = 0;
    let t;
    const ir = () => document.getElementById(id)?.scrollIntoView({ block: 'start' });
    const buscar = () => {
      if (document.getElementById(id)) {
        ir();
        t = setTimeout(ir, 600); // una vez más, por si el contenido de arriba terminó de cargar
        return;
      }
      if (++intentos < 50) t = setTimeout(buscar, 100);
    };
    // Si la persona empieza a desplazarse, no se le vuelve a mover la vista
    const cancelar = () => clearTimeout(t);
    const opts = { passive: true };
    window.addEventListener('wheel', cancelar, opts);
    window.addEventListener('touchstart', cancelar, opts);
    window.addEventListener('keydown', cancelar);
    buscar();
    return () => {
      clearTimeout(t);
      window.removeEventListener('wheel', cancelar, opts);
      window.removeEventListener('touchstart', cancelar, opts);
      window.removeEventListener('keydown', cancelar);
    };
  }, [pathname, hash, key]);
  return (
    <div className="site-shell">
      <a href="#main" className="skip-link">Saltar al contenido</a>
      <Header />
      <Actividad />
      <main ref={mainRef} id="main" tabIndex={-1} className="site-main">
        {/* Suspense aquí: al cargar una página diferida, cabecera y pie siguen visibles */}
        <Suspense fallback={<div className="container" style={{ padding: '60px 0', textAlign: 'center' }}><Spinner label="Cargando…" /></div>}>
          <Outlet />
        </Suspense>
      </main>
      {!SIN_FOOTER.test(pathname) && <Footer />}
      <CartDrawer />
      <AccesoLegacy />
    </div>
  );
}
