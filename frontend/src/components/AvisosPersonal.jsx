import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Avisos } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { Modal } from './ui';

/**
 * Avisos personales del empleado (hoy, la multa por seudónimo en un pedido). Llegan al instante si está
 * conectado y, si no, se muestran la próxima vez que entre. Quedan hasta que los confirma con «Entendido».
 */
export default function AvisosPersonal() {
  const { user, isStaff } = useAuth();
  const activo = isStaff && !user?._provisional && !user?.debeCambiarPassword;
  const [avisos, setAvisos] = useState([]);

  const cargar = useCallback(() => {
    if (activo) Avisos.mios().then((r) => setAvisos(r ?? [])).catch(() => {});
  }, [activo]);
  useEffect(() => {
    if (activo) cargar();
    else setAvisos([]);
  }, [activo, cargar]);
  useCanal('notifications:new', cargar);
  usePollingRespaldo(cargar, 60_000);

  const aviso = avisos[0];
  if (!aviso) return null;
  const entendido = () => {
    setAvisos((a) => a.slice(1));
    Avisos.leido(aviso.notif_id).catch(() => {});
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
