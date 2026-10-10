import { useEffect, useState } from 'react';
import { ClipboardList, Mail, DollarSign, UtensilsCrossed } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../stores/auth.store';
import { ui, money, fecha } from './ui';

interface FilaDashboard {
  fecha: string;
  num_facturas: number;
  ventas: string;
  gastos: string;
  neto: string;
}

interface Pedido {
  ped_id: string;
}

interface Plato {
  plat_id: string;
}

function hoyISO() {
  return new Date().toISOString().slice(0, 10);
}

function haceDiasISO(dias: number) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}

export function Dashboard() {
  const { user } = useAuth();
  const [filas, setFilas] = useState<FilaDashboard[]>([]);
  const [pedidosActivos, setPedidosActivos] = useState(0);
  const [productosActivos, setProductosActivos] = useState(0);
  const [mensajesSinLeer, setMensajesSinLeer] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      const desde = haceDiasISO(7);
      const hasta = hoyISO();
      const [dashboard, activos, platos, noLeidos] = await Promise.all([
        api.get<FilaDashboard[]>(`/reports/dashboard?desde=${desde}&hasta=${hasta}`),
        api.get<Pedido[]>('/pedidos/activos'),
        api.get<Plato[]>('/platos'),
        api.get<{ count: number }>('/messages/unread-count'),
      ]);
      setFilas(dashboard);
      setPedidosActivos(activos.length);
      setProductosActivos(platos.length);
      setMensajesSinLeer(noLeidos.count);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo cargar el dashboard.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const filaHoy = filas.find((f) => f.fecha.slice(0, 10) === hoyISO());
  const ventasHoy = filaHoy ? Number(filaHoy.ventas) : 0;

  return (
    <div>
      <div className="adm-welcome">
        <div>
          <h2>Bienvenido, {user?.nombre?.split(' ')[0] ?? 'Admin'}</h2>
          <p>Aquí tienes el resumen de tu negocio hoy</p>
        </div>
        <span className="adm-welcome-badge">Panel de Administración</span>
      </div>

      {mensaje && <p style={ui.error}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : (
        <>
          <div className="adm-kpi-grid">
            <div className="adm-kpi tone-brand">
              <span className="adm-kpi-icon"><DollarSign size={24} aria-hidden="true" /></span>
              <div><span className="adm-kpi-val">{money(ventasHoy)}</span><span className="adm-kpi-lbl">Ventas hoy</span></div>
            </div>
            <div className="adm-kpi tone-warn">
              <span className="adm-kpi-icon"><ClipboardList size={24} aria-hidden="true" /></span>
              <div><span className="adm-kpi-val">{pedidosActivos}</span><span className="adm-kpi-lbl">Pedidos pendientes</span></div>
            </div>
            <div className="adm-kpi tone-ok">
              <span className="adm-kpi-icon"><UtensilsCrossed size={24} aria-hidden="true" /></span>
              <div><span className="adm-kpi-val">{productosActivos}</span><span className="adm-kpi-lbl">Productos activos</span></div>
            </div>
            <div className="adm-kpi tone-info">
              <span className="adm-kpi-icon"><Mail size={24} aria-hidden="true" /></span>
              <div><span className="adm-kpi-val">{mensajesSinLeer}</span><span className="adm-kpi-lbl">Mensajes sin leer</span></div>
            </div>
          </div>
          <h3 className="adm-section-title">Últimos 7 días</h3>

          {filas.length === 0 ? (
            <p style={ui.empty}>No hay datos de los últimos 7 días.</p>
          ) : (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Fecha</th>
                  <th style={ui.th}># Facturas</th>
                  <th style={ui.th}>Ventas</th>
                  <th style={ui.th}>Gastos</th>
                  <th style={ui.th}>Neto</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const neto = Number(f.neto);
                  return (
                    <tr key={f.fecha}>
                      <td style={ui.td}>{fecha(f.fecha)}</td>
                      <td style={ui.td}>{f.num_facturas}</td>
                      <td style={ui.td}>{money(f.ventas)}</td>
                      <td style={ui.td}>{money(f.gastos)}</td>
                      <td style={{ ...ui.td, color: neto >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700 }}>{money(f.neto)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
