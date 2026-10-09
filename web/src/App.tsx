import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Header } from './components/Header';
import { Menu } from './pages/Menu/Menu';
import { Login } from './pages/Auth/Login';
import { Cashier } from './pages/Cashier/Cashier';
import { useAuth } from './stores/auth.store';

export default function App() {
  const { restaurarSesion, loading } = useAuth();

  useEffect(() => {
    restaurarSesion();
  }, [restaurarSesion]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--brown-dark)', color: 'var(--cream)' }}>
        <span style={{ fontFamily: "'Dancing Script', cursive", fontSize: '2rem' }}>Sal y Canela…</span>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Header />
      <Routes>
        <Route path="/" element={<Menu />} />
        <Route path="/login" element={<Login />} />
        <Route path="/caja" element={<Cashier />} />
      </Routes>
    </BrowserRouter>
  );
}
