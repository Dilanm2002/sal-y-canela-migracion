/**
 * Las variables VITE_* se copian dentro del JavaScript que descarga cualquier visitante: son
 * PÚBLICAS. Esta revisión detiene el build si una parece un secreto (p. ej. la clave service_role
 * de Supabase, una clave privada o una contraseña), para que nunca se publique por error.
 */

/** Decodifica la parte central de un JWT (sin validar la firma) o devuelve null. */
function payloadJwt(valor) {
  const partes = String(valor).split('.');
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** Devuelve los problemas encontrados (vacío = ninguna variable pública parece secreta). */
export function secretosEnVariablesPublicas(env) {
  const problemas = [];
  for (const [clave, valor] of Object.entries(env)) {
    if (!clave.startsWith('VITE_') || !valor) continue;
    const v = String(valor);
    if (/SECRET|PASSWORD|PRIVATE|SERVICE_ROLE|TOKEN/i.test(clave)) problemas.push(`${clave}: el nombre indica un secreto`);
    else if (payloadJwt(v)?.role === 'service_role') problemas.push(`${clave}: es la clave service_role de Supabase (secreta)`);
    else if (/^(sb_secret_|sk_live_|sk_test_|re_[A-Za-z0-9]{20,})/.test(v)) problemas.push(`${clave}: tiene formato de clave secreta`);
    else if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(v)) problemas.push(`${clave}: contiene una clave privada`);
    else if (/^postgres(ql)?:\/\/[^:]+:[^@]+@/.test(v)) problemas.push(`${clave}: es una cadena de conexión con contraseña`);
  }
  return problemas;
}
