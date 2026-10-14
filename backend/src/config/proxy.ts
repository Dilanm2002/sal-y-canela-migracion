/**
 * Valor de `trust proxy` de Express a partir de TRUST_PROXY.
 * - vacío: se confía en X-Forwarded-For solo en Vercel (1 salto); en otro caso no.
 * - "false" / "0": nunca.
 * - número: cantidad de saltos de proxy (Render: TRUST_PROXY=1, obligatorio).
 * - texto: lista/subred que entiende Express ("loopback", "10.0.0.0/8"…).
 */
export function confianzaProxy(valor: string | undefined, enVercel: boolean): number | string | false {
  const v = valor?.trim();
  if (!v) return enVercel ? 1 : false;
  if (/^(false|0)$/i.test(v)) return false;
  return /^\d+$/.test(v) ? Number(v) : v;
}
