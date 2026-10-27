import { ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { tipoError } from '../errors/problem-types';

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_REGISTROS = 5000;

/** Igual que en DescubreEC: guardar una referencia y reconstruir la respuesta al repetir. */
export interface Referencia<T> {
  referencia: (resultado: T) => string;
  reconstruir: (referencia: string) => Promise<T>;
}

interface Registro {
  operacion: string;
  hash: string;
  estado: 'IN_PROGRESS' | 'DONE';
  respuesta: unknown;
  expira: number;
}

/**
 * Idempotencia con la MISMA API que DescubreEC (`execute(key, operacion, sujeto, payload, fn, ref?)`)
 * pero respaldada en MEMORIA: el esquema de Sal y Canela no tiene tabla `idempotencia` y no se
 * crea (01 B.2). Consecuencias, asumidas a propósito:
 *  - la protección es por instancia (Render corre una sola; en serverless no serviría);
 *  - un reinicio olvida las claves (las operaciones críticas además validan estado en la base:
 *    cobrar exige `pendiente` con FOR UPDATE, así que un reintento tras reinicio da 409, no un doble cobro).
 */
@Injectable()
export class IdempotencyService {
  private readonly registros = new Map<string, Registro>();

  private hash(payload: unknown): string {
    return createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');
  }

  /**
   * Ejecuta `fn` UNA sola vez por (Idempotency-Key, sujeto = usu_id):
   * - primera vez → ejecuta, guarda la respuesta 24 h y la devuelve (si `fn` falla, libera la clave);
   * - repetida con otra operación o payload → 409 IDEMPOTENCY_CONFLICT;
   * - repetida mientras la primera sigue en curso → 409 IDEMPOTENCY_IN_PROGRESS;
   * - repetida después → devuelve la respuesta original sin volver a ejecutar.
   */
  async execute<T>(key: string, operacion: string, sujeto: string, payload: unknown, fn: () => Promise<T>, ref?: Referencia<T>): Promise<T> {
    this.purgar();
    const id = `${sujeto}\u0000${key}`;
    const op = operacion.slice(0, 150);
    const requestHash = this.hash(payload);
    const existente = this.registros.get(id);

    if (existente && existente.expira > Date.now()) {
      if (existente.operacion !== op || existente.hash !== requestHash) {
        throw this.conflicto('IDEMPOTENCY_CONFLICT', 'La Idempotency-Key ya fue usada con una solicitud diferente.');
      }
      if (existente.estado !== 'DONE') {
        throw this.conflicto('IDEMPOTENCY_IN_PROGRESS', 'La operación se está procesando. Intenta de nuevo en unos segundos.');
      }
      const guardada = existente.respuesta as { ref?: string } | null;
      if (ref && guardada && typeof guardada.ref === 'string') return ref.reconstruir(guardada.ref);
      return existente.respuesta as T;
    }

    // Reserva síncrona (sin await entre get y set): dos peticiones simultáneas no pueden ganar ambas
    this.registros.set(id, { operacion: op, hash: requestHash, estado: 'IN_PROGRESS', respuesta: null, expira: Date.now() + TTL_MS });
    try {
      const result = await fn();
      this.registros.set(id, {
        operacion: op,
        hash: requestHash,
        estado: 'DONE',
        respuesta: ref ? { ref: ref.referencia(result) } : (result ?? null),
        expira: Date.now() + TTL_MS,
      });
      return result;
    } catch (err) {
      this.registros.delete(id); // el reintento podrá ejecutarse
      throw err;
    }
  }

  /** Cantidad de claves vivas (para pruebas y /health). */
  get tamano(): number {
    return this.registros.size;
  }

  private conflicto(code: string, detail: string) {
    return new ConflictException({
      type: tipoError(code.toLowerCase().replace(/_/g, '-')),
      title: 'Conflicto de idempotencia',
      detail,
      code,
    });
  }

  /** Borra caducados; si aun así se supera el máximo, descarta las terminadas más antiguas. */
  private purgar() {
    const ahora = Date.now();
    if (this.registros.size < MAX_REGISTROS && Math.random() > 0.02) return;
    for (const [k, r] of this.registros) if (r.expira <= ahora) this.registros.delete(k);
    // Se descartan primero las ya terminadas: borrar una EN CURSO permitiría ejecutar dos veces su reintento
    for (const [k, r] of this.registros) {
      if (this.registros.size < MAX_REGISTROS) break;
      if (r.estado === 'DONE') this.registros.delete(k);
    }
  }
}
