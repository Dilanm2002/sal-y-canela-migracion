import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, CalendarDays, ClipboardList, DollarSign, Mail, Package, Plus, Receipt, UtensilsCrossed, Wallet,
} from 'lucide-react';
import { Caja, MenuDia, Platos, Reportes } from '../api/client';
import { ErrorState, useAsync } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCanal } from '../context/RealtimeContext';
import { addDays, fmtDate, fmtDateLong, fmtMoney, horaEc, num, todayEc } from '../utils/format';
import { useAdmin } from './AdminLayout';
import { Kpi } from './kit';
import { ChartCard, ColumnChart } from './charts';
import { CAMPOS_MENU, valorMenu } from './negocio/menuDia';
import './negocio/negocio.css';

function Acceso({ to, icon: Icon, titulo, sub }) {
  return (
    <Link to={to} className="adm-quick-card">
      <span className="adm-quick-icon"><Icon size={20} aria-hidden="true" /></span>
      <strong>{titulo}</strong>
      <span className="aq-sub">{sub}</span>
    </Link>
  );
}

const fechaDe = (f) => String(f ?? '').slice(0, 10);
const etiquetaDia = (iso) => fmtDate(iso, { weekday: 'short', day: 'numeric' });

export default function Dashboard() {
  const { user } = useAuth();
  const { counts } = useAdmin();
  const hoy = todayEc();
  const desde = addDays(hoy, -6);

  // Cargas independientes: si una falla, el resto del panel sigue visible.
  const semana = useAsync(() => Reportes.dashboard(desde, hoy), [desde, hoy], { clave: 'dash:semana' });
  // Ventas de hoy desde el resumen de caja (v_resultado_diario duplica las facturas con pago mixto, ver 05).
  const caja = useAsync(() => Caja.resumen(hoy).catch(() => null), [hoy], { clave: 'caja:resumen' });
  const platos = useAsync(() => Platos.list(), [], { clave: 'platos:carta' });
  const menu = useAsync(() => MenuDia.dia(hoy), [hoy], { clave: 'menudia:dia' });

  useCanal('orders:changed', () => { semana.reload(); caja.reload(); });
  useCanal('expenses:changed', () => { semana.reload(); caja.reload(); });
  useCanal('products:changed', () => platos.reload());
  useCanal('menu:changed', () => menu.reload());

  /** Últimos 7 días completos (los días sin ventas van en cero). */
  const dias = useMemo(() => {
    const filas = Array.isArray(semana.data) ? semana.data : [];
    const porFecha = new Map(filas.map((f) => [fechaDe(f.fecha), f]));
    return Array.from({ length: 7 }, (_, i) => {
      const fecha = addDays(desde, i);
      const f = porFecha.get(fecha);
      return {
        fecha,
        label: etiquetaDia(fecha),
        facturas: num(f?.num_facturas),
        ventas: num(f?.ventas),
        gastos: num(f?.gastos),
        neto: num(f?.neto),
      };
    });
  }, [semana.data, desde]);

  const filaHoy = dias[dias.length - 1];
  const ventasHoy = caja.data?.ventas ? num(caja.data.ventas.total) : filaHoy.ventas;
  const facturasHoy = caja.data?.ventas ? num(caja.data.ventas.num_facturas) : filaHoy.facturas;
  const totalSemana = dias.reduce((s, d) => s + d.ventas, 0);
  const netoSemana = dias.reduce((s, d) => s + d.neto, 0);

  const hora = Number(horaEc().slice(0, 2)); // hora de America/Guayaquil, como la fecha del encabezado
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  const nombre = user?.nombre?.split(' ')[0] || 'Admin';
  const cargandoVentas = semana.loading && caja.loading;

  return (
    <>
      <div className="adm-welcome">
        <div>
          <h2>{saludo}, {nombre}</h2>
          <p>Aquí tienes el resumen de tu negocio hoy.</p>
        </div>
        <span className="adm-welcome-badge">{fmtDateLong(hoy)}</span>
      </div>

      <div className="adm-kpi-grid" aria-busy={cargandoVentas}>
        <Kpi icon={DollarSign} tone="brand" loading={cargandoVentas} value={fmtMoney(ventasHoy)} label={`Ventas de hoy · ${facturasHoy} ${facturasHoy === 1 ? 'factura' : 'facturas'}`} to="/admin/reportes" />
        <Kpi icon={ClipboardList} tone="warn" value={counts.pendientes ?? 0} label="Pedidos pendientes" to="/admin/pedidos" />
        <Kpi icon={UtensilsCrossed} tone="ok" loading={platos.loading} value={platos.error ? '—' : (platos.data?.length ?? 0)} label="Productos activos" to="/admin/productos" />
        <Kpi icon={AlertTriangle} tone="cta" value={counts.stockBajo ?? 0} label="Platos con stock bajo" to="/admin/stock" />
        <Kpi icon={Mail} tone="info" value={counts.unread ?? 0} label="Mensajes sin leer" to="/admin/mensajes" />
      </div>

      <h2 className="adm-section-title">Accesos rápidos</h2>
      <div className="adm-quick-grid">
        <Acceso to="/admin/productos?nuevo=1" icon={Plus} titulo="Nuevo plato" sub="Agregar un plato al catálogo" />
        <Acceso to="/admin/menu-dia" icon={CalendarDays} titulo="Menú del Día" sub="Sopa, plato fuerte, ensalada y jugo" />
        <Acceso to="/admin/stock" icon={Package} titulo="Stock" sub="Ajustar existencias y disponibilidad" />
        <Acceso to="/caja" icon={Wallet} titulo="Caja" sub="Cobrar pedidos y cerrar caja" />
        <Acceso to="/admin/gastos" icon={Receipt} titulo="Gastos" sub="Registrar gastos del día" />
        <Acceso to="/admin/reportes" icon={BarChart3} titulo="Reportes" sub="Ventas, utilidad y Excel" />
      </div>

      <div className="adm-two">
        {semana.error ? (
          <section className="card"><ErrorState error={semana.error} onRetry={semana.reload} /></section>
        ) : (
          <ChartCard
            title="Ventas de los últimos 7 días"
            subtitle={semana.loading ? 'Cargando…' : `Total ${fmtMoney(totalSemana)} · Neto (ventas − gastos) ${fmtMoney(netoSemana)}`}
            table={!semana.loading && {
              columns: [
                { key: 'label', label: 'Día' },
                { key: 'facturas', label: 'Facturas', num: true },
                { key: 'ventas', label: 'Ventas', num: true, fmt: (v) => fmtMoney(v) },
                { key: 'gastos', label: 'Gastos', num: true, fmt: (v) => fmtMoney(v) },
                { key: 'neto', label: 'Neto', num: true, fmt: (v) => fmtMoney(v) },
              ],
              rows: dias,
            }}
          >
            {semana.loading ? <div className="skeleton" style={{ height: 260 }} /> : (
              <ColumnChart
                data={dias}
                dataKey="ventas"
                name="Ventas"
                fmt={(v) => fmtMoney(v, { compact: true })}
                highlightLast
                extra={(row) => (
                  <div className="muted" style={{ marginTop: 2 }}>
                    {row.facturas} {row.facturas === 1 ? 'factura' : 'facturas'} · Neto {fmtMoney(row.neto)}
                  </div>
                )}
              />
            )}
          </ChartCard>
        )}

        <section className="card" aria-labelledby="menu-hoy-title">
          <div className="row-between" style={{ padding: '18px 18px 12px' }}>
            <h3 id="menu-hoy-title" style={{ margin: 0, fontSize: '0.98rem' }}>
              Menú de hoy
            </h3>
            <Link to="/admin/menu-dia" className="small">Editar</Link>
          </div>
          {menu.error ? (
            <ErrorState error={menu.error} onRetry={menu.reload} />
          ) : menu.loading ? (
            <div className="sc-menu-hoy" aria-busy="true">
              {CAMPOS_MENU.map((c) => <div key={c.key} className="skeleton" style={{ height: 70, borderRadius: 14 }} />)}
            </div>
          ) : (
            <>
              <ul className="sc-menu-hoy" style={{ listStyle: 'none', margin: 0 }}>
                {CAMPOS_MENU.map(({ key, col, label, icon: Icon }) => {
                  const v = valorMenu(menu.data, col);
                  return (
                    <li key={key} className="sc-menu-item">
                      <span className="sc-mi-icon"><Icon size={20} aria-hidden="true" /></span>
                      <span style={{ minWidth: 0 }}>
                        <span className="sc-mi-lbl">{label}</span>
                        <span className={`sc-mi-val ${v ? '' : 'vacio'}`}>{v || 'Sin definir'}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {!menu.data && (
                <p className="muted small" style={{ margin: '0 18px 18px' }}>
                  Aún no se ha registrado el menú de hoy. <Link to="/admin/menu-dia">Definirlo ahora</Link>.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
