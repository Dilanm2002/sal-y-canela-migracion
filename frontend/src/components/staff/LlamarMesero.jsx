import { useEffect, useRef, useState } from 'react';
import { BellRing, Users } from 'lucide-react';
import { Empleados, Push } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { initials } from '../../utils/format';
import { EmptyState, ErrorState, Modal, Spinner, useAsync } from '../ui';

const ENFRIAMIENTO_MS = 8000;

/**
 * «Llamar mesero» (05 §7.6, 20 §8): modal con los meseros activos (GET /employees/meseros).
 * Al elegir uno llama a POST /tables/call-waiter y el botón queda bloqueado 8 s.
 */
export default function LlamarMesero({ className = 'btn btn-sm' }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const timer = useRef(null);
  const meseros = useAsync(() => (open ? Empleados.meseros() : Promise.resolve(null)), [open]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const llamar = async (m) => {
    setOpen(false);
    setBloqueado(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setBloqueado(false), ENFRIAMIENTO_MS);
    toast(m ? `Llamando a ${m.usu_nombre}…` : 'Llamando al mesero…', 'info');
    try {
      await Push.llamarMesero(m?.usu_id ?? null);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const lista = meseros.data ?? [];
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} disabled={bloqueado} aria-haspopup="dialog">
        <BellRing size={16} aria-hidden="true" />
        <span>{bloqueado ? 'Llamado enviado' : 'Llamar mesero'}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Llamar mesero" description="Elige a quién avisar para que se acerque al despacho.">
        {meseros.error ? (
          <ErrorState error={meseros.error} onRetry={meseros.reload} />
        ) : meseros.loading && !meseros.data ? (
          <Spinner label="Cargando meseros…" />
        ) : !lista.length ? (
          <EmptyState icon={Users} title="No hay meseros activos">Registra meseros desde Empleados para poder llamarlos.</EmptyState>
        ) : (
          <div className="mesero-pick">
            {lista.map((m) => {
              const nombre = [m.usu_nombre, m.usu_apellido].filter(Boolean).join(' ');
              return (
                <button key={m.usu_id} type="button" onClick={() => llamar(m)}>
                  <span className="avatar rol-mesero" aria-hidden="true">{initials(nombre)}</span>
                  <span>{nombre}</span>
                </button>
              );
            })}
            {lista.length > 1 && (
              <button type="button" onClick={() => llamar(null)}>
                <span className="avatar" aria-hidden="true"><Users size={18} /></span>
                <span>Todos los meseros</span>
              </button>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
