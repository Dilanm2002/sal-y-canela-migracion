import { usePageTitle } from '../components/ui';
import Carta from '../components/publico/Carta';
import { TODOS } from '../components/publico/catalogo';
import '../components/publico/publico.css';

/**
 * Carta completa sin hero (02 §20.2, §20.12). Filtros en la URL: `?q=` y `?categoria=`
 * (por defecto «Todos»). Misma barra de categorías y tarjetas que Inicio.
 */
export default function Menu() {
  usePageTitle('Carta');
  return <Carta filtroInicial={TODOS} titulo="h1" id="carta" />;
}
