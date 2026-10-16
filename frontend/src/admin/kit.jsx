import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';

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

/**
 * Resumen del módulo bajo la barra superior. Un texto con «·» («108 platos · 57 ocultos») se muestra
 * como pastillas con el número destacado; una frase suelta, como nota con ícono. Así deja de parecer
 * una línea de información preliminar.
 */
export function ResumenModulo({ texto, vivo = false }) {
  const partes = String(texto ?? '').split(' · ').map((t) => t.trim()).filter(Boolean);
  const esDato = (t) => /^[$\d]/.test(t);
  if (partes.length > 1 || (partes.length === 1 && esDato(partes[0]))) {
    return (
      <ul className="adm-resumen" aria-live={vivo ? 'polite' : undefined}>
        {partes.map((t, i) => {
          const m = /^([$\d][\d.,/$]*(?:\s+al\s+[\d/]+)?)\s*(.*)$/.exec(t);
          return (
            <li key={i} className="adm-resumen__chip">
              {m ? <><strong>{m[1]}</strong>{m[2] && <span> {m[2]}</span>}</> : <span>{t}</span>}
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <p className="adm-resumen-nota" aria-live={vivo ? 'polite' : undefined}>
      <Info size={16} aria-hidden="true" /> {texto}
    </p>
  );
}
