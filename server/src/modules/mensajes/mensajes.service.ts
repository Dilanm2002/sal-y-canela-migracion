import type { FastifyInstance } from 'fastify';
import { exec, many, one } from '../../db/pool.js';

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_TEL_EC = /^(09\d{8}|0[2-7]\d{7})$/;

export class MensajesService {
  constructor(private readonly app: FastifyInstance) {}

  /** Formulario de contacto — mismas validaciones que vista.js, público con límite anti-spam (5 min por correo). */
  async enviar(dto: { nombre: string; email: string; telefono?: string; mensaje: string }) {
    if (!/^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/.test(dto.nombre ?? '')) throw this.app.httpErrors.badRequest('Nombre inválido.');
    if (!RE_EMAIL.test(dto.email ?? '')) throw this.app.httpErrors.badRequest('Correo inválido.');
    if (dto.telefono && !RE_TEL_EC.test(dto.telefono)) throw this.app.httpErrors.badRequest('Teléfono inválido.');
    if (!dto.mensaje || dto.mensaje.length < 10 || dto.mensaje.length > 500) throw this.app.httpErrors.badRequest('El mensaje debe tener entre 10 y 500 caracteres.');

    const reciente = await one('SELECT 1 FROM mensajes WHERE mens_email = lower($1) AND mens_enviado_en > now() - interval \'5 minutes\'', [dto.email]);
    if (reciente) throw this.app.httpErrors.tooManyRequests('Ya enviaste un mensaje hace poco. Intenta más tarde.');

    return one(
      `INSERT INTO mensajes (mens_nombre, mens_email, mens_telefono, mens_mensaje) VALUES ($1,$2,$3,$4) RETURNING mens_id`,
      [dto.nombre, dto.email.toLowerCase(), dto.telefono ?? null, dto.mensaje],
    );
  }

  listar() {
    return many('SELECT mens_id, mens_nombre, mens_email, mens_telefono, mens_mensaje, mens_leido, mens_enviado_en FROM mensajes ORDER BY mens_enviado_en DESC');
  }

  async marcarLeido(mensId: string) {
    await exec('UPDATE mensajes SET mens_leido = true WHERE mens_id = $1', [mensId]);
  }

  async contarNoLeidos(): Promise<number> {
    const r = await one<{ n: string }>('SELECT count(*)::int AS n FROM mensajes WHERE mens_leido = false');
    return Number(r?.n ?? 0);
  }
}
