import { Link } from 'react-router-dom';

/**
 * Piezas compartidas por todos los módulos del panel (una sola implementación).
 * Estilos en styles/admin.css (.adm-kpi*, .table-wrap).
 */

/**
 * KPI con ícono y tono (patrón DescubreEC). Tonos: brand · cin · info · ok · warn · cta.
 * Con `to` es un enlace al módulo; `loading` muestra «—»; `note` es una línea informativa debajo.
 */
export function Kpi({ icon: Icon, tone = 'brand', value, label, to, loading = false, note, valueClass = '' }) {
  const content = (
    <>
      {Icon && <span className={`adm-kpi-icon ${tone}`}><Icon size={22} aria-hidden="true" /></span>}
      <span>
        <span className={`adm-kpi-val ${valueClass}`.trim()}>{loading ? '—' : value}</span>
        <span className="adm-kpi-lbl">{label}</span>
        {note && <span className="adm-kpi-note">{note}</span>}
      </span>
    </>
  );
  return to
    ? <Link to={to} className={`adm-kpi tone-${tone}`}>{content}</Link>
    : <div className={`adm-kpi tone-${tone}`}>{content}</div>;
}

/** Tabla accesible con scroll horizontal propio (plantilla 02 §8.2). */
export function Tabla({ caption, children, alta = false, className = '' }) {
  return (
    <div className={`table-wrap${alta ? ' table-wrap-alta' : ''}`} tabIndex={0} role="region" aria-label={`Tabla desplazable: ${caption}`}>
      <table className={`table ${className}`.trim()}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

/** Esqueleto de carga para tablas y listas. */
export const SkeletonBloque = ({ alto = 260 }) => (
  <div className="skeleton" style={{ height: alto, borderRadius: 16 }} aria-hidden="true" />
);
