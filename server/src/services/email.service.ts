import { Resend } from 'resend';

/**
 * Reemplaza la Edge Function `enviar-nota-venta`. Antes la sesión se
 * validaba a mano contra sesiones_staff dentro de la función — acá ya no
 * hace falta: la ruta exige `requireAuth(SCOPES.CAJA_GESTIONAR)` antes de
 * llegar aquí, así que este servicio asume que quien llama ya está
 * autorizado.
 */
export class EmailService {
  private resend: Resend | null = null;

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
