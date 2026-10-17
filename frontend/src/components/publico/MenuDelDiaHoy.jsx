import { CupSoda, Salad, Soup, UtensilsCrossed } from 'lucide-react';
import { MenuDia } from '../../api/client';
import { useCanal } from '../../context/RealtimeContext';
import { fmtDateLong, todayEc } from '../../utils/format';
import { useAsync } from '../ui';

/** Campos del menú del día (05 §11) con el nombre ya resuelto por la API (03 §17.2) o el texto libre. */
export const CAMPOS_MENU_DIA = [
  { key: 'sopa', label: 'Sopa', icon: Soup },
  { key: 'plato_fuerte', label: 'Plato fuerte', icon: UtensilsCrossed },
  { key: 'ensalada', label: 'Ensalada', icon: Salad },
  { key: 'jugo', label: 'Jugo', icon: CupSoda },
];

/** Nombre a mostrar de un campo: `<campo>_nombre` (API) || `mendia_<campo>_texto`. */
export const valorMenuDia = (fila, key) => fila?.[`${key}_nombre`] ?? fila?.[`mendia_${key}_texto`] ?? null;

/** Menú del día de hoy en Inicio (ancla #menu-del-dia del footer). Si no hay menú cargado, no se muestra. */
export default function MenuDelDiaHoy() {
  const hoy = todayEc();
  const { data, reload } = useAsync(() => MenuDia.dia(hoy).catch(() => null), [hoy], { clave: 'menudia:dia' });
  useCanal('menu:changed', () => reload());
  const campos = CAMPOS_MENU_DIA.map((c) => ({ ...c, valor: valorMenuDia(data, c.key) })).filter((c) => c.valor);
  if (!campos.length) return null;
  return (
    <section className="menu-dia-hoy" id="menu-del-dia" aria-labelledby="menu-dia-titulo">
      <div className="container">
        <h2 className="section-title" id="menu-dia-titulo">Menú del día</h2>
        <p className="muted" style={{ marginTop: '-0.5rem' }}>{fmtDateLong(hoy)}</p>
        <ul className="menu-dia-grid">
          {campos.map((c) => (
            <li key={c.key} className="menu-dia-item">
              <span className="mdi-icon"><c.icon size={20} aria-hidden="true" /></span>
              <span><small>{c.label}</small><strong>{c.valor}</strong></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
