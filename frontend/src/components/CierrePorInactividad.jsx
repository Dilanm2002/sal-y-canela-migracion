import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { Auth } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from './ui';

/**
 * Cierre de sesión por inactividad en las pantallas con dinero o datos sensibles: si nadie toca la
 * pantalla en ese tiempo, la sesión se cierra (un equipo olvidado abierto no queda a disposición de
 * cualquiera). Un minuto antes avisa con «Seguir conectado».
 * Cocina y mesero no: son pantallas que quedan abiertas todo el servicio sin que nadie las toque.
 */
export const MINUTOS_INACTIVIDAD = { administrador: 30, cajero: 60 };
const AVISO_MS = 60_000;
const CLAVE = 'sc_ultima_actividad';
const EVENTOS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];

const leer = () => {
  try { return Number(sessionStorage.getItem(CLAVE)) || 0; } catch { return 0; }
};
const guardar = (t) => {
  try { sessionStorage.setItem(CLAVE, String(t)); } catch { /* modo privado */ }
};

export default function CierrePorInactividad() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const minutos = MINUTOS_INACTIVIDAD[user?.rolActivo];
  const [restante, setRestante] = useState(null); // segundos que quedan mientras se muestra el aviso
  const ultima = useRef(0);

  useEffect(() => {
    if (!minutos) return undefined;
    const limite = minutos * 60_000;
    // Tras un F5 se respeta la última actividad guardada (si no hay, cuenta desde ahora)
    ultima.current = leer() || Date.now();
    guardar(ultima.current);
    let avisando = false;

    const actividad = () => {
      if (avisando) return; // con el aviso abierto hay que elegir «Seguir conectado»
      const ahora = Date.now();
      if (ahora - ultima.current < 10_000) return; // no escribir en cada movimiento
      ultima.current = ahora;
      guardar(ahora);
    };
    const revisar = () => {
      const quieto = Date.now() - ultima.current;
      if (quieto >= limite) {
        Auth.logout().catch(() => {});
        logout(true);
        try { sessionStorage.removeItem(CLAVE); } catch { /* modo privado */ }
        setRestante(null);
        toast(`Cerramos tu sesión tras ${minutos} min sin actividad, para proteger la cuenta.`, 'warning');
        return;
      }
      avisando = quieto >= limite - AVISO_MS;
      setRestante(avisando ? Math.ceil((limite - quieto) / 1000) : null);
    };

    EVENTOS.forEach((e) => window.addEventListener(e, actividad, { passive: true, capture: true }));
    // Con el reloj (no con un solo setTimeout): si el equipo se suspende, al volver se revisa enseguida
    const id = setInterval(revisar, 1000);
    document.addEventListener('visibilitychange', revisar);
    revisar();
    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, actividad, { capture: true }));
      clearInterval(id);
      document.removeEventListener('visibilitychange', revisar);
      setRestante(null);
    };
  }, [minutos, logout, toast]);

  const seguir = () => {
    ultima.current = Date.now();
    guardar(ultima.current);
    setRestante(null);
  };

  return (
    <Modal
      open={restante != null}
      onClose={seguir}
      closeOnBackdrop={false}
      title="¿Sigues ahí?"
      footer={<button type="button" className="btn btn-primary" onClick={seguir} data-autofocus>Seguir conectado</button>}
    >
      <p className="inactividad-aviso">
        <Clock size={18} aria-hidden="true" />
        <span>
          Por seguridad, tu sesión se cerrará en <strong>{restante} s</strong> por inactividad.
        </span>
      </p>
    </Modal>
  );
}
