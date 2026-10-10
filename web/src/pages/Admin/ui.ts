import type { CSSProperties } from 'react';

/** Kit de estilos compartido del panel Admin — mismo criterio que el resto
 * del frontend (inline styles con tokens CSS de styles/tokens.css, sin
 * librería de componentes). Centralizado acá para que los 12 módulos del
 * panel se vean consistentes entre sí. */
export const ui = {
  page: { maxWidth: 1200, margin: '0 auto', padding: '2rem 1.5rem' } as CSSProperties,
  h1: { fontFamily: "'Dancing Script', cursive", color: 'var(--brown-dark)', fontSize: '1.8rem', margin: '0 0 1.25rem' } as CSSProperties,
  card: { background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '1.25rem' } as CSSProperties,
  kpiRow: { display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' } as CSSProperties,
  kpi: { background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '1rem 1.5rem', minWidth: 160 } as CSSProperties,
  kpiVal: { fontSize: '1.6rem', fontWeight: 700, color: 'var(--brown-dark)' } as CSSProperties,
  kpiLabel: { fontSize: '0.8rem', color: 'var(--text-muted)' } as CSSProperties,
  toolbar: { display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap' } as CSSProperties,
  input: { padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)', fontFamily: 'inherit', fontSize: '0.9rem' } as CSSProperties,
  select: { padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)', fontFamily: 'inherit', fontSize: '0.9rem', background: 'var(--white)' } as CSSProperties,
  label: { fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.75rem' } as CSSProperties,
  table: { width: '100%', borderCollapse: 'collapse' as const, background: 'var(--white)', borderRadius: 'var(--radius)', overflow: 'hidden', boxShadow: 'var(--shadow)' } as CSSProperties,
  th: { textAlign: 'left' as const, padding: '0.75rem 1rem', fontSize: '0.75rem', textTransform: 'uppercase' as const, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', background: 'var(--cream-dk)' } as CSSProperties,
  td: { padding: '0.7rem 1rem', fontSize: '0.88rem', borderBottom: '1px solid var(--border)' } as CSSProperties,
  btn: { background: 'var(--cinnamon)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.6rem 1.2rem', fontWeight: 700, fontSize: '0.88rem' } as CSSProperties,
  btnGhost: { background: 'var(--cream-dk)', border: '1.5px solid var(--border)', borderRadius: 999, padding: '0.55rem 1.1rem', fontWeight: 600, color: 'var(--brown-dark)', fontSize: '0.85rem' } as CSSProperties,
  btnDanger: { background: 'none', border: '1.5px solid #dc2626', color: '#dc2626', borderRadius: 999, padding: '0.5rem 0.9rem', fontWeight: 600, fontSize: '0.82rem' } as CSSProperties,
  btnSm: { background: 'var(--brown-dark)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.4rem 0.9rem', fontWeight: 600, fontSize: '0.78rem' } as CSSProperties,
  badge: { display: 'inline-block', borderRadius: 999, padding: '0.2rem 0.6rem', fontSize: '0.72rem', fontWeight: 700 } as CSSProperties,
  empty: { color: 'var(--text-muted)', textAlign: 'center' as const, padding: '3rem' } as CSSProperties,
  error: { color: '#dc2626', fontSize: '0.85rem', fontWeight: 600 } as CSSProperties,
  success: { color: 'var(--cinnamon)', fontWeight: 600, fontSize: '0.9rem' } as CSSProperties,
  modalOverlay: { position: 'fixed' as const, inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' } as CSSProperties,
  modalBackdrop: { position: 'absolute' as const, inset: 0, background: 'rgba(0,0,0,.45)' } as CSSProperties,
  modalBox: { position: 'relative' as const, background: 'var(--white)', borderRadius: 'var(--radius)', padding: '1.75rem', width: 'min(460px, 92vw)', maxHeight: '88vh', overflowY: 'auto' as const, boxShadow: 'var(--shadow)' } as CSSProperties,
  modalTitle: { margin: '0 0 1rem', color: 'var(--brown-dark)', fontFamily: "'Dancing Script', cursive", fontSize: '1.4rem' } as CSSProperties,
};

export const money = (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`;
export const fecha = (v: unknown) => (v ? String(v).slice(0, 10) : '—');
