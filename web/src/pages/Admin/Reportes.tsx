import { useEffect, useState } from 'react';
import { api, ApiError, getToken } from '../../api/client';
import { ui, money } from './ui';

interface VentaDia {
  fecha: string;
  num_facturas: number;
  subtotal: string;
  iva: string;
  total: string;
  efectivo_neto: string;
  targeta_credito: string;
  tarjeta_debito: string;
  transferencia: string;
}

interface GastoDia {
  fecha: string;
  efectivo: string;
  transferencia: string;
  externo: string;
  total: string;
}

interface ResultadoDia {
  fecha: string;
  num_facturas: number;
  ventas: string;
  gastos: string;
  neto: string;
}

interface TopProducto {
  plat_id: string;
  plat_nombre: string;
  cat_nombre: string | null;
  cantidad_vendida: string;
  total_vendido: string;
}

interface UtilidadMes {
  mes: string;
  ventas: string;
  gastos: string;
  utilidad: string;
}

interface CierreCaja {
  cierre_fecha: string;
  cierre_fondo_inicial: string;
  cierre_efectivo_ventas: string;
  cierre_gastos_caja: string;
  cierre_efectivo_esperado: string;
  cierre_efectivo_contado: string;
  cierre_diferencia: string;
  cierre_notas: string | null;
}

interface VentaHora {
  hora: number;
  num_facturas: number;
  total: string;
}

type Tab = 'ventas' | 'gastos' | 'resultado' | 'top' | 'utilidad' | 'caja' | 'horas';

function hace30Dias() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}

export function Reportes() {
  const [tab, setTab] = useState<Tab>('ventas');
  const [desde, setDesde] = useState(hace30Dias());
  const [hasta, setHasta] = useState(hoy());

  const [ventas, setVentas] = useState<VentaDia[]>([]);
  const [gastos, setGastos] = useState<GastoDia[]>([]);
  const [resultado, setResultado] = useState<ResultadoDia[]>([]);
  const [caja, setCaja] = useState<CierreCaja[]>([]);
  const [horas, setHoras] = useState<VentaHora[]>([]);
  const [top, setTop] = useState<TopProducto[]>([]);
  const [utilidad, setUtilidad] = useState<UtilidadMes[]>([]);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  async function cargarRangeados() {
    setCargando(true);
    try {
      const qs = `?desde=${desde}&hasta=${hasta}`;
      const [v, g, r, c, h] = await Promise.all([
        api.get<VentaDia[]>(`/reports/sales${qs}`),
        api.get<GastoDia[]>(`/reports/expenses${qs}`),
        api.get<ResultadoDia[]>(`/reports/dashboard${qs}`),
        api.get<CierreCaja[]>(`/reports/cash-reconciliation${qs}`),
        api.get<VentaHora[]>(`/reports/sales-by-hour${qs}`),
      ]);
      setVentas(v);
      setGastos(g);
      setResultado(r);
      setCaja(c);
      setHoras(h);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los reportes.');
    } finally {
      setCargando(false);
    }
  }

  async function cargarFijos() {
    try {
      const [t, u] = await Promise.all([
        api.get<TopProducto[]>('/reports/top-products'),
        api.get<UtilidadMes[]>('/reports/monthly-profit'),
      ]);
      setTop(t);
      setUtilidad(u);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los reportes.');
    }
  }

  useEffect(() => {
    cargarFijos();
  }, []);

  useEffect(() => {
    cargarRangeados();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta]);

  async function exportarExcel() {
    setExportando(true);
    setError(null);
    try {
      const base = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api/v1';
      const res = await fetch(`${base}/reports/export.xlsx?desde=${desde}&hasta=${hasta}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) {
        setError('No se pudo generar el archivo Excel.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte_${desde}_${hasta}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo generar el archivo Excel.');
    } finally {
      setExportando(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'ventas', label: 'Ventas' },
    { id: 'gastos', label: 'Gastos' },
    { id: 'resultado', label: 'Resultado' },
    { id: 'top', label: 'Top productos' },
    { id: 'utilidad', label: 'Utilidad mensual' },
    { id: 'caja', label: 'Caja' },
    { id: 'horas', label: 'Ventas por hora' },
  ];

  const maxHora = Math.max(1, ...horas.map((h) => Number(h.total)));

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>📈 Reportes</h1>

      <div style={ui.toolbar}>
        <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          Desde{' '}
          <input type="date" style={ui.input} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          Hasta{' '}
          <input type="date" style={ui.input} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <button style={ui.btn} disabled={exportando} onClick={exportarExcel}>
          {exportando ? 'Exportando…' : '⬇ Exportar Excel'}
        </button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button key={t.id} style={tab === t.id ? ui.btn : ui.btnGhost} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {cargando && (tab === 'ventas' || tab === 'gastos' || tab === 'resultado' || tab === 'caja' || tab === 'horas') ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : (
        <>
          {tab === 'ventas' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Fecha</th>
                  <th style={ui.th}># Facturas</th>
                  <th style={ui.th}>Total</th>
                  <th style={ui.th}>Efectivo</th>
                  <th style={ui.th}>Tarjeta</th>
                  <th style={ui.th}>Transferencia</th>
                </tr>
              </thead>
              <tbody>
                {ventas.length === 0 ? (
                  <tr><td style={ui.td} colSpan={6}><span style={ui.empty}>Sin datos en el rango seleccionado.</span></td></tr>
                ) : (
                  ventas.map((v) => (
                    <tr key={v.fecha}>
                      <td style={ui.td}>{v.fecha}</td>
                      <td style={ui.td}>{v.num_facturas}</td>
                      <td style={ui.td}>{money(v.total)}</td>
                      <td style={ui.td}>{money(v.efectivo_neto)}</td>
                      <td style={ui.td}>{money(Number(v.targeta_credito) + Number(v.tarjeta_debito))}</td>
                      <td style={ui.td}>{money(v.transferencia)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'gastos' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Fecha</th>
                  <th style={ui.th}>Efectivo</th>
                  <th style={ui.th}>Transferencia</th>
                  <th style={ui.th}>Externo</th>
                  <th style={ui.th}>Total</th>
                </tr>
              </thead>
              <tbody>
                {gastos.length === 0 ? (
                  <tr><td style={ui.td} colSpan={5}><span style={ui.empty}>Sin datos en el rango seleccionado.</span></td></tr>
                ) : (
                  gastos.map((g) => (
                    <tr key={g.fecha}>
                      <td style={ui.td}>{g.fecha}</td>
                      <td style={ui.td}>{money(g.efectivo)}</td>
                      <td style={ui.td}>{money(g.transferencia)}</td>
                      <td style={ui.td}>{money(g.externo)}</td>
                      <td style={ui.td}>{money(g.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'resultado' && (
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
                {resultado.length === 0 ? (
                  <tr><td style={ui.td} colSpan={5}><span style={ui.empty}>Sin datos en el rango seleccionado.</span></td></tr>
                ) : (
                  resultado.map((r) => (
                    <tr key={r.fecha}>
                      <td style={ui.td}>{r.fecha}</td>
                      <td style={ui.td}>{r.num_facturas}</td>
                      <td style={ui.td}>{money(r.ventas)}</td>
                      <td style={ui.td}>{money(r.gastos)}</td>
                      <td style={{ ...ui.td, fontWeight: 700, color: Number(r.neto) >= 0 ? '#16a34a' : '#dc2626' }}>{money(r.neto)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'top' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Plato</th>
                  <th style={ui.th}>Categoría</th>
                  <th style={ui.th}>Cantidad vendida</th>
                  <th style={ui.th}>Total vendido</th>
                </tr>
              </thead>
              <tbody>
                {top.length === 0 ? (
                  <tr><td style={ui.td} colSpan={4}><span style={ui.empty}>Sin datos.</span></td></tr>
                ) : (
                  top.map((t) => (
                    <tr key={t.plat_id}>
                      <td style={ui.td}>{t.plat_nombre}</td>
                      <td style={ui.td}>{t.cat_nombre ?? '—'}</td>
                      <td style={ui.td}>{t.cantidad_vendida}</td>
                      <td style={ui.td}>{money(t.total_vendido)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'utilidad' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Mes</th>
                  <th style={ui.th}>Ventas</th>
                  <th style={ui.th}>Gastos</th>
                  <th style={ui.th}>Utilidad</th>
                </tr>
              </thead>
              <tbody>
                {utilidad.length === 0 ? (
                  <tr><td style={ui.td} colSpan={4}><span style={ui.empty}>Sin datos.</span></td></tr>
                ) : (
                  utilidad.map((u) => (
                    <tr key={u.mes}>
                      <td style={ui.td}>{u.mes}</td>
                      <td style={ui.td}>{money(u.ventas)}</td>
                      <td style={ui.td}>{money(u.gastos)}</td>
                      <td style={{ ...ui.td, fontWeight: 700, color: Number(u.utilidad) >= 0 ? '#16a34a' : '#dc2626' }}>{money(u.utilidad)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'caja' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Fecha</th>
                  <th style={ui.th}>Fondo inicial</th>
                  <th style={ui.th}>Efectivo ventas</th>
                  <th style={ui.th}>Gastos caja</th>
                  <th style={ui.th}>Efectivo esperado</th>
                  <th style={ui.th}>Efectivo contado</th>
                  <th style={ui.th}>Diferencia</th>
                  <th style={ui.th}>Notas</th>
                </tr>
              </thead>
              <tbody>
                {caja.length === 0 ? (
                  <tr><td style={ui.td} colSpan={8}><span style={ui.empty}>Sin cierres en el rango seleccionado.</span></td></tr>
                ) : (
                  caja.map((c) => (
                    <tr key={c.cierre_fecha}>
                      <td style={ui.td}>{c.cierre_fecha}</td>
                      <td style={ui.td}>{money(c.cierre_fondo_inicial)}</td>
                      <td style={ui.td}>{money(c.cierre_efectivo_ventas)}</td>
                      <td style={ui.td}>{money(c.cierre_gastos_caja)}</td>
                      <td style={ui.td}>{money(c.cierre_efectivo_esperado)}</td>
                      <td style={ui.td}>{money(c.cierre_efectivo_contado)}</td>
                      <td style={{ ...ui.td, fontWeight: 700, color: Number(c.cierre_diferencia) !== 0 ? '#dc2626' : 'var(--text)' }}>{money(c.cierre_diferencia)}</td>
                      <td style={ui.td}>{c.cierre_notas ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'horas' && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Hora</th>
                  <th style={ui.th}># Facturas</th>
                  <th style={ui.th}>Total</th>
                  <th style={ui.th}>Proporción</th>
                </tr>
              </thead>
              <tbody>
                {horas.length === 0 ? (
                  <tr><td style={ui.td} colSpan={4}><span style={ui.empty}>Sin datos en el rango seleccionado.</span></td></tr>
                ) : (
                  horas.map((h) => (
                    <tr key={h.hora}>
                      <td style={ui.td}>{h.hora}:00</td>
                      <td style={ui.td}>{h.num_facturas}</td>
                      <td style={ui.td}>{money(h.total)}</td>
                      <td style={ui.td}>
                        <div style={{ background: 'var(--cream-dk)', borderRadius: 999, height: 10, width: 160 }}>
                          <div
                            style={{
                              background: 'var(--cinnamon)',
                              borderRadius: 999,
                              height: 10,
                              width: `${Math.max(2, (Number(h.total) / maxHora) * 100)}%`,
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
