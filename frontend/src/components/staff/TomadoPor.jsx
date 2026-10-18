import { Pencil } from 'lucide-react';
import { ROL_LABEL } from '../../context/AuthContext';
import { fmtHora } from '../../utils/format';
import { useColorPersonal } from './coloresPersonal';

/** Nombre de una persona del personal con su color (el mismo que en Empleados). */
export function Persona({ usuId, nombre, colorDe }) {
  const color = colorDe(usuId);
  return (
    <span className="persona-chip" style={color ? { '--p-c': color } : undefined}>
      <span className="persona-chip__punto" aria-hidden="true" />
      {nombre}
    </span>
  );
}

/**
 * «Tomado por [rol] Moises» y, si alguien más lo editó, «Modificado por Dilan · 13:30»
 * (la última edición; el detalle de todas queda en el título al pasar el mouse).
 */
export default function TomadoPor({ pedido: p, conModificaciones = true }) {
  const colorDe = useColorPersonal();
  const mods = p.modificaciones ?? [];
  const ultima = mods[mods.length - 1];
  return (
    <>
      <span className="row" style={{ gap: 6 }}>
        Tomado por <span className={`rol-pill rol-${p.rol}`}>{ROL_LABEL[p.rol] ?? p.rol ?? 'Invitado'}</span>
        {p.nombre_usuario && (p.usu_id && p.rol !== 'usuario' && p.rol !== 'invitado'
          ? <Persona usuId={p.usu_id} nombre={p.nombre_usuario} colorDe={colorDe} />
          : <strong>{p.nombre_usuario}</strong>)}
      </span>
      {conModificaciones && ultima && (
        <span
          className="pedido-modif"
          title={mods.map((m) => `${fmtHora(m.fecha)} · ${m.nombre || 'Alguien'}: ${m.detalle ?? 'editó el pedido'}`).join('\n')}
        >
          <Pencil size={13} aria-hidden="true" /> Modificado por <Persona usuId={ultima.usu_id} nombre={(ultima.nombre || 'Alguien').split(' ')[0]} colorDe={colorDe} />
          <span className="pedido-modif__hora">· {fmtHora(ultima.fecha)}{mods.length > 1 ? ` (${mods.length} cambios)` : ''}</span>
          {ultima.detalle && <span className="pedido-modif__det">{ultima.detalle}</span>}
        </span>
      )}
    </>
  );
}
