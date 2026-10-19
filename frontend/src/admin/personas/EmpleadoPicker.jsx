import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Users } from 'lucide-react';
import { ROL_LABEL } from '../../context/AuthContext';
import { initials, sinAcentos } from '../../utils/format';
import { useColorPersonal } from '../../components/staff/coloresPersonal';

const nombreDe = (r) => `${r?.usu_nombre ?? ''}${r?.usu_apellido ? ` ${r.usu_apellido}` : ''}`.trim() || r?.usu_usuario || 'Sin nombre';
const rolesDe = (r) => (r.roles ?? []).filter((x) => x !== 'usuario').map((x) => ROL_LABEL[x] ?? x).join(' · ');

function Avatar({ e, colorDe }) {
  if (!e || e.todos) return <span className="emp-pick__av emp-pick__av--todos" aria-hidden="true"><Users size={16} /></span>;
  return <span className="emp-pick__av" style={{ '--p-c': colorDe(e.usu_id) || 'var(--brown-mid)' }} aria-hidden="true">{initials(nombreDe(e))}</span>;
}

/**
 * Selector de empleado (reemplaza al <select> nativo): cada persona con su avatar y color (el mismo que
 * en Empleados), su @usuario —distingue a dos personas con el mismo nombre— y sus roles. Con buscador si
 * hay muchas. Teclado: ↑/↓ para moverse, Enter para elegir, Esc para cerrar (patrón listbox de WAI-ARIA).
 */
export default function EmpleadoPicker({ empleados, value, onChange, todos = false, id, invalid, describedBy, required }) {
  const colorDe = useColorPersonal();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState('');
  const [activo, setActivo] = useState(0);
  const caja = useRef(null);
  const lista = useRef(null);
  const listaId = useId();

  const opciones = useMemo(() => {
    const base = [...empleados].sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), 'es'));
    const t = sinAcentos(q.trim().toLowerCase());
    const filtradas = t ? base.filter((e) => sinAcentos(`${nombreDe(e)} ${e.usu_usuario ?? ''}`.toLowerCase()).includes(t)) : base;
    return [...(todos && !t ? [{ usu_id: '', todos: true }] : []), ...filtradas];
  }, [empleados, q, todos]);
  const elegido = empleados.find((e) => e.usu_id === value) ?? null;

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);
  useEffect(() => {
    if (abierto) setActivo(Math.max(0, opciones.findIndex((o) => (o.usu_id ?? '') === (value ?? ''))));
  }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lista.current?.querySelector(`[data-i="${activo}"]`)?.scrollIntoView({ block: 'nearest' }); }, [activo, abierto]);

  const elegir = (o) => {
    onChange(o.usu_id);
    setAbierto(false);
    setQ('');
    caja.current?.querySelector('.emp-pick__btn')?.focus();
  };
  const teclas = (e) => {
    if (!abierto && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setAbierto(true); return; }
    if (!abierto) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((i) => Math.min(opciones.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (opciones[activo]) elegir(opciones[activo]); }
    else if (e.key === 'Escape') { e.preventDefault(); setAbierto(false); }
    else if (e.key.length === 1 && empleados.length <= 6 && !e.ctrlKey && !e.metaKey) {
      // Sin buscador (pocos empleados): escribir salta al primero cuyo nombre empieza con lo tecleado
      tecleado.current = (Date.now() - tecleadoEn.current < 800 ? tecleado.current : '') + sinAcentos(e.key);
      tecleadoEn.current = Date.now();
      const i = opciones.findIndex((o) => !o.todos && sinAcentos(nombreDe(o)).startsWith(tecleado.current));
      if (i >= 0) setActivo(i);
    }
  };
  const tecleado = useRef('');
  const tecleadoEn = useRef(0);

  return (
    <div className={`emp-pick${abierto ? ' abierto' : ''}`} ref={caja} onKeyDown={teclas}>
      <button
        type="button"
        id={id}
        className={`emp-pick__btn${invalid ? ' invalido' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={listaId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {elegido || todos ? <Avatar e={elegido} colorDe={colorDe} /> : <span className="emp-pick__av emp-pick__av--vacio" aria-hidden="true" />}
        <span className="emp-pick__txt">
          <strong>{elegido ? nombreDe(elegido) : todos ? 'Todos los empleados' : 'Elige un empleado'}</strong>
          {elegido?.usu_usuario && <small>@{elegido.usu_usuario}</small>}
        </span>
        <ChevronDown size={18} className="emp-pick__chev" aria-hidden="true" />
      </button>
      {abierto && (
        <div className="emp-pick__panel">
          {empleados.length > 6 && (
            <div className="emp-pick__buscar">
              <Search size={16} aria-hidden="true" />
              <input
                autoFocus
                value={q}
                onChange={(e) => { setQ(e.target.value); setActivo(0); }}
                placeholder="Buscar por nombre o usuario"
                aria-label="Buscar empleado"
                aria-controls={listaId}
                aria-activedescendant={opciones[activo] ? `${listaId}-${activo}` : undefined}
              />
            </div>
          )}
          <ul className="emp-pick__lista" role="listbox" id={listaId} ref={lista} aria-label="Empleados">
            {opciones.length === 0 && <li className="emp-pick__vacio">Nadie coincide con «{q}»</li>}
            {opciones.map((o, i) => {
              const sel = (o.usu_id ?? '') === (value ?? '');
              const roles = o.todos ? '' : rolesDe(o);
              return (
                <li
                  key={o.usu_id || 'todos'}
                  id={`${listaId}-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={sel}
                  className={`emp-pick__op${i === activo ? ' activa' : ''}${sel ? ' sel' : ''}`}
                  onPointerEnter={() => setActivo(i)}
                  onClick={() => elegir(o)}
                >
                  <Avatar e={o} colorDe={colorDe} />
                  <span className="emp-pick__txt">
                    <strong>{o.todos ? 'Todos los empleados' : nombreDe(o)}</strong>
                    {!o.todos && <small>@{o.usu_usuario}{roles ? ` · ${roles}` : ''}</small>}
                  </span>
                  {sel && <Check size={18} className="emp-pick__ok" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
