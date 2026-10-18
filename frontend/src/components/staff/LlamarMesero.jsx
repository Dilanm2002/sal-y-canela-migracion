import { useEffect, useRef, useState } from 'react';
import { BellRing, ChevronRight, Users } from 'lucide-react';
import { Empleados, Push } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { initials } from '../../utils/format';
import { EmptyState, ErrorState, Modal, useAsync } from '../ui';
import { useColorPersonal } from './coloresPersonal';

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
  const colorDe = useColorPersonal();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} disabled={bloqueado} aria-haspopup="dialog">
        <BellRing size={16} aria-hidden="true" />
        <span>{bloqueado ? 'Llamado enviado' : 'Llamar mesero'}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} size="modal-llamar" title="Llamar mesero" description="Elige a quién avisar para que se acerque al despacho.">
        {meseros.error ? (
          <ErrorState error={meseros.error} onRetry={meseros.reload} />
        ) : meseros.loading && !meseros.data ? (
          <div className="llamar-lista" aria-busy="true">{[0, 1, 2].map((k) => <div key={k} className="skeleton" style={{ height: 64, borderRadius: 14 }} />)}</div>
        ) : !lista.length ? (
          <EmptyState icon={Users} title="No hay meseros activos">Registra meseros desde Empleados para poder llamarlos.</EmptyState>
        ) : (
          <div className="llamar-lista">
            {/* Lo más común primero y destacado: avisar a todos */}
            {lista.length > 1 && (
              <button type="button" className="llamar-op llamar-op--todos" onClick={() => llamar(null)}>
                <span className="llamar-op__ico" aria-hidden="true"><BellRing size={20} /></span>
                <span className="llamar-op__txt"><strong>Todos los meseros</strong><span>Suena en los {lista.length} teléfonos</span></span>
                <ChevronRight size={18} className="llamar-op__ir" aria-hidden="true" />
              </button>
            )}
            {lista.length > 1 && <p className="llamar-sep">O a uno en particular</p>}
            {lista.map((m) => {
              const nombre = [m.usu_nombre, m.usu_apellido].filter(Boolean).join(' ');
              const color = colorDe(m.usu_id);
              return (
                <button key={m.usu_id} type="button" className="llamar-op" onClick={() => llamar(m)} style={color ? { '--p-c': color } : undefined}>
                  <span className="llamar-op__avatar" aria-hidden="true">{initials(nombre)}</span>
                  <span className="llamar-op__txt"><strong>{nombre}</strong><span>Mesero</span></span>
                  <span className="llamar-op__accion" aria-hidden="true"><BellRing size={15} /> Llamar</span>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
