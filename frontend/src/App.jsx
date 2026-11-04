import { Component, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import PublicLayout from './components/PublicLayout';
import { RequireAuth, RequireScope } from './components/Guards';
import { precalentar } from './components/ui';
import PantallaCarga from './components/PantallaCarga';
import CierrePorInactividad from './components/CierrePorInactividad';
import CambioPasswordObligatorio from './components/CambioPasswordObligatorio';
import AvisosPersonal from './components/AvisosPersonal';
import { Catalogo, Pedidos } from './api/client';
import { useAuth } from './context/AuthContext';
import { NAV, primeraRutaAdmin, puedeVer } from './admin/nav';
import { lazyRecarga } from './utils/lazyRecarga';
import { enReposo, precargarRuta } from './utils/precarga';
import { INICIO_POR_ROL, SCOPES, STAFF_PANTALLAS } from './utils/scopes';
import Home from './pages/Home';
import { NotFound } from './pages/MiscPages';

// Páginas públicas que no son la portada: se descargan al visitarlas
const Menu = lazyRecarga(() => import('./pages/Menu'));
const Contacto = lazyRecarga(() => import('./pages/Contacto'));
const Privacidad = lazyRecarga(() => import('./pages/Privacidad'));
const MiCuenta = lazyRecarga(() => import('./pages/MiCuenta'));
const Acceso = lazyRecarga(() => import('./pages/Acceso'));
const PantallaMenu = lazyRecarga(() => import('./pages/PantallaMenu'));
const PoncheSuizo = lazyRecarga(() => import('./pages/PoncheSuizo'));

// Pantallas operativas del personal (con el header público, sin footer)
const Caja = lazyRecarga(() => import('./pages/Caja'));
const Mesero = lazyRecarga(() => import('./pages/Mesero'));
const Cocina = lazyRecarga(() => import('./pages/Cocina'));

// El panel admin se carga bajo demanda: los clientes no descargan su código
const AdminLayout = lazyRecarga(() => import('./admin/AdminLayout'));
const Dashboard = lazyRecarga(() => import('./admin/Dashboard'));
/** Módulos del panel por ruta del NAV (admin/nav.js). El guard de cada uno es el scope de su ítem. */
const MODULOS = {
  '/admin/productos': lazyRecarga(() => import('./admin/ProductosAdmin')),
  '/admin/pedidos': lazyRecarga(() => import('./admin/PedidosAdmin')),
  '/admin/stock': lazyRecarga(() => import('./admin/StockAdmin')),
  '/admin/menu-dia': lazyRecarga(() => import('./admin/MenuDiaAdmin')),
  '/admin/recetas': lazyRecarga(() => import('./admin/RecetasAdmin')),
  '/admin/empleados': lazyRecarga(() => import('./admin/EmpleadosAdmin')),
  '/admin/clientes': lazyRecarga(() => import('./admin/ClientesAdmin')),
  '/admin/rrhh': lazyRecarga(() => import('./admin/RrhhAdmin')),
  '/admin/reportes': lazyRecarga(() => import('./admin/ReportesAdmin')),
  '/admin/consultas': lazyRecarga(() => import('./admin/ConsultasAdmin')),
  '/admin/gastos': lazyRecarga(() => import('./admin/GastosAdmin')),
  '/admin/mensajes': lazyRecarga(() => import('./admin/MensajesAdmin')),
};
const ITEMS = NAV.flatMap((g) => g.items).filter((i) => MODULOS[i.to]);

/** Atajo "/" para enfocar el buscador de la página (flexibilidad y eficiencia de uso). */
/** Cada página dice cuál es su dirección canónica (SEO): antes todas decían ser el inicio. */
function useCanonical() {
  const { pathname } = useLocation();
  useEffect(() => {
    const link = document.querySelector('link[rel="canonical"]');
    if (link) link.href = `https://salycanela.lat${pathname === '/' ? '/' : pathname.replace(/\/+$/, '')}`;
  }, [pathname]);
}

function useSearchShortcut() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      const target = document.querySelector('[data-shortcut-search]') ?? document.querySelector('#sb-q');
      if (target) { e.preventDefault(); target.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** Si una página falla al cargar o al dibujarse, se muestra un aviso con «Recargar» en vez de una pantalla en blanco. */
class ErrorPagina extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: '80px 16px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.5rem' }}>No pudimos mostrar esta página</h1>
        <p className="muted">Puede que haya una versión nueva del sitio o que se haya perdido la conexión.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    );
  }
}

const Loading = () => <PantallaCarga titulo="Cargando" />;

/**
 * /admin: el Dashboard es solo del administrador (admin:full). Los demás roles van a la primera
 * sección del panel que pueden ver o, si no tienen ninguna, a su pantalla de inicio (02 §20.2).
 */
function AdminInicio() {
  const { user, hasScope } = useAuth();
  if (hasScope(SCOPES.ADMIN)) return <Dashboard />;
  return <Navigate to={primeraRutaAdmin(hasScope) ?? INICIO_POR_ROL[user?.rolActivo] ?? '/'} replace />;
}

/**
 * Páginas del sitio para clientes (inicio, carta, contacto): el personal no entra, va a su pantalla.
 * (Privacidad, Mi cuenta y el acceso siguen abiertos para todos.)
 */
function SoloClientes({ children }) {
  const { user, isStaff } = useAuth();
  if (isStaff) return <Navigate to={INICIO_POR_ROL[user?.rolActivo] ?? '/mi-cuenta'} replace />;
  return children;
}

/** Guard de una pantalla operativa (Caja / Mesero / Cocina) según STAFF_PANTALLAS. */
const Staff = ({ pantalla, children }) => (
  <RequireAuth staff>
    <RequireScope puede={STAFF_PANTALLAS[pantalla].puede}>{children}</RequireScope>
  </RequireAuth>
);

/** Con sesión de personal: precarga en reposo el código de sus pantallas (Caja/Mesero/Cocina y panel). */
function usePrecargaPorRol() {
  const { user, hasScope } = useAuth();
  useEffect(() => {
    if (!user) return;
    enReposo(() => {
      const pantallas = Object.entries(STAFF_PANTALLAS).filter(([, p]) => p.puede({ hasScope, user }));
      pantallas.forEach(([, p]) => precargarRuta(p.to));
      // Datos que comparten Caja/Mesero/Cocina: la primera visita a cada una ya los tiene
      if (pantallas.length) precalentar('pedidos:activos', [], () => Pedidos.activos());
      if (pantallas.some(([k]) => k === 'mesero')) {
        precalentar('platos:carta', [], () => Catalogo.platos());
        precalentar('mesas:ocupadas', [], () => Catalogo.mesasOcupadas());
      }
      if (hasScope(SCOPES.ADMIN)) NAV.flatMap((g) => g.items ?? [g]).filter((i) => i?.to && puedeVer(i, hasScope)).forEach((i) => precargarRuta(i.to));
      if (!hasScope(SCOPES.ADMIN)) precargarRuta('/mi-cuenta');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.rolActivo]);
}

export default function App() {
  useSearchShortcut();
  useCanonical();
  usePrecargaPorRol();
  return (
    <ErrorPagina>
      <CierrePorInactividad />
      <CambioPasswordObligatorio />
      <AvisosPersonal />
      <Suspense fallback={<Loading />}>
        <Routes>
          {/* Pantalla de TV del local: sin header ni footer */}
          <Route path="pantalla-menu" element={<PantallaMenu />} />
          {/* Landing de la colaboración Ponche Suizo × Sal y Canela: página aparte, sin header ni footer */}
          <Route path="ponche-suizo" element={<PoncheSuizo />} />
          <Route path="ponche" element={<Navigate to="/ponche-suizo" replace />} />

          <Route element={<PublicLayout />}>
            <Route index element={<SoloClientes><Home /></SoloClientes>} />
            <Route path="menu" element={<SoloClientes><Menu /></SoloClientes>} />
            <Route path="contacto" element={<SoloClientes><Contacto /></SoloClientes>} />
            <Route path="privacidad" element={<Privacidad />} />
            {/* Ingreso y registro: página aparte con la estructura de DescubreEC (pages/Acceso.jsx) */}
            <Route path="login" element={<Acceso tab="login" />} />
            <Route path="registro" element={<Acceso tab="registro" />} />
            <Route path="mi-cuenta" element={<RequireAuth><MiCuenta /></RequireAuth>} />

            <Route path="caja" element={<Staff pantalla="caja"><Caja /></Staff>} />
            <Route path="mesero" element={<Staff pantalla="mesero"><Mesero /></Staff>} />
            <Route path="cocina" element={<Staff pantalla="cocina"><Cocina /></Staff>} />

            {/* Compatibilidad con rutas de otras versiones */}
            <Route path="ingresar" element={<Navigate to="/login" replace />} />
            <Route path="mis-pedidos" element={<Navigate to="/mi-cuenta" replace />} />
            <Route path="perfil" element={<Navigate to="/mi-cuenta" replace />} />
            <Route path="admin/caja" element={<Navigate to="/caja" replace />} />
            <Route path="admin/mesero" element={<Navigate to="/mesero" replace />} />
            <Route path="admin/cocina" element={<Navigate to="/cocina" replace />} />

            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="admin" element={<RequireAuth staff><AdminLayout /></RequireAuth>}>
            <Route index element={<AdminInicio />} />
            {ITEMS.map((i) => {
              const Modulo = MODULOS[i.to];
              return (
                <Route
                  key={i.to}
                  path={i.to.replace('/admin/', '')}
                  element={<RequireScope puede={({ hasScope }) => puedeVer(i, hasScope)}><Modulo /></RequireScope>}
                />
              );
            })}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorPagina>
  );
}
