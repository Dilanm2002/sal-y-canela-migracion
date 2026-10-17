import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarRange, DollarSign, EyeOff, Hash, Info, LayoutGrid, PackageX, Receipt, UserCheck, Users, UtensilsCrossed } from 'lucide-react';

/** Ícono y tono de cada dato del resumen según su etiqueta (agotados en rojo, ocultos en gris…). */
const TONOS_RESUMEN = [
  [/agotad/i, PackageX, 'danger'],
  [/stock bajo/i, AlertTriangle, 'warn'],
  [/ocult/i, EyeOff, 'neutral'],
  [/categor/i, LayoutGrid, 'info'],
  [/plato|producto/i, UtensilsCrossed, 'brand'],
  [/activo/i, UserCheck, 'ok'],
  [/emplead|cliente|usuario/i, Users, 'brand'],
  [/pedido|cobrad|nota|factura/i, Receipt, 'brand'],
  [/\d{2}\/\d{2}|semana|mes|hoy|período|periodo/i, CalendarRange, 'info'],
];
const tonoResumen = (valor, etiqueta) => {
  const t = TONOS_RESUMEN.find(([re]) => re.test(etiqueta || valor));
  if (t) return { Icono: t[1], tono: t[2] };
  return String(valor).startsWith('$') ? { Icono: DollarSign, tono: 'ok' } : { Icono: Hash, tono: 'brand' };
};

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
          const { Icono, tono } = tonoResumen(m ? m[1] : t, m ? m[2] : t);
          // Un 0 en agotados/ocultos/stock bajo no es alarma: se muestra en gris
          const cero = m && /^\$?0(?:[.,]0+)?$/.test(m[1]) && tono !== 'brand' && tono !== 'info';
          return (
            <li key={i} className={`adm-resumen__chip tono-${cero ? 'neutral' : tono}`}>
              <span className="adm-resumen__ico" aria-hidden="true"><Icono size={16} /></span>
              <span className="adm-resumen__txt">
                {m ? <><strong>{m[1]}</strong>{m[2] && <span> {m[2]}</span>}</> : t}
              </span>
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
