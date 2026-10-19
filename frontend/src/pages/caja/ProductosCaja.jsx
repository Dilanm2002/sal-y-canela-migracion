import { useSearchParams } from 'react-router-dom';
import ProductosAdmin from '../../admin/ProductosAdmin';
import StockAdmin from '../../admin/StockAdmin';
import MenuDiaAdmin from '../../admin/MenuDiaAdmin';
import '../../styles/admin.css';

/**
 * Pestañas «Productos» y «Stock» de Caja: el cajero crea y edita platos y ajusta el stock sin entrar
 * al panel de administración (que tiene información sensible del negocio). Mismos módulos que el panel.
 */
export default function ProductosCaja({ seccion, onIrAStock }) {
  const [params] = useSearchParams();
  return (
    <div className="caja-productos">
      {seccion === 'menu' ? (
        // El cajero también registra el menú del día (mismo permiso que productos)
        <MenuDiaAdmin />
      ) : seccion === 'stock' ? (
        <StockAdmin key={params.get('buscar') ?? ''} />
      ) : (
        <ProductosAdmin onAjustarStock={onIrAStock} />
      )}
    </div>
  );
}
