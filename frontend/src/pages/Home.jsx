import { usePageTitle } from '../components/ui';
import Carta, { useVistaCarta } from '../components/publico/Carta';
import ContactoSection from '../components/publico/ContactoSection';
import MenuDelDiaHoy from '../components/publico/MenuDelDiaHoy';
import { LEMA_NEGOCIO } from '../utils/negocio';
import '../components/publico/publico.css';

/**
 * Inicio (04 §6.1, 02 §20.12): hero de Sal y Canela, barra de categorías (Destacados primero),
 * menú del día de hoy, carta y Contáctanos (solo en Destacados y sin búsqueda, como el estático).
 * El carrito «Mi Orden» lo monta PublicLayout (CartDrawer).
 */
export default function Home() {
  usePageTitle(null);
  const { enPortada } = useVistaCarta();
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-corners" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="container">
          <h1 id="hero-title">Sabor que <em>enamora el alma</em></h1>
          <div className="hero-sep" aria-hidden="true">
            <span className="hero-sep__line" /><span className="hero-sep__gem" /><span className="hero-sep__line" />
          </div>
          <p className="hero-desc">{LEMA_NEGOCIO}</p>
        </div>
      </section>

      <Carta>
        {enPortada && <MenuDelDiaHoy />}
      </Carta>

      {enPortada && <ContactoSection />}
    </>
  );
}
