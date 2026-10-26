import { Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { TEXTO_HORARIO, useAbierto } from '../../utils/horario';

/**
 * «Ahora estamos cerrados»: se muestra a los clientes fuera del horario de atención (en la carta y en
 * Mi Orden). La carta se puede seguir viendo y la orden se puede armar; solo no se puede enviar.
 * Al personal no se le muestra (puede tomar pedidos a cualquier hora).
 */
export default function AvisoCerrado({ className = '' }) {
  const { isStaff } = useAuth();
  const abierto = useAbierto();
  if (abierto || isStaff) return null;
  return (
    <div className={`aviso-cerrado ${className}`} role="status">
      <Clock size={20} aria-hidden="true" />
      <p>
        <strong>Ahora estamos cerrados.</strong> Recibimos pedidos {TEXTO_HORARIO}. Puedes ver la carta y armar tu orden para enviarla cuando abramos.
      </p>
    </div>
  );
}
