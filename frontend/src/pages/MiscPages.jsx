import { Link } from 'react-router-dom';
import { BookOpen, Home } from 'lucide-react';
import { usePageTitle } from '../components/ui';

// Ingresar / Registro ya no son páginas: son un modal (components/AuthModal.jsx), como el sitio en producción.

// ── 404 ──────────────────────────────────────────────────────────────────
export function NotFound() {
  usePageTitle('Página no encontrada');
  return (
    <div className="container not-found">
      <div className="big" aria-hidden="true">404</div>
      <h1 style={{ fontSize: '1.8rem' }}>Este plato no está en la carta</h1>
      <p className="muted">La página que buscas no existe o fue movida.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link to="/" className="btn btn-primary"><Home size={18} aria-hidden="true" /> Ir al inicio</Link>
        <Link to="/menu" className="btn"><BookOpen size={18} aria-hidden="true" /> Ver la carta</Link>
      </div>
    </div>
  );
}
