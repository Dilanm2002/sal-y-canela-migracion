import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { EVENTO_ASISTENCIA } from '../utils/avisos';
import { AlarmClock, Check, CheckCircle2, ClockArrowDown as Salida, ClockArrowUp as Entrada, Receipt, Repeat, UtensilsCrossed } from 'lucide-react';
import { Asistencia } from '../api/client';
import { ROL_LABEL, useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fmtDateLong, fmtHora, horaEc, todayEc } from '../utils/format';

/** «3 h 05 min» / «45 min» entre la entrada y ahora. */
const duracion = (desde) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(desde).getTime()) / 60000));
  if (!Number.isFinite(min)) return '';
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};
import { INICIO_POR_ROL, SCOPES, STAFF_PANTALLAS } from '../utils/scopes';
import { Spinner, useConfirm } from './ui';

/**
 * Estado de asistencia COMPARTIDO por todas las instancias del botón (sidebar + topbar del panel,
 * header + drawer del sitio, cabecera de Caja). Antes cada una tenía su propio `hoy` y su bloqueo
 * de 10 s, así que el botón desfasado permitía marcar la salida justo después de la entrada.
 * { usuario, hoy: undefined (cargando) | null (sin registro) | { entrada, salida }, busy, bloqueado }
 */
/** Último estado conocido por usuario y día: al reabrir el menú se ve al instante el botón correcto. */
const CLAVE_ASIS = 'salycanela_asistencia';
const leerAsis = (usuario) => {
  try { const c = JSON.parse(localStorage.getItem(CLAVE_ASIS) || 'null'); return c?.usuario === usuario ? c.hoy : undefined; } catch { return undefined; }
};
const guardarAsis = (usuario, hoy) => {
  try { localStorage.setItem(CLAVE_ASIS, JSON.stringify({ usuario, hoy })); } catch { /* sin almacenamiento: solo se pierde el atajo */ }
};

const asistenciaStore = (() => {
  let estado = { usuario: null, hoy: undefined, busy: false, bloqueado: false };
  let carga = null;
  let timer = null;
  const subs = new Set();
  const set = (parcial) => {
    estado = { ...estado, ...parcial };
    if ('hoy' in parcial && estado.usuario && estado.hoy !== undefined) guardarAsis(estado.usuario, estado.hoy);
    subs.forEach((f) => f());
  };
  return {
    get: () => estado,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    set,
    /** Carga /attendance/today una sola vez por usuario (y otra vez si cambia de usuario). */
    cargar: (usuario) => {
      if (estado.usuario === usuario && (estado.hoy !== undefined || carga)) return;
      clearTimeout(timer);
      // Se muestra lo último que se sabía (si hay) mientras se confirma con el servidor
      set({ usuario, hoy: leerAsis(usuario), busy: false, bloqueado: false });
      const actual = Asistencia.hoy()
        .then((r) => { if (estado.usuario === usuario) set({ hoy: r ?? null }); })
        .catch(() => { if (estado.usuario === usuario) set({ hoy: null }); })
        .finally(() => { if (carga === actual) carga = null; });
      carga = actual;
    },
    bloquear: (ms) => {
      clearTimeout(timer);
      set({ bloqueado: true });
      timer = setTimeout(() => set({ bloqueado: false }), ms);
    },
  };
})();

/**
 * «Marcar asistencia» (02 §20.9, index.html L4536-4660). Solo con asistencia:propia.
 * Muestra «Marcar entrada», «Marcar salida» o «Asistencia de hoy completa» según /attendance/today.
 * `className`: clases del botón (en el header oscuro '', en el panel 'btn btn-sm').
 */
export function AsistenciaButton({ className = 'btn btn-sm', compacto = false }) {
  const { user, hasScope } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { hoy, busy, bloqueado, usuario } = useSyncExternalStore(asistenciaStore.subscribe, asistenciaStore.get);
  const permitido = hasScope(SCOPES.ASISTENCIA_PROPIA);
  const uid = user?.id ? `${user.id}:${todayEc()}` : null; // por usuario y día (recarga al cambiar de día)

  useEffect(() => {
    if (permitido && uid) asistenciaStore.cargar(uid);
  }, [permitido, uid]);

  if (!permitido) return null;
  const propio = usuario === uid ? hoy : undefined;
  const completa = !!(propio?.entrada && propio?.salida);
  const tipo = propio?.entrada ? 'salida' : 'entrada';

  const marcar = async () => {
    const entrada = tipo === 'entrada';
    const ok = await confirm({
      title: `¿Deseas registrar tu hora de ${tipo}?`,
      icono: entrada ? <AlarmClock size={34} strokeWidth={2.2} /> : <Salida size={32} strokeWidth={2.2} />,
      tono: tipo,
      message: (
        <>
          <span className="asis-hora" aria-label={`Se registrará la hora actual: ${horaEc()}`}>
            <span className="asis-hora__lbl">{entrada ? 'Hora de entrada' : 'Hora de salida'}</span>
            <span className="asis-hora__val">{horaEc()}</span>
            <span className="asis-hora__fecha">{fmtDateLong(todayEc())}</span>
          </span>
          {/* Salida: entrada → salida y cuánto tiempo trabajó, cada dato en su lugar */}
          {!entrada && propio?.entrada && (
            <span className="asis-jornada">
              <span className="asis-jornada__dato"><span>Entrada</span><strong>{fmtHora(propio.entrada)}</strong></span>
              <span className="asis-jornada__flecha" aria-hidden="true">→</span>
              <span className="asis-jornada__dato"><span>Salida</span><strong>{horaEc()}</strong></span>
              <span className="asis-jornada__total">Jornada de {duracion(propio.entrada)}</span>
            </span>
          )}
        </>
      ),
      confirmText: 'Sí, registrar',
    });
    // Otra instancia pudo marcar mientras el diálogo estaba abierto
    const e0 = asistenciaStore.get();
    if (!ok || e0.busy || e0.bloqueado) return;
    asistenciaStore.set({ busy: true });
    try {
      const r = await Asistencia.marcar();
      const previo = asistenciaStore.get().hoy;
      asistenciaStore.set({ hoy: { entrada: r?.entrada ?? previo?.entrada, salida: r?.salida ?? null } });
      window.dispatchEvent(new Event(EVENTO_ASISTENCIA)); // «Mi trabajo» se actualiza sin recargar
      toast(r?.tipo === 'salida' ? 'Salida registrada' : r?.tipo === 'completa' ? 'Tu asistencia de hoy ya estaba completa' : 'Entrada registrada', 'success');
      // Evita marcar la salida por error justo después de la entrada (en TODOS los botones)
      if (r?.tipo === 'entrada') asistenciaStore.bloquear(10_000);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      asistenciaStore.set({ busy: false });
    }
  };

  // Aún sin saber si ya marcó la entrada: un hueco neutro (no «Marcar entrada» que luego cambia a «salida»)
  if (propio === undefined) {
    return (
      <span className={`${className} asis-cargando`} aria-busy="true" aria-label="Cargando asistencia">
        <Spinner />
        {!compacto && <span>Asistencia…</span>}
      </span>
    );
  }

  const Icon = completa ? CheckCircle2 : tipo === 'salida' ? Salida : Entrada;
  const texto = completa ? 'Asistencia de hoy completa' : tipo === 'salida' ? 'Marcar salida' : 'Marcar entrada';
  // Completa: etiqueta de estado con check verde (no un botón apagado que parece roto), como el estático
  if (completa && !compacto) {
    return (
      <div className="asis-ok" role="status">
        <span className="asis-ok__ico" aria-hidden="true"><Check size={16} strokeWidth={3} /></span>
        <span className="asis-ok__txt">
          <strong>Asistencia de hoy completa</strong>
          <span>Entrada {fmtHora(propio.entrada)} · Salida {fmtHora(propio.salida)}</span>
        </span>
      </div>
    );
  }
  if (completa) {
    return (
      <span className={`${className} asis-completa`} role="status" aria-label={compacto ? texto : undefined} data-tip={compacto ? `Entrada ${fmtHora(propio.entrada)} · salida ${fmtHora(propio.salida)}` : undefined}>
        <CheckCircle2 size={16} aria-hidden="true" />
        {!compacto && <span>{texto}</span>}
      </span>
    );
  }
  return (
    <button type="button" className={className} onClick={marcar} disabled={propio === undefined || completa || busy || bloqueado} aria-label={compacto ? texto : undefined} data-tip={compacto ? texto : undefined}>
      {busy ? <Spinner /> : <Icon size={16} aria-hidden="true" />}
      {!compacto && <span>{texto}</span>}
    </button>
  );
}

/**
 * «Cambiar a Mesero/Caja…» (02 §20.9). Solo si el usuario tiene más de un rol.
 * Llama a switch-role y lleva a la pantalla de inicio del rol nuevo.
 */
export function CambiarRolButtons({ className = 'btn btn-sm', onDone }) {
  const { user, switchRole, hasScope } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  // Solo los roles cuya pantalla NO se puede abrir con el rol actual: si ya ves Caja y Mesero,
  // «Cambiar a Mesero» sobra (se entra desde el menú)
  const alcanzable = (rol) => {
    if (rol === 'administrador') return hasScope(SCOPES.ADMIN);
    const p = STAFF_PANTALLAS[{ cajero: 'caja', mesero: 'mesero', cocinero: 'cocina' }[rol]];
    return p ? p.puede({ hasScope, user }) : true;
  };
  const otros = (user?.roles ?? []).filter((r) => r !== user?.rolActivo && r !== 'usuario' && !alcanzable(r));
  if (!user || !otros.length) return null;

  const cambiar = async (rol) => {
    setBusy(rol);
    try {
      const u = await switchRole(rol);
      toast(`Ahora estás en modo ${ROL_LABEL[u.rolActivo] ?? u.rolActivo}`, 'success');
      onDone?.();
      navigate(INICIO_POR_ROL[u.rolActivo] ?? '/');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return otros.map((rol) => {
    const Icon = rol === 'mesero' ? UtensilsCrossed : rol === 'cajero' ? Receipt : Repeat;
    return (
      <button key={rol} type="button" className={className} onClick={() => cambiar(rol)} disabled={!!busy}>
        {busy === rol ? <Spinner /> : <Icon size={16} aria-hidden="true" />}
        <span>Cambiar a {ROL_LABEL[rol] ?? rol}</span>
      </button>
    );
  });
}
