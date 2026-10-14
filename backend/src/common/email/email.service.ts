import { Injectable } from '@nestjs/common';
import { Resend } from 'resend';

/**
 * Envío de correo con Resend — port LITERAL de migracion/server/src/services/email.service.ts
 * (reemplaza la Edge Function `enviar-nota-venta`). Asume que quien llama ya está autorizado
 * (la ruta exige caja:gestionar).
 *
 * Lanza `Error` con mensaje en español si falta RESEND_API_KEY o Resend rechaza el envío.
 * El controlador lo convierte en 502 (D1):
 *   try { await this.email.enviarNotaVenta(...) } catch (e) { throw new BadGatewayException((e as Error).message); }
 */
@Injectable()
export class EmailService {
  private resend: Resend | null = null;

  /** true si hay RESEND_API_KEY (para /health). */
  configurado(): boolean {
    return !!process.env.RESEND_API_KEY;
  }

  private cliente(): Resend {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY no configurada.');
    if (!this.resend) this.resend = new Resend(key);
    return this.resend;
  }

  async enviarNotaVenta(email: string, html: string, numNota?: string) {
    const { error } = await this.cliente().emails.send({
      from: 'Sal y Canela <notas@salycanela.lat>',
      to: email,
      subject: `Tu Nota de Venta${numNota ? ' ' + numNota : ''} — Sal y Canela`,
      html,
    });
    if (error) throw new Error(`No se pudo enviar el correo: ${error.message}`);
  }
}
