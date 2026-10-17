/**
 * Admin › Empleados (04 §7.9, plantilla 02 §8.2).
 * CRUD con roles (cocinero excluyente), activar/inactivar y eliminar (si tiene historial queda inactivo).
 * Ojo: el CRUD usa emp_id; RRHH usa usu_id.
 */
import { useMemo, useState } from 'react';
import { IdCard, Pencil, Plus, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { Empleados } from '../api/client';
import { EmptyState, ErrorState, Segmented, Switch, useAsync, useConfirm } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { coloresPorPersona, dinero, fmtDate, initials } from '../utils/format';
import { SCOPES } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import { Kpi, SkeletonBloque, Tabla, nombreCompleto, normalizar } from './personas/comunes';
import EmpleadoModal, { ROLES_EMPLEADO, rolTexto } from './personas/EmpleadoModal';
import { ResumenModulo } from './kit';

const ESTADOS = [
  { value: 'todos', label: 'Todos' },
  { value: 'activos', label: 'Activos' },
  { value: 'inactivos', label: 'Inactivos' },
];
const esActivo = (e) => e.emp_activo !== false && e.usu_activo !== false;

export default function EmpleadosAdmin() {
  const { user, hasScope } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const puedeGestionar = hasScope(SCOPES.EMPLEADOS_GESTIONAR);
  const { data, loading, error, reload } = useAsync(() => Empleados.list(), [], { clave: 'empleados' });
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('todos');
  const [rol, setRol] = useState('');
  const [editar, setEditar] = useState(undefined); // undefined = cerrado, null = nuevo, objeto = edición
  const [ocupado, setOcupado] = useState(null);

  const todos = useMemo(() => data ?? [], [data]);
  // Un color de avatar distinto por empleado (el rol ya se ve en las pastillas de «Roles»)
  const colorDe = useMemo(() => coloresPorPersona(todos.map((e) => e.usu_id)), [todos]);
  const lista = useMemo(() => {
    const t = normalizar(q.trim());
    return todos
      .filter((e) => !t || normalizar(`${nombreCompleto(e)} ${e.usu_usuario ?? ''} ${e.emp_cargo ?? ''}`).includes(t))
      .filter((e) => estado === 'todos' || (estado === 'activos') === esActivo(e))
      .filter((e) => !rol || (e.roles ?? []).includes(rol))
      .sort((a, b) => Number(esActivo(b)) - Number(esActivo(a)) || nombreCompleto(a).localeCompare(nombreCompleto(b), 'es'));
  }, [todos, q, estado, rol]);
  const activos = todos.filter(esActivo).length;

  const cambiarEstado = async (e, activo) => {
    const nombre = nombreCompleto(e);
    const ok = await confirm({
      title: activo ? 'Habilitar empleado' : 'Inhabilitar empleado',
      message: activo
        ? <>¿Habilitar a <strong>{nombre}</strong>? Podrá volver a iniciar sesión.</>
        : <>¿Inhabilitar a <strong>{nombre}</strong>? No podrá iniciar sesión hasta que lo habilites de nuevo.</>,
      confirmText: activo ? 'Habilitar' : 'Inhabilitar',
      danger: !activo,
    });
    if (!ok) return;
    setOcupado(e.emp_id);
    try {
      await Empleados.update(e.emp_id, { activo });
      toast(activo ? 'Empleado habilitado' : 'Empleado inhabilitado', activo ? 'success' : 'warning');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setOcupado(null);
    }
  };

  const eliminar = async (e) => {
    const nombre = nombreCompleto(e);
    const ok = await confirm({
      title: 'Eliminar empleado',
      message: (
        <>
          ¿Eliminar a <strong>{nombre}</strong>? Primero se revisa su historial: si registró pedidos, cobros, gastos,
          asistencia o nómina, <strong>no se borra</strong> y queda <strong>inactivo</strong> para conservar quién hizo cada registro.
          Solo se borra del todo si nunca hizo nada en el sistema.
        </>
      ),
      confirmText: 'Continuar',
      danger: true,
    });
    if (!ok) return;
    setOcupado(e.emp_id);
    try {
      await Empleados.remove(e.emp_id);
      // ¿Se borró o quedó inactivo por tener historial? Se comprueba con la lista nueva
      const lista = (await Empleados.list()) ?? [];
      const sigue = lista.some((x) => x.emp_id === e.emp_id);
      toast(sigue ? `${nombre} tiene historial: quedó inactivo, no se borró` : `${nombre} eliminado (no tenía historial)`, sigue ? 'info' : 'success');
      reload();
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
          <ResumenModulo texto={todos.length ? `${todos.length} empleados · ${activos} activos` : 'Cuentas del personal, roles y pago por día.'} />
        </div>
        {puedeGestionar && (
          <button type="button" className="btn btn-primary" onClick={() => setEditar(null)}>
            <Plus size={18} aria-hidden="true" /> Nuevo empleado
          </button>
        )}
      </div>

      <div className="pa-kpis">
        <Kpi icon={IdCard} tone="brand" value={todos.length} label="Empleados" />
        <Kpi icon={UserCheck} tone="ok" value={activos} label="Activos" />
        <Kpi icon={UserX} tone="warn" value={todos.length - activos} label="Inactivos" />
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            data-shortcut-search
            aria-label="Buscar por nombre o usuario"
            placeholder="Buscar por nombre o usuario…"
            maxLength={LIMITES.busqueda}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="select" aria-label="Filtrar por rol" value={rol} onChange={(e) => setRol(e.target.value)}>
          <option value="">Todos los roles</option>
          {ROLES_EMPLEADO.map((r) => <option key={r} value={r}>{rolTexto(r)}</option>)}
        </select>
        <Segmented options={ESTADOS} value={estado} onChange={setEstado} label="Filtrar por estado" />
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !todos.length ? (
        <EmptyState
          icon={IdCard}
          title="No hay empleados registrados aún"
          action={puedeGestionar && <button type="button" className="btn btn-primary" onClick={() => setEditar(null)}><Plus size={18} aria-hidden="true" /> Nuevo empleado</button>}
        />
      ) : !lista.length ? (
        <EmptyState icon={Search} title="Sin resultados">Ningún empleado coincide con los filtros.</EmptyState>
      ) : (
        <Tabla caption="Empleados del restaurante">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Usuario</th>
              <th scope="col">Roles</th>
              <th scope="col">Teléfono</th>
              <th scope="col" className="num">Pago/día</th>
              <th scope="col">Ingreso</th>
              <th scope="col">Estado</th>
              {puedeGestionar && <th scope="col" className="num">Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {lista.map((e) => {
              const activo = esActivo(e);
              const nombre = nombreCompleto(e);
              const esSelf = e.usu_id === user?.id;
              return (
                <tr key={e.emp_id} className={activo ? '' : 'pa-inactivo'}>
                  <td>
                    <div className="pa-persona">
                      <span className={`avatar rol-${e.roles?.[0] ?? 'usuario'}${activo ? '' : ' off'}`} style={activo ? { background: colorDe(e.usu_id), color: '#fff' } : undefined} aria-hidden="true">{initials(nombre)}</span>
                      <span>
                        <strong>{nombre}</strong> {esSelf && <span className="badge badge-info">Tú</span>}
                        {e.emp_observaciones && <span className="pa-persona-sub">{e.emp_observaciones}</span>}
                      </span>
                    </div>
                  </td>
                  <td className="nowrap">@{e.usu_usuario}</td>
                  <td>{(e.roles ?? []).map((r) => <span key={r} className={`rol-badge rol-${r}`}>{rolTexto(r)}</span>)}</td>
                  <td className="nowrap">{e.usu_telefono || '—'}</td>
                  <td className="num">{e.emp_pago_dia != null ? dinero(e.emp_pago_dia) : <span className="muted">Sin definir</span>}</td>
                  <td className="nowrap">{e.emp_fecha_ingreso ? fmtDate(e.emp_fecha_ingreso) : '—'}</td>
                  <td>
                    {puedeGestionar && !esSelf ? (
                      <Switch
                        checked={activo}
                        onChange={(v) => cambiarEstado(e, v)}
                        disabled={ocupado === e.emp_id}
                        label={activo ? 'Activo' : 'Inactivo'}
                        ariaLabel={`${activo ? 'Inhabilitar' : 'Habilitar'} a ${nombre}`}
                      />
                    ) : (
                      <span className={`badge ${activo ? 'badge-success' : 'badge-danger'}`}>{activo ? 'Activo' : 'Inactivo'}</span>
                    )}
                  </td>
                  {puedeGestionar && (
                    <td>
                      <div className="actions">
                        <button type="button" className="icon-btn sm" onClick={() => setEditar(e)} aria-label={`Editar a ${nombre}`} data-tip="Editar">
                          <Pencil size={17} aria-hidden="true" />
                        </button>
                        {!esSelf && (
                          <button type="button" className="icon-btn sm" onClick={() => eliminar(e)} disabled={ocupado === e.emp_id} aria-label={`Eliminar a ${nombre}`} data-tip="Eliminar">
                            <Trash2 size={17} aria-hidden="true" color="var(--danger)" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Tabla>
      )}

      {editar !== undefined && (
        <EmpleadoModal
          empleado={editar}
          esSelf={editar?.usu_id === user?.id}
          onClose={() => setEditar(undefined)}
          onSaved={() => { setEditar(undefined); reload(); }}
        />
      )}
    </>
  );
}
