import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CategoryIcon } from '../utils/icons';
import { STOCK_BAJO } from '../utils/negocio';
import { precioTxt } from './publico/catalogo';
import './publico/publico.css';

/**
 * Tarjeta de plato (02 §20.12): estructura `.a-card` de DescubreEC con la identidad de Sal y Canela.
 * - Badge de categoría con `--cat-c`, «Nuevo», y stock «Agotado» / «Quedan N» (04 §6.1).
 * - Toda la tarjeta abre el detalle; «Ordenar» agrega directo o abre el detalle si hay que elegir.
 * `plato` viene normalizado con `normalizarPlato` (components/publico/catalogo.js).
 */
export default function PlatoCard({ plato: p, index = 0, onVer, onOrdenar, nivelTitulo: TituloCard = 'h3' }) {
  const [imgError, setImgError] = useState(false);
  const bajo = !p.agotado && p.stock > 0 && p.stock <= STOCK_BAJO;
  const estiloCat = p.color ? { '--cat-c': p.color } : undefined;
  return (
    <article
      className={`a-card plato ${p.agotado ? 'a-card--agotado' : ''}`}
      style={{ animationDelay: `${Math.min(index, 12) * 0.05}s` }}
      aria-label={p.nombre}
    >
      <button type="button" className="a-card-link" onClick={() => onVer(p)}>
        <span className="sr-only">Ver detalle de {p.nombre}</span>
      </button>
      <div className="a-card-img">
        {p.imagen && !imgError ? (
          <img src={p.imagen} alt={`Foto de ${p.nombre}`} loading="lazy" decoding="async" width="600" height="450" onError={() => setImgError(true)} />
        ) : (
          <div className="a-card-ph"><CategoryIcon categoria={p.categoria} size={44} /></div>
        )}
        <div className="a-card-badges">
          <span className="badge badge-cat" style={estiloCat}>{p.categoria}</span>
          {p.nuevo && <span className="badge badge-nuevo">Nuevo</span>}
        </div>
        {p.agotado && <span className="stock-badge stock-badge--agotado">Agotado</span>}
        {bajo && <span className="stock-badge stock-badge--bajo">Quedan {p.stock}</span>}
      </div>
      <div className="a-card-body">
        <TituloCard className="a-card-title">{p.nombre}</TituloCard>
        {p.descripcion && <p className="a-card-desc">{p.descripcion}</p>}
        <p className="price">${precioTxt(p.precio)} <small>USD</small></p>
        <div className="a-card-foot">
          {p.tag && <span className="plato-tag">{p.tag}</span>}
          <button
            type="button"
            className="btn btn-sm btn-cta"
            onClick={() => onOrdenar(p)}
            disabled={p.agotado}
            aria-label={p.agotado ? `${p.nombre} agotado` : `Ordenar ${p.nombre}`}
          >
            {!p.agotado && <Plus size={16} aria-hidden="true" />} {p.agotado ? 'Agotado' : 'Ordenar'}
          </button>
        </div>
      </div>
    </article>
  );
}
