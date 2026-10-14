import { usePageTitle } from '../components/ui';
import ContactoSection from '../components/publico/ContactoSection';

/** /contacto: la misma sección «Contáctanos» de Inicio como página propia (04 §6.3). */
export default function Contacto() {
  usePageTitle('Contacto');
  return <ContactoSection titulo="h1" />;
}
