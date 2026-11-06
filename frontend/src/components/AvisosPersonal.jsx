import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Avisos } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { Modal } from './ui';

const EVENTO = 'sc:aviso-personal';
export const EVENTO_AVISO = EVENTO;
/** Cambió el estado leído/no leído (la campanita se actualiza). */
export const EVENTO_AVISOS_CAMBIO = 'sc:avisos-cambio';
/** Muestra ya un aviso que trajo una respuesta de la API (la multa llega con el pedido recién creado). */
export const mostrarAviso = (aviso) => window.dispatchEvent(new CustomEvent(EVENTO, { detail: aviso }));

/** Sin repetir: el mismo aviso puede llegar con el pedido y luego desde el servidor. */
const unir = (a, b) => [...a, ...b.filter((x) => !x.notif_id || !a.some((y) => y.notif_id === x.notif_id))];

/**
 * Avisos personales del empleado (hoy, la multa por seudónimo). Pop-up que queda hasta confirmarlo con
 * «Entendido»: sale al terminar el pedido y, en sus otros dispositivos o si no estaba conectado, cuando
 * entra. Lo que trajo el pedido se conserva aunque el servidor no tenga avisos guardados.
 */
export default function AvisosPersonal() {
  const { user, isStaff } = useAuth();
  const activo = isStaff && !user?._provisional && !user?.debeCambiarPassword;
  const [avisos, setAvisos] = useState([]);

  const cargar = useCallback(() => {
    if (activo) Avisos.mios().then((r) => setAvisos((a) => unir(a.filter((x) => x.local), r ?? []))).catch(() => {});
  }, [activo]);
  useEffect(() => {
    if (activo) cargar();
    else setAvisos([]);
  }, [activo, cargar]);
  useEffect(() => {
    const llegar = (e) => setAvisos((a) => unir(a, [{ ...e.detail, local: true }]));
    window.addEventListener(EVENTO, llegar);
    return () => window.removeEventListener(EVENTO, llegar);
  }, []);
  useCanal('notifications:new', cargar);
  usePollingRespaldo(cargar, 60_000);

  const aviso = avisos[0];
  if (!aviso) return null;
  const entendido = () => {
    setAvisos((a) => a.slice(1));
    if (aviso.notif_id) Avisos.leido(aviso.notif_id).then(() => window.dispatchEvent(new Event(EVENTO_AVISOS_CAMBIO))).catch(() => {});
  };
  return (
    <Modal
      open
      onClose={entendido}
      closeOnBackdrop={false}
      title={aviso.notif_titulo}
      footer={<button type="button" className="btn btn-primary" onClick={entendido} data-autofocus>Entendido</button>}
    >
      <p className="inactividad-aviso">
        <AlertTriangle size={18} aria-hidden="true" />
        <span>{aviso.notif_mensaje}</span>
      </p>
    </Modal>
  );
}
