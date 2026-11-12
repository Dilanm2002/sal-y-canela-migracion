import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChefHat, Clock, Flame, RefreshCw, ShoppingBag, Soup, User, UtensilsCrossed } from 'lucide-react';
import { Pedidos } from '../api/client';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { EmptyState, ErrorState, Spinner, StatusBadge, useAsync, useConfirm, usePageTitle } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { sopasDeLineas } from '../utils/reglas-pedido';
import LineasPedido from '../components/staff/LineasPedido';
import LlamarMesero from '../components/staff/LlamarMesero';
import TomadoPor from '../components/staff/TomadoPor';
import { esActivo, minutosDesde, porLlegada, prioridadPrimero } from '../components/staff/pedidoUtils';
import { fmtHora, nombrePedido, textoMesa } from '../utils/format';
import { timbrePedido } from '../utils/push';
import '../components/staff/staff.css';

/**
 * Sopas de la comanda: cuántas lleva el pedido y, con una sola pregunta, el cocinero confirma que ya
 * salieron todas. Si después se agregan almuerzos, muestra solo las que faltan. «Deshacer» unos segundos.
 */
function SopasComanda({ pedido: p, onCambio }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const total = sopasDeLineas(p.items);
  if (!total) return null;
  const hechas = Math.min(Number(p.ped_sopas_despachadas) || 0, total);
  const faltan = total - hechas;
  const mesa = textoMesa(p);

  if (!faltan) {
    return (
      <div className="comanda__sopas listas" role="status">
        <Check size={18} strokeWidth={3} aria-hidden="true" />
        <span>{total === 1 ? 'Sopa despachada' : `${total} sopas despachadas`}{p.ped_sopas_en ? ` · ${fmtHora(p.ped_sopas_en)}` : ''}</span>
      </div>
    );
  }

  const marcar = async () => {
    const ok = await confirm({
      title: hechas
        ? `¿Salió ${faltan === 1 ? 'la sopa que faltaba' : `las ${faltan} sopas que faltaban`} de ${mesa}?`
        : `¿Salieron ${faltan === 1 ? 'la sopa' : `las ${faltan} sopas`} de ${mesa}?`,
      icono: <Soup size={32} strokeWidth={2.2} aria-hidden="true" />,
      confirmText: 'Sí, salieron',
      cancelText: 'Todavía no',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await Pedidos.sopas(p.ped_id, total);
      onCambio();
      toast(`Sopas de ${mesa} despachadas`, 'success', {
        action: { label: 'Deshacer', onClick: () => Pedidos.sopas(p.ped_id, hechas).then(onCambio).catch((e) => toast(e.message, 'error')) },
      });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="comanda__sopas">
      <Soup size={20} aria-hidden="true" />
      <span>
        <strong>{faltan}</strong> {faltan === 1 ? 'sopa' : 'sopas'}{hechas ? ' más por salir' : ''}
      </span>
      <button type="button" className="btn btn-sm comanda__sopas-btn" onClick={marcar} disabled={busy}>
        {busy ? <Spinner /> : <Check size={16} aria-hidden="true" />} Salieron
      </button>
    </div>
  );
}

/**
 * Cocina (05 §6, 04 §6.6): comandas pendientes de hoy. Solo lectura, salvo las sopas: el cocinero
 * confirma cuándo salieron todas las sopas de cada pedido.
 * Orden de llegada y luego prioritarios primero (sort estable). En vivo por WebSocket
 * (`orders:changed`) con polling de respaldo cada 10 s. Botón «Llamar mesero».
 */
export default function Cocina() {
  usePageTitle('Cocina');
  const { data, loading, error, reload } = useAsync(() => Pedidos.activos(), [], { clave: 'pedidos:activos' });
  const [ahora, setAhora] = useState(() => Date.now());
  const vistos = useRef(null);

  useCanal('orders:changed', reload);
  usePollingRespaldo(reload, 10000);

  // Reloj para «hace N min»
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const comandas = useMemo(() => prioridadPrimero(porLlegada((data ?? []).filter(esActivo))), [data]);

  // Aviso sonoro cuando entra una comanda nueva (no en la primera carga)
  useEffect(() => {
    if (!data) return;
    const ids = new Set(comandas.map((p) => p.ped_id));
    if (vistos.current && [...ids].some((id) => !vistos.current.has(id))) timbrePedido();
    vistos.current = ids;
  }, [data, comandas]);

  const n = comandas.length;
  return (
    <div className="container staff-page cocina">
      {/* Encabezado como el estático: «Pedidos en Cocina» + tarjeta con el número de pedidos pendientes */}
      <div className="staff-head cocina-head">
        <h1 className="cocina-titulo">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 21h16" /><path d="M6 21V10a6 6 0 0112 0v11" /><path d="M6 13h12" />
          </svg>
          Pedidos en Cocina
        </h1>
        <div className="cocina-stat" aria-live="polite">
          <span className="cocina-stat__val">{n}</span>
          <span className="cocina-stat__lbl">{n === 1 ? 'Pedido pendiente' : 'Pedidos pendientes'}</span>
        </div>
        <div className="staff-head-actions">
          <button type="button" className="icon-btn" onClick={reload} aria-label="Actualizar comandas" data-tip="Actualizar">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          <LlamarMesero />
        </div>
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="staff-grid" aria-busy="true">
          {[0, 1, 2].map((k) => <div key={k} className="card skeleton" style={{ height: 220 }} />)}
        </div>
      ) : !n ? (
        <EmptyState icon={ChefHat} title="No hay comandas pendientes">Cuando llegue un pedido aparecerá aquí al instante.</EmptyState>
      ) : (
        <div className="staff-grid">
          {comandas.map((p) => {
            const min = minutosDesde(p.ped_created_at, ahora);
            const cliente = nombrePedido(p);
            // Urgencia por tiempo de espera (patrón de pantallas de cocina): verde, ámbar ≥10 min, rojo ≥20 min
            const espera = min == null ? 'ok' : min >= 20 ? 'tarde' : min >= 10 ? 'medio' : 'ok';
            const unidades = (p.items ?? []).reduce((t, i) => t + Number(i.cantidad ?? 0), 0);
            return (
              <article
                key={p.ped_id}
                className={`card staff-pedido comanda comanda--${espera} ${p.ped_prioridad ? 'prioridad' : ''} ${p.ped_despachado ? 'staff-despachado' : ''}`}
                aria-label={`${p.ped_prioridad ? 'Prioritario, ' : ''}${textoMesa(p)}${p.ped_despachado ? ', despachado' : ''}`}
              >
                {p.ped_prioridad && (
                  <div className="staff-banner-prioridad"><Flame size={16} aria-hidden="true" /> PRIORIDAD</div>
                )}
                {/* Cabecera: mesa grande y, a la derecha, cuánto lleva esperando (lo que más mira el cocinero) */}
                <div className="staff-pedido-head comanda__head">
                  <div className="comanda__mesa-wrap">
                    <h2 className="staff-pedido-mesa comanda__mesa">
                      {p.es_para_llevar ? <ShoppingBag size={20} aria-hidden="true" /> : <UtensilsCrossed size={20} aria-hidden="true" />}
                      {textoMesa(p)}
                    </h2>
                    <span className="comanda__sub">
                      <Clock size={13} aria-hidden="true" /> {fmtHora(p.ped_hora ?? p.ped_created_at)} · {unidades} {unidades === 1 ? 'plato' : 'platos'}
                    </span>
                  </div>
                  {min != null && (
                    <span className="comanda__espera" aria-label={`Esperando hace ${min} minutos`}>
                      <strong>{min}</strong><small>min</small>
                    </span>
                  )}
                </div>
                <div className="staff-pedido-body comanda__body">
                  <LineasPedido pedido={p} conPrecio={false} />
                </div>
                <SopasComanda pedido={p} onCambio={reload} />
                {/* Quién lo tomó y para quién: dato secundario, abajo y discreto */}
                <div className="comanda__pie">
                  <TomadoPor pedido={p} conModificaciones={false} />
                  {cliente && cliente !== p.nombre_usuario && (
                    <span><User size={13} aria-hidden="true" /> Para: <strong>{cliente}</strong></span>
                  )}
                  {p.ped_estado !== 'pendiente' && <span><StatusBadge status={p.ped_estado} /></span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
