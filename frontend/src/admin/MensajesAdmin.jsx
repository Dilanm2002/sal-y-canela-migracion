/**
 * Admin › Mensajes (04 §7.14, markup .msg de 02 §14): bandeja del formulario de contacto.
 * No leídos con borde canela e insignia «Nuevo»; marcar leído (uno o todos) actualiza el
 * contador del sidebar con refreshCounts().
 */
import { useMemo, useState } from 'react';
import { CheckCheck, Inbox, Mail, MailOpen, Phone, Reply, Search } from 'lucide-react';
import { Mensajes } from '../api/client';
import { EmptyState, ErrorState, Segmented, Spinner, useAsync, useConfirm } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { fmtDateTime } from '../utils/format';
import { LIMITES } from '../utils/validation';
import { useAdmin } from './AdminLayout';
import { Kpi, SkeletonBloque, normalizar } from './personas/comunes';
import { ResumenModulo } from './kit';

export default function MensajesAdmin() {
  const { refreshCounts } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload, setData } = useAsync(() => Mensajes.list(), [], { clave: 'mensajes' });
  const [filtro, setFiltro] = useState('todos');
  const [q, setQ] = useState('');
  const [ocupado, setOcupado] = useState(null);

  const todos = useMemo(
    () => [...(data ?? [])].sort((a, b) => String(b.mens_enviado_en ?? '').localeCompare(String(a.mens_enviado_en ?? ''))),
    [data],
  );
  const noLeidos = todos.filter((m) => !m.mens_leido);
  const lista = useMemo(() => {
    const t = normalizar(q.trim());
    return todos
      .filter((m) => filtro === 'todos' || (filtro === 'no-leidos') === !m.mens_leido)
      .filter((m) => !t || normalizar(`${m.mens_nombre} ${m.mens_email} ${m.mens_telefono ?? ''} ${m.mens_mensaje}`).includes(t));
  }, [todos, filtro, q]);

  const marcar = (id) => setData((d) => (d ?? []).map((m) => (m.mens_id === id ? { ...m, mens_leido: true } : m)));

  const leer = async (m) => {
    setOcupado(m.mens_id);
    try {
      await Mensajes.leer(m.mens_id);
      marcar(m.mens_id);
      refreshCounts();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setOcupado(null);
    }
  };

  const leerTodos = async () => {
    const ok = await confirm({
      title: 'Marcar todos como leídos',
      message: <>Se marcarán como leídos los <strong>{noLeidos.length}</strong> mensajes sin leer.</>,
      confirmText: 'Marcar como leídos',
    });
    if (!ok) return;
    setOcupado('todos');
    const resultados = await Promise.allSettled(noLeidos.map((m) => Mensajes.leer(m.mens_id).then(() => marcar(m.mens_id))));
    const fallidos = resultados.filter((r) => r.status === 'rejected').length;
    if (fallidos) toast(`No se pudieron marcar ${fallidos} mensajes. Intenta de nuevo.`, 'error');
    else toast('Todos los mensajes quedaron leídos', 'success');
    refreshCounts();
    setOcupado(null);
  };

  const opciones = [
    { value: 'todos', label: `Todos (${todos.length})` },
    { value: 'no-leidos', label: `No leídos (${noLeidos.length})` },
    { value: 'leidos', label: 'Leídos' },
  ];

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto="Mensajes que llegan desde el formulario «Contáctanos» del sitio." />
        </div>
        {noLeidos.length > 0 && (
          <button type="button" className="btn btn-ghost" onClick={leerTodos} disabled={ocupado === 'todos'}>
            {ocupado === 'todos' ? <Spinner /> : <CheckCheck size={18} aria-hidden="true" />} Marcar todos como leídos
          </button>
        )}
      </div>

      <div className="pa-kpis">
        <Kpi icon={Mail} tone="cta" value={noLeidos.length} label="Sin leer" />
        <Kpi icon={Inbox} tone="brand" value={todos.length} label="Mensajes recibidos" />
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            data-shortcut-search
            aria-label="Buscar en los mensajes"
            placeholder="Buscar por nombre, correo o texto…"
            maxLength={LIMITES.busqueda}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Segmented options={opciones} value={filtro} onChange={setFiltro} label="Filtrar mensajes" />
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque alto={320} />
      ) : !todos.length ? (
        <EmptyState icon={Inbox} title="Bandeja vacía">Todavía no ha llegado ningún mensaje de contacto.</EmptyState>
      ) : !lista.length ? (
        <EmptyState icon={filtro === 'no-leidos' ? CheckCheck : Search} title={filtro === 'no-leidos' && !q ? 'Estás al día' : 'Sin resultados'}>
          {filtro === 'no-leidos' && !q ? 'No hay mensajes sin leer.' : 'Ningún mensaje coincide con la búsqueda.'}
        </EmptyState>
      ) : (
        <div className="card msg-list" role="list" aria-label="Mensajes de contacto">
          {lista.map((m) => (
            <article key={m.mens_id} role="listitem" className={`msg${m.mens_leido ? '' : ' unread'}`} aria-label={`Mensaje de ${m.mens_nombre}${m.mens_leido ? '' : ', sin leer'}`}>
              <div className="msg-head">
                <strong>{m.mens_nombre}</strong>
                {!m.mens_leido && <span className="badge badge-cta">Nuevo</span>}
                <span className="msg-date">{fmtDateTime(m.mens_enviado_en)}</span>
              </div>
              <div className="msg-contact">
                <a href={`mailto:${m.mens_email}`}><Mail size={14} aria-hidden="true" /> {m.mens_email}</a>
                {m.mens_telefono && <a href={`tel:${m.mens_telefono}`}><Phone size={14} aria-hidden="true" /> {m.mens_telefono}</a>}
              </div>
              <p className="msg-body">{m.mens_mensaje}</p>
              <div className="msg-actions">
                {!m.mens_leido && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => leer(m)} disabled={ocupado === m.mens_id || ocupado === 'todos'}>
                    {ocupado === m.mens_id ? <Spinner /> : <MailOpen size={16} aria-hidden="true" />} Marcar leído
                  </button>
                )}
                <a
                  className="btn btn-ghost btn-sm"
                  href={`mailto:${m.mens_email}?subject=${encodeURIComponent('Respuesta de Sal y Canela')}`}
                  onClick={() => { if (!m.mens_leido) leer(m); }}
                >
                  <Reply size={16} aria-hidden="true" /> Responder
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
