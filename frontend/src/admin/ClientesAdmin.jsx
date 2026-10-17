/**
 * Admin › Clientes (04 §7.10 + 02 §20.3): clientes registrados con pedidos y total gastado.
 * Activar/inactivar (PATCH /customers/:id/estado, solo admin:full): al inactivar, el servidor
 * cierra sus sesiones abiertas.
 */
import { useMemo, useState } from 'react';
import { DollarSign, Search, UserCheck, Users } from 'lucide-react';
import { Clientes } from '../api/client';
import { EmptyState, ErrorState, Segmented, Switch, useAsync, useConfirm } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { coloresPorPersona, fmtMoney, initials, num } from '../utils/format';
import { SCOPES } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import { Kpi, SkeletonBloque, Tabla, fmtFechaTs, nombreCompleto, normalizar } from './personas/comunes';
import { ResumenModulo } from './kit';

const ESTADOS = [
  { value: 'todos', label: 'Todos' },
  { value: 'activos', label: 'Activos' },
  { value: 'inactivos', label: 'Inactivos' },
];
const ORDEN = {
  recientes: { label: 'Más recientes', fn: (a, b) => String(b.usu_created_at ?? '').localeCompare(String(a.usu_created_at ?? '')) },
  gastado: { label: 'Más gastado', fn: (a, b) => num(b.gastado_total) - num(a.gastado_total) },
  pedidos: { label: 'Más pedidos', fn: (a, b) => num(b.pedidos_total) - num(a.pedidos_total) },
  nombre: { label: 'Nombre (A-Z)', fn: (a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), 'es') },
};

export default function ClientesAdmin() {
  const { hasScope } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const puedeCambiar = hasScope(SCOPES.ADMIN);
  const { data, loading, error, reload, setData } = useAsync(() => Clientes.list(), [], { clave: 'clientes' });
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('todos');
  const [orden, setOrden] = useState('recientes');
  const [ocupado, setOcupado] = useState(null);

  const todos = useMemo(() => data ?? [], [data]);
  // Un color de avatar distinto por cliente (por orden de id, estable aunque se filtre la tabla)
  const colorDe = useMemo(() => coloresPorPersona(todos.map((c) => c.usu_id)), [todos]);
  const lista = useMemo(() => {
    const t = normalizar(q.trim());
    return todos
      .filter((c) => !t || normalizar(`${nombreCompleto(c)} ${c.usu_email ?? ''} ${c.usu_telefono ?? ''}`).includes(t))
      .filter((c) => estado === 'todos' || (estado === 'activos') === (c.usu_activo !== false))
      .sort(ORDEN[orden].fn);
  }, [todos, q, estado, orden]);
  const activos = todos.filter((c) => c.usu_activo !== false).length;
  const gastado = todos.reduce((s, c) => s + num(c.gastado_total), 0);

  const cambiarEstado = async (c, activo) => {
    const nombre = nombreCompleto(c);
    const ok = await confirm({
      title: activo ? 'Activar cliente' : 'Inactivar cliente',
      message: activo
        ? <>¿Activar la cuenta de <strong>{nombre}</strong>? Podrá volver a iniciar sesión y hacer pedidos.</>
        : <>¿Inactivar la cuenta de <strong>{nombre}</strong>? Se cerrarán sus sesiones abiertas y no podrá iniciar sesión.</>,
      confirmText: activo ? 'Activar' : 'Inactivar',
      danger: !activo,
    });
    if (!ok) return;
    setOcupado(c.usu_id);
    try {
      await Clientes.estado(c.usu_id, activo);
      setData((d) => (d ?? []).map((x) => (x.usu_id === c.usu_id ? { ...x, usu_activo: activo } : x)));
      toast(activo ? 'Cliente activado' : 'Cliente inactivado', activo ? 'success' : 'warning');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto="Cuentas registradas en el sitio, con sus pedidos y lo que han gastado." />
        </div>
      </div>

      <div className="pa-kpis">
        <Kpi icon={Users} tone="brand" value={todos.length} label="Clientes registrados" />
        <Kpi icon={UserCheck} tone="ok" value={activos} label="Activos" />
        <Kpi icon={DollarSign} tone="cta" value={fmtMoney(gastado)} label="Gastado en total" />
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            data-shortcut-search
            aria-label="Buscar por nombre, correo o teléfono"
            placeholder="Buscar por nombre, correo o teléfono…"
            maxLength={LIMITES.busqueda}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="select" aria-label="Ordenar clientes" value={orden} onChange={(e) => setOrden(e.target.value)}>
          {Object.entries(ORDEN).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
        </select>
        <Segmented options={ESTADOS} value={estado} onChange={setEstado} label="Filtrar por estado" />
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !todos.length ? (
        <EmptyState icon={Users} title="No hay clientes registrados">Cuando alguien cree su cuenta en el sitio aparecerá aquí.</EmptyState>
      ) : !lista.length ? (
        <EmptyState icon={Search} title="Sin resultados">Ningún cliente coincide con los filtros.</EmptyState>
      ) : (
        <Tabla caption="Clientes registrados">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Correo</th>
              <th scope="col">Teléfono</th>
              <th scope="col" className="num">Pedidos</th>
              <th scope="col" className="num">Gastado</th>
              <th scope="col">Registrado</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const activo = c.usu_activo !== false;
              const nombre = nombreCompleto(c);
              return (
                <tr key={c.usu_id} className={activo ? '' : 'pa-inactivo'}>
                  <td>
                    <div className="pa-persona">
                      <span className={`avatar rol-usuario${activo ? '' : ' off'}`} style={activo ? { background: colorDe(c.usu_id), color: '#fff' } : undefined} aria-hidden="true">{initials(nombre)}</span>
                      <strong>{nombre}</strong>
                    </div>
                  </td>
                  <td>{c.usu_email ? <a href={`mailto:${c.usu_email}`}>{c.usu_email}</a> : <span className="muted">Sin correo</span>}</td>
                  <td className="nowrap">{c.usu_telefono || '—'}</td>
                  <td className="num">{num(c.pedidos_total)}</td>
                  <td className="num">{fmtMoney(c.gastado_total)}</td>
                  <td className="nowrap">{c.usu_created_at ? fmtFechaTs(c.usu_created_at) : '—'}</td>
                  <td>
                    {puedeCambiar ? (
                      <Switch
                        checked={activo}
                        onChange={(v) => cambiarEstado(c, v)}
                        disabled={ocupado === c.usu_id}
                        label={activo ? 'Activo' : 'Inactivo'}
                        ariaLabel={`${activo ? 'Inactivar' : 'Activar'} la cuenta de ${nombre}`}
                      />
                    ) : (
                      <span className={`badge ${activo ? 'badge-success' : 'badge-danger'}`}>{activo ? 'Activo' : 'Inactivo'}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tabla>
      )}
    </>
  );
}
