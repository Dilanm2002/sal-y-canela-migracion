import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Header } from './components/Header';
import { Menu } from './pages/Menu/Menu';
import { Login } from './pages/Auth/Login';
import { Cashier } from './pages/Cashier/Cashier';
import { Kitchen } from './pages/Kitchen/Kitchen';
import { AdminLayout } from './pages/Admin/AdminLayout';
import { Dashboard } from './pages/Admin/Dashboard';
import { Productos } from './pages/Admin/Productos';
import { Pedidos } from './pages/Admin/Pedidos';
import { Stock } from './pages/Admin/Stock';
import { MenuDia } from './pages/Admin/MenuDia';
import { Recetas } from './pages/Admin/Recetas';
import { Empleados } from './pages/Admin/Empleados';
import { Clientes } from './pages/Admin/Clientes';
import { Rrhh } from './pages/Admin/Rrhh';
import { Reportes } from './pages/Admin/Reportes';
import { Gastos } from './pages/Admin/Gastos';
import { Mensajes } from './pages/Admin/Mensajes';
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
        <Route path="/cocina" element={<Kitchen />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="productos" element={<Productos />} />
          <Route path="pedidos" element={<Pedidos />} />
          <Route path="stock" element={<Stock />} />
          <Route path="menu-dia" element={<MenuDia />} />
          <Route path="recetas" element={<Recetas />} />
          <Route path="empleados" element={<Empleados />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="rrhh" element={<Rrhh />} />
          <Route path="reportes" element={<Reportes />} />
          <Route path="gastos" element={<Gastos />} />
          <Route path="mensajes" element={<Mensajes />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
