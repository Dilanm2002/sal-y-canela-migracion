import { useSearchParams } from 'react-router-dom';
import ProductosAdmin from '../../admin/ProductosAdmin';
import StockAdmin from '../../admin/StockAdmin';
import '../../styles/admin.css';

/**
 * Pestañas «Productos» y «Stock» de Caja: el cajero crea y edita platos y ajusta el stock sin entrar
 * al panel de administración (que tiene información sensible del negocio). Mismos módulos que el panel.
 */
export default function ProductosCaja({ seccion, onIrAStock }) {
  const [params] = useSearchParams();
  return (
    <div className="caja-productos">
      {seccion === 'stock' ? (
        <StockAdmin key={params.get('buscar') ?? ''} />
      ) : (
        <ProductosAdmin onAjustarStock={onIrAStock} />
      )}
    </div>
  );
}
