export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api/v1').replace(/\/$/, '');
const TOKEN_KEY = 'salycanela_token';

/**
 * Sesión POR PESTAÑA: el token vive en sessionStorage, que cada pestaña o ventana tiene propio.
 * Así la caja puede tener una pestaña como cajero y otra como mesero sin pisarse.
 */
try { localStorage.removeItem(TOKEN_KEY); } catch { /* versiones anteriores podían compartir el token */ }

export const tokenStore = {
  get: () => {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t) => {
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* modo privado */ }
  },
};

/** Error de API con los campos de Problem Details (RFC 7807). `message` = detail ?? message ?? error. */
export class ApiError extends Error {
  constructor({ status, title, detail, errors, code, intentosRestantes, reintentarEn }) {
    super(detail || title || 'Error inesperado');
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.code = code;
    // Login: intentos que quedan antes de la suspensión y segundos que faltan si ya está suspendido
    this.intentosRestantes = intentosRestantes;
    this.reintentarEn = reintentarEn;
    /** { campo: mensaje } para mostrar errores junto al input */
    this.fieldErrors = Object.fromEntries((errors ?? []).map((e) => [e.field, e.message]));
  }
}

/** Clave para el header Idempotency-Key: una por intento de operación (no por reintento). */
export const newIdempotencyKey = () =>
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/**
 * ¿Hay que descartar la Idempotency-Key tras este error? Solo ante un rechazo definitivo (4xx).
 * - Sin status (red) o 5xx: se conserva, el reintento es la MISMA operación.
 * - 409 IDEMPOTENCY_IN_PROGRESS: la primera petición sigue en curso; se conserva para no duplicar.
 * - 409 IDEMPOTENCY_CONFLICT: la clave ya se usó (la operación anterior sí llegó); se descarta,
 *   pero quien llama debe recargar el estado antes de permitir otro intento.
 */
export const descartarClaveIdem = (e) => !!e?.status && e.status < 500 && e.code !== 'IDEMPOTENCY_IN_PROGRESS';
export const esIdemEnCurso = (e) => e?.status === 409 && e?.code === 'IDEMPOTENCY_IN_PROGRESS';
export const esIdemConflicto = (e) => e?.status === 409 && e?.code === 'IDEMPOTENCY_CONFLICT';

const RETRIABLE = new Set([502, 503, 504]);
const MAX_RETRIES = 2;

/** Espera `ms` salvo que la petición se cancele. */
const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Abortado', 'AbortError')); }, { once: true });
  });

/** Mensaje legible de un cuerpo de error: Problem Details (detail) o formas heredadas (message / error). */
const textoError = (data) => {
  const m = data?.detail ?? data?.message ?? data?.error;
  return Array.isArray(m) ? m.join(' ') : m;
};

/** Convierte una respuesta no-ok en ApiError (y avisa si la sesión expiró). */
async function errorDe(res, token) {
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('auth:expired'));
  const espera = Number(res.headers.get('Retry-After'));
  return new ApiError({
    status: res.status,
    title: data?.title,
    detail:
      res.status === 429 && data?.code !== 'LOGIN_BLOQUEADO'
        ? `Hiciste demasiados intentos seguidos. Espera ${espera > 0 ? `${Math.ceil(espera / 60) > 1 ? `${Math.ceil(espera / 60)} minutos` : `${espera} segundos`}` : 'un momento'} y vuelve a intentarlo.`
        : textoError(data) ?? 'Ocurrió un error inesperado.',
    errors: data?.errors,
    code: data?.code,
    intentosRestantes: data?.intentosRestantes,
    reintentarEn: data?.reintentarEn,
  });
}

/**
 * fetch con JSON, token Bearer y errores normalizados.
 * Los GET (idempotentes) se reintentan con backoff exponencial ante fallos de red
 * o 502/503/504 transitorios (p. ej. el arranque en frío del servidor en Render).
 * @param {string} path  ruta relativa a /api/v1
 * @param {{method?:string, body?:any, idempotencyKey?:string, signal?:AbortSignal, form?:FormData}} opts
 */
/**
 * Peticiones en curso, para la barra de actividad de la interfaz (components/Actividad.jsx):
 * { enCurso: número, desde: ms en que empezó la tanda actual }.
 */
export const actividad = (() => {
  // escrituras: POST/PUT/PATCH/DELETE en curso (guardar, cobrar…), para decir «Guardando…» y no «Cargando…»
  // exito: { id, msg, t } al terminar bien una escritura (el círculo se pone verde con ese mensaje)
  let estado = { enCurso: 0, escrituras: 0, desde: 0, exito: null };
  let nExito = 0;
  let finEscritura = 0;
  const subs = new Set();
  const emitir = () => subs.forEach((f) => f());
  const set = (dn, dw, extra = {}) => {
    const n = Math.max(0, estado.enCurso + dn);
    estado = { ...estado, ...extra, enCurso: n, escrituras: Math.max(0, estado.escrituras + dw), desde: n > 0 && estado.enCurso === 0 ? Date.now() : estado.desde };
    emitir();
  };
  return {
    get: () => estado,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    seguir: (p, escritura = false, etiqueta = null) => {
      // Las recargas que siguen a un guardado son de fondo: no abren la ventana (el ✓ ya lo dijo)
      if (!escritura && Date.now() - finEscritura < 5000) return p;
      set(1, escritura ? 1 : 0, escritura ? { exito: null, etiqueta } : {});
      if (!escritura) return p.finally(() => set(-1, 0));
      return p.then(
        (v) => { finEscritura = Date.now(); set(-1, -1, { exito: { id: ++nExito, msg: null, t: Date.now(), etiqueta } }); return v; },
        (e) => { set(-1, -1, { exito: null }); throw e; },
      );
    },
    /**
     * Un toast de éxito justo después de guardar se muestra DENTRO del círculo verde (un solo aviso).
     * Devuelve true si lo tomó; si no, el toast se muestra normal.
     */
    /** Guardado sin ventana de «Guardando…»: al terminar bien, solo el ✓ con su mensaje. */
    discreto: (p) => p.then((v) => {
      finEscritura = Date.now();
      estado = { ...estado, exito: { id: ++nExito, msg: null, t: Date.now(), etiqueta: null } };
      emitir();
      return v;
    }),
    /** Espera a que se vea el ✓ antes de cerrar la ventana o cambiar de pantalla (todo a la vez). */
    pausaExito: () => new Promise((r) => setTimeout(r, 750)),
    /** Bienvenida al iniciar sesión o registrarse: se muestra ya en la pantalla del rol, cargada. */
    bienvenida: (msg) => {
      estado = { ...estado, exito: { id: ++nExito, msg, t: Date.now(), etiqueta: 'Iniciando sesión…' } };
      emitir();
    },
    /** Éxito que no viene de un guardado recién hecho (o con «Deshacer»): igual en la ventana central. */
    avisar: (msg, action = null) => {
      estado = { ...estado, exito: { id: ++nExito, msg, t: Date.now(), action } };
      emitir();
    },
    reclamarExito: (msg) => {
      if (!estado.exito || Date.now() - estado.exito.t > 1500 || estado.exito.msg) return false;
      estado = { ...estado, exito: { ...estado.exito, msg } };
      emitir();
      return true;
    },
  };
})();

/** Texto de la ventana de actividad según la operación (por defecto «Guardando…»). */
const ETIQUETAS_ACTIVIDAD = [
  [/^\/auth\/(login|google)/, 'Iniciando sesión…'],
  [/^\/auth\/(register|registro)/, 'Creando tu cuenta…'],
  [/\/cobrar$/, 'Cobrando…'],
  [/\/anular$/, 'Anulando…'],
  [/^\/pedidos$/, 'Enviando pedido…'],
];

/** GET en curso por (sesión, ruta): si otra parte de la pantalla pide lo mismo a la vez, espera la misma respuesta. */
const enVuelo = new Map();

export function api(path, opciones = {}) {
  const { method = 'GET', signal } = opciones;
  // silencioso: escrituras automáticas (suscripción push…) que no muestran la ventana de actividad
  if (opciones.silencioso) return pedir(path, opciones);
  // discreto: sin «Guardando…» ni «Conectando…»; solo el mensaje de confirmación al terminar
  if (opciones.discreto) return actividad.discreto(pedir(path, opciones));
  if (method !== 'GET' || signal) return actividad.seguir(pedir(path, opciones), method !== 'GET', ETIQUETAS_ACTIVIDAD.find(([re]) => re.test(path))?.[1] ?? null);
  const clave = `${tokenStore.get() ?? ''}|${path}`;
  if (enVuelo.has(clave)) return enVuelo.get(clave);
  const p = actividad.seguir(pedir(path, opciones)).finally(() => enVuelo.delete(clave));
  enVuelo.set(clave, p);
  return p;
}

async function pedir(path, { method = 'GET', body, idempotencyKey, signal, form } = {}) {
  const token = tokenStore.get();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const retries = method === 'GET' ? MAX_RETRIES : 0;
  // Si la petición ni siquiera llegó (fallo de red / arranque en frío), también se reintentan
  // el login y las operaciones con Idempotency-Key: repetirlas no duplica nada.
  const retriesRed = method === 'GET' || idempotencyKey || path === '/auth/login' ? MAX_RETRIES : 0;

  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        headers,
        body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
        signal,
        // Con sesión (personal/cliente) evitamos respuestas cacheadas para ver cambios al instante
        cache: token ? 'no-store' : 'default',
      });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (attempt < retriesRed) { await wait(400 * 2 ** attempt, signal); continue; }
      throw new ApiError({ status: 0, title: 'Sin conexión', detail: 'No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.' });
    }
    if (!RETRIABLE.has(res.status) || attempt >= retries) break;
    const retryAfter = Number(res.headers.get('Retry-After'));
    await wait(retryAfter > 0 && retryAfter <= 5 ? retryAfter * 1000 : 400 * 2 ** attempt, signal);
  }

  if (res.status === 204) return null;
  if (!res.ok) throw await errorDe(res, token);
  return res.json().catch(() => null);
}

/**
 * Descarga un binario autenticado (p. ej. /reports/export.xlsx) y lo guarda con `nombre`.
 * Si la respuesta no es ok, lanza ApiError con el cuerpo de error.
 */
export async function descargar(path, nombre) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' });
  } catch {
    throw new ApiError({ status: 0, title: 'Sin conexión', detail: 'No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.' });
  }
  if (!res.ok) throw await errorDe(res, token);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const qs = (params = {}) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const str = s.toString();
  return str ? `?${str}` : '';
};

// ── Endpoints (03 §17.2) ─────────────────────────────────────────────────
// Idempotency-Key OBLIGATORIA (D8): Pedidos.cobrar/dividir/anular, Caja.cerrar, Rrhh.pagar.
// Opcional: Pedidos.crear. Generar la clave con newIdempotencyKey() UNA vez por intento del usuario.

export const Auth = {
  /** `usuario` acepta nombre de usuario o correo. Respuesta: { token, expiraEn, usuario } */
  login: (usuario, password) => api('/auth/login', { method: 'POST', body: { usuario, password } }),
  /** { usuario, nombre, apellido?, email?, telefono?, password } → { token, expiraEn, usuario } */
  register: (data) => api('/auth/register', { method: 'POST', body: data }),
  /** Google (vía Supabase Auth): la API valida el access_token y devuelve la sesión del sistema. */
  google: (accessToken) => api('/auth/google', { method: 'POST', body: { access_token: accessToken } }),
  me: () => api('/auth/me'),
  logout: () => api('/auth/logout', { method: 'POST', silencioso: true }),
  /** Cambia el rol activo de la sesión (multi-rol). → { token, expiraEn, usuario } */
  switchRole: (rol) => api('/auth/switch-role', { method: 'POST', body: { rol }, silencioso: true }),
  changePassword: (actual, nueva) => api('/auth/change-password', { method: 'POST', body: { actual, nueva } }),
};

/** Catálogo público: categorías, ingredientes, mesas y platos (lectura pública; escritura catalogo:escribir). */
export const Catalogo = {
  categorias: () => api('/categorias'),
  /** { nombre (2..60), color? '#RRGGBB' } */
  crearCategoria: (data) => api('/categorias', { method: 'POST', body: data }),
  ingredientes: () => api('/ingredientes'),
  mesas: () => api('/mesas'),
  /** number[] con los números de mesa que tienen un pedido pendiente (pedidos:leer) */
  mesasOcupadas: () => api('/mesas/ocupadas'),
  /** estado: 'libre' | 'ocupada' | 'reservada' (pedidos:crear) */
  estadoMesa: (mesId, estado) => api(`/mesas/${mesId}/estado`, { method: 'PATCH', body: { estado } }),
  /** `todos` = incluir inactivos (requiere catalogo:escribir). Forma: 03 §17.4 */
  platos: (todos = false) => api(`/platos${todos ? '?todos=true' : ''}`),
  ingredientesDePlato: (platId) => api(`/platos/${platId}/ingredientes`),
};

/** Productos / platos del menú (03 §17.5). Alias de Catalogo.platos con CRUD. */
export const Platos = {
  list: (todos = false) => Catalogo.platos(todos),
  ingredientes: (platId) => Catalogo.ingredientesDePlato(platId),
  /** { catId?, categoria?, nombre, descripcion?, precio, imagen?, tag?, destacado?, permiteExcluir?, activo?, stockInicial?, ingredientes?: string[], gruposOpciones?: {nombre, opciones: string[]}[] } */
  create: (data) => api('/platos', { method: 'POST', body: data }),
  update: (platId, data) => api(`/platos/${platId}`, { method: 'PATCH', body: data }),
  /** Baja lógica (plat_activo = false). 204 */
  remove: (platId) => api(`/platos/${platId}`, { method: 'DELETE' }),
  /** { stock, disponible? } */
  ajustarStock: (platId, data) => api(`/platos/${platId}/stock`, { method: 'PATCH', body: data }),
  /** Sube la foto (data URL ya comprimida) a Supabase Storage → { url } */
  subirImagen: (imagen) => api('/platos/imagen', { method: 'POST', body: { imagen } }),
};

/** Menú del día (03 §17.6). */
export const MenuDia = {
  /** Fila del día o null */
  dia: (fecha) => api(`/menu-dia${qs({ fecha })}`),
  /** Array de filas entre fechas (registro mensual) */
  rango: (desde, hasta) => api(`/menu-dia${qs({ desde, hasta })}`),
  /** { fecha, sopa?, platoFuerte?, ensalada?, jugo? } (texto; el servidor resuelve el plato por nombre) */
  guardar: (data) => api('/menu-dia', { method: 'PUT', body: data }),
  eliminar: (fecha) => api(`/menu-dia/${fecha}`, { method: 'DELETE' }),
};

/** Pedidos (03 §17.3, §17.7, §17.8). Forma de Pedido: 03 §17.7 (montos como string). */
export const Pedidos = {
  /** DTO 03 §17.3: { items: [{ plat_id, cantidad, para_llevar?, exclusiones?: ing_id[], opciones?: [...] }], mesa?, paraLlevar?, nombre?, clienteNombre? } → { pedId, ped_subtotal, ped_total } */
  crear: (data, idem) => api('/pedidos', { method: 'POST', body: data, idempotencyKey: idem }),
  activos: () => api('/pedidos/activos'),
  /** { pendientes: Pedido[], cobrados: Pedido[] } del usuario de la sesión */
  mios: () => api('/pedidos/mios'),
  /** Cobrados del día con factura y pagos[] (caja:gestionar) */
  cobrados: (fecha) => api(`/pedidos/cobrados${qs({ fecha })}`),
  /** Cobrados y anulados del día (caja:gestionar) */
  historial: (fecha) => api(`/pedidos/historial${qs({ fecha })}`),
  /** Reemplaza TODAS las líneas de un pedido pendiente. Lista vacía = elimina el pedido ({ eliminado: true }). */
  editarItems: (pedId, items) => api(`/pedidos/${pedId}/items`, { method: 'PUT', body: { items } }),
  prioridad: (pedId, prioridad) => api(`/pedidos/${pedId}/prioridad`, { method: 'PATCH', body: { prioridad }, silencioso: true }),
  despachado: (pedId, despachado) => api(`/pedidos/${pedId}/despachado`, { method: 'PATCH', body: { despachado }, silencioso: true }),
  cambiarMesa: (pedId, numero) => api(`/pedidos/${pedId}/mesa`, { method: 'PATCH', body: { numero } }),
  /** estado: 'pendiente' | 'en_proceso' (pedidos:gestionar) */
  estado: (pedId, estado) => api(`/pedidos/${pedId}/estado`, { method: 'PATCH', body: { estado } }),
  /** Cocina: cuántas sopas del pedido ya salieron (0 o el valor anterior para deshacer). */
  sopas: (pedId, despachadas) => api(`/pedidos/${pedId}/sopas`, { method: 'PATCH', body: { despachadas }, silencioso: true }),
  /** Idempotency-Key obligatoria. Simple: { metodoId, monto?, cambio?, email? }; mixto: { pagos: [{ metodo_id, monto, cambio? }], email? } → { factId, factNumero, cobradoEn } */
  cobrar: (pedId, data, idem) => api(`/pedidos/${pedId}/cobrar`, { method: 'POST', body: data, idempotencyKey: idem }),
  /** Idempotency-Key obligatoria. items: [{ detpedId, cantidad }] que pasan al pedido hijo → { pedIdOriginal, pedIdNuevo } */
  dividir: (pedId, items, idem) => api(`/pedidos/${pedId}/dividir`, { method: 'POST', body: { items }, idempotencyKey: idem }),
  /** Idempotency-Key obligatoria. Repone stock. → { ok: true } */
  anular: (pedId, motivo, idem) => api(`/pedidos/${pedId}/anular`, { method: 'POST', body: { motivo }, idempotencyKey: idem }),
  /** { email, html (≤ 200 000), numNota? } (caja:gestionar) */
  enviarNota: (pedId, data) => api(`/pedidos/${pedId}/email-receipt`, { method: 'POST', body: data }),
};

/** Caja: resumen del día y cierre (caja:gestionar). */
export const Caja = {
  /** { fecha, ventas: {num_facturas,total,efectivo_neto,transferencia}, gastos: {efectivo,transferencia,externo,total} } */
  resumen: (fecha) => api(`/cash/summary${qs({ fecha })}`),
  /** Cierre guardado del día (con cerrado_por_nombre) o null */
  cierre: (fecha) => api(`/cash/close${qs({ fecha })}`),
  /** Idempotency-Key obligatoria. { fecha, fondoInicial, efectivoContado, notas? } */
  cerrar: (data, idem) => api('/cash/close', { method: 'POST', body: data, idempotencyKey: idem }),
};

/** Gastos (caja:gestionar). */
export const Gastos = {
  list: (desde, hasta) => api(`/gastos${qs({ desde, hasta })}`),
  /** { descripcion, monto (0.01..999.99), fecha?, hora?, categoriaId?, metodoPago?: 'efectivo'|'transferencia'|'externo' } */
  create: (data) => api('/gastos', { method: 'POST', body: data, discreto: true }),
  /** Solo gastos de hoy (409 si no) */
  remove: (gastId) => api(`/gastos/${gastId}`, { method: 'DELETE', discreto: true }),
  categorias: () => api('/gastos/categorias'),
  crearCategoria: (nombre) => api('/gastos/categorias', { method: 'POST', body: { nombre } }),
};

/** Empleados y clientes. */
/** Avisos personales guardados (multa por seudónimo…). */
export const Avisos = {
  mios: () => api('/notifications/mine', { silencioso: true }),
  leido: (id) => api(`/notifications/${id}/read`, { method: 'POST', silencioso: true }),
  /** Últimos 30, leídos o no (campanita) */
  recientes: () => api('/notifications/recent', { silencioso: true }),
  leerTodos: () => api('/notifications/read-all', { method: 'POST', silencioso: true }),
};

export const Empleados = {
  list: () => api('/employees'),
  /** Ids del personal (pedidos:leer), para el color de cada persona */
  personal: () => api('/employees/personal'),
  /** Meseros activos: { usu_id, usu_nombre, usu_apellido }[] (pedidos:leer) */
  meseros: () => api('/employees/meseros'),
  /** { usuario, password, nombre, apellido?, email?, telefono?, roles: string[], cargo?, fechaIngreso?, observaciones?, pagoDia? } → { empId, usuId } */
  create: (data) => api('/employees', { method: 'POST', body: data }),
  /** Parcial { usuario?, nombre?, apellido?, email?, telefono?, fechaIngreso?, cargo?, observaciones?, pagoDia?, roles?, activo? } (email/telefono null = borrar) */
  update: (empId, data) => api(`/employees/${empId}`, { method: 'PATCH', body: data }),
  /** El administrador le pone una contraseña nueva (cierra sus sesiones). 204 */
  restablecerPassword: (empId, password) => api(`/employees/${empId}/password`, { method: 'POST', body: { password } }),
  remove: (empId) => api(`/employees/${empId}`, { method: 'DELETE' }),
};

/** Clientes registrados (empleados:leer; cambiar estado: admin:full). */
export const Clientes = {
  list: () => api('/customers'),
  estado: (usuId, activo) => api(`/customers/${usuId}/estado`, { method: 'PATCH', body: { activo } }),
};

/** Asistencia propia (asistencia:propia) y listado (rrhh:gestionar). */
export const Asistencia = {
  /** { entrada, salida } | null */
  hoy: () => api('/attendance/today'),
  /** → { tipo: 'entrada'|'salida'|'completa', entrada, salida } */
  marcar: () => api('/attendance', { method: 'POST' }),
  list: (desde, hasta) => api(`/attendance${qs({ desde, hasta })}`),
  /** Mi trabajo del período: { asistencias, descuentos, aFavor } (sin pago ni ganancias) */
  mia: (desde, hasta) => api(`/attendance/mine${qs({ desde, hasta })}`),
};

/** Recursos humanos y nómina (rrhh:gestionar). `usuId` = usu_id del empleado. */
export const Rrhh = {
  adelantos: () => api('/employees/advances'),
  crearAdelanto: (usuId, data) => api(`/employees/${usuId}/advances`, { method: 'POST', body: data }),
  saldos: () => api('/employees/pending-balances'),
  crearSaldo: (usuId, data) => api(`/employees/${usuId}/pending-balances`, { method: 'POST', body: data }),
  descuentos: (desde, hasta, usuId) => api(`/employees/discounts${qs({ desde, hasta, usuId })}`),
  /** Solo si aún no se aplicó en una nómina (p. ej. una multa equivocada). 204 */
  eliminarDescuento: (descId) => api(`/employees/discounts/${descId}`, { method: 'DELETE' }),
  /** { monto > 0, motivo 2..200 } */
  crearDescuento: (usuId, data) => api(`/employees/${usuId}/discounts`, { method: 'POST', body: data }),
  /** → { dias, subtotal, descuentos, adelanto, saldoAnterior, total } */
  preview: (usuId, desde, hasta) => api(`/employees/${usuId}/payroll-preview${qs({ desde, hasta })}`),
  /** Idempotency-Key obligatoria. { desde, hasta, dias, subtotal, descuentos, adelanto, saldoAnterior, montoEntregado } */
  pagar: (usuId, data, idem) => api(`/employees/${usuId}/payroll`, { method: 'POST', body: data, idempotencyKey: idem }),
  pagos: (desde, hasta) => api(`/employees/payroll${qs({ desde, hasta })}`),
};

/** Mensajes del formulario de contacto. */
export const Mensajes = {
  /** Público: { nombre, email, telefono?, mensaje } → { mens_id } */
  send: (data) => api('/messages', { method: 'POST', body: data }),
  list: () => api('/messages'),
  leer: (mensId) => api(`/messages/${mensId}/read`, { method: 'PATCH' }),
  /** → { count } */
  noLeidos: () => api('/messages/unread-count'),
};

/** Recetas (lectura: empleados:leer o pedidos:gestionar; crear/eliminar: admin:full). */
export const Recetas = {
  list: () => api('/recipes'),
  get: (recId) => api(`/recipes/${recId}`),
  /** { titulo, secciones?: [{ nombre, orden?, ingredientes: [{ nombre, unidad?, cantidad?, orden? }] }] } */
  create: (data) => api('/recipes', { method: 'POST', body: data }),
  remove: (recId) => api(`/recipes/${recId}`, { method: 'DELETE' }),
};

/** Reportes (caja:gestionar en la API; el NAV los muestra solo con admin:full). */
export const Reportes = {
  /** { cobrados[], anulados[], gastos: { negocio, externos } } (05 §8.2) */
  periodo: (desde, hasta) => api(`/reports/periodo${qs({ desde, hasta })}`),
  /** Control de caja del día (05 §8.9) */
  cuadre: (fecha) => api(`/reports/cuadre${qs({ fecha })}`),
  /** Líneas clasificadas (Almuerzo / Segundo) para Consultas (05 §9.3) */
  consultas: (desde, hasta) => api(`/reports/consultas${qs({ desde, hasta })}`),
  dashboard: (desde, hasta) => api(`/reports/dashboard${qs({ desde, hasta })}`),
  ventas: (desde, hasta) => api(`/reports/sales${qs({ desde, hasta })}`),
  gastos: (desde, hasta) => api(`/reports/expenses${qs({ desde, hasta })}`),
  topPlatos: () => api('/reports/top-products'),
  utilidadMensual: () => api('/reports/monthly-profit'),
  conciliacion: (desde, hasta) => api(`/reports/cash-reconciliation${qs({ desde, hasta })}`),
  ventasPorHora: (desde, hasta) => api(`/reports/sales-by-hour${qs({ desde, hasta })}`),
  /** Excel del servidor (compatibilidad). Las pantallas nuevas generan el Excel en el frontend (admin/excel.js). */
  exportXlsx: (desde, hasta) => descargar(`/reports/export.xlsx${qs({ desde, hasta })}`, `reporte_${desde ?? ''}_${hasta ?? ''}.xlsx`),
};

/** Notificaciones push y llamado al mesero. */
export const Push = {
  /** { key: string | null } */
  clave: () => api('/push/vapid-public-key'),
  /** { endpoint, p256dh, auth } */
  suscribir: (data) => api('/push/subscribe', { method: 'POST', body: data, silencioso: true }),
  /** meseroId = usu_id o null (todos). Requiere caja:gestionar o pedidos:gestionar. */
  llamarMesero: (meseroId) => api('/tables/call-waiter', { method: 'POST', body: { meseroId: meseroId ?? undefined } }),
};

/** Payload del JWT (sin verificar la firma: solo para decisiones de la interfaz). */
function datosToken(token) {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

/**
 * Datos de la sesión que ya trae el token (nombre, roles, permisos). Se usan SOLO para pintar la
 * interfaz al instante mientras llega /auth/me; la firma la verifica el servidor en cada petición,
 * así que no dan acceso a nada. Si el token venció, no se usan.
 */
export function usuarioDelToken(token) {
  try {
    const p = datosToken(token);
    if (!p?.sub || (p.exp && p.exp * 1000 < Date.now())) return null;
    return { id: p.sub, nombre: p.nombre ?? '', email: p.email ?? null, roles: p.roles ?? [], rolActivo: p.rolActivo, scope: p.scope ?? [], _provisional: true };
  } catch {
    return null;
  }
}

/** Rendimiento: la sesión se valida en paralelo con la descarga del resto de la página. */
export const sesionInicial = tokenStore.get() ? api('/auth/me') : null;
sesionInicial?.catch(() => {}); // el error lo maneja AuthContext
