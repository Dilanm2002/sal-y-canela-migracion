import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../stores/auth.store';

export function Login() {
  const { login, error, limpiarError } = useAuth();
  const nav = useNavigate();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    limpiarError();
    setEnviando(true);
    try {
      await login(usuario, password);
      nav('/');
    } catch {
      /* el error ya queda en el store */
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div style={{ minHeight: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
      <form
        onSubmit={onSubmit}
        style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '2.5rem', width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: '1rem' }}
      >
        <h1 style={{ fontFamily: "'Dancing Script', cursive", fontSize: '1.8rem', color: 'var(--brown-dark)', margin: 0, textAlign: 'center' }}>
          Sal <span style={{ color: 'var(--cinnamon)' }}>y</span> Canela
        </h1>
        <p style={{ textAlign: 'center', color: 'var(--text-muted)', margin: 0, fontSize: '0.9rem' }}>Inicia sesión para continuar</p>

        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text)' }}>
          Usuario o correo
          <input
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            required
            style={{ width: '100%', marginTop: '0.3rem', padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)', fontSize: '0.95rem' }}
          />
        </label>

        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text)' }}>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{ width: '100%', marginTop: '0.3rem', padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)', fontSize: '0.95rem' }}
          />
        </label>

        {error && (
          <p role="alert" style={{ color: '#dc2626', fontSize: '0.85rem', margin: 0 }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando}
          style={{ background: 'var(--cinnamon)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.75rem', fontWeight: 700, fontSize: '0.95rem', opacity: enviando ? 0.7 : 1 }}
        >
          {enviando ? 'Entrando…' : 'Iniciar Sesión'}
        </button>
      </form>
    </div>
  );
}
