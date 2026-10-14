import { Injectable, InternalServerErrorException, OnModuleInit } from '@nestjs/common';
import { DbService } from './db.service';

interface Cache {
  roles: Map<string, string>; // rol_nombre → rol_id
  metodos: Map<string, string>; // metodo_id → metodo_nombre
}

/**
 * Catálogos fijos en memoria (B.9.10): `roles` (nombre→id) y `metodos_pago` (id→nombre).
 * Llama a `precargar()` ANTES de abrir `db.tx(...)` si los vas a usar dentro de la transacción.
 */
@Injectable()
export class CatalogosService implements OnModuleInit {
  private cache: Promise<Cache> | null = null;

  constructor(private readonly db: DbService) {}

  onModuleInit() {
    this.cargar().catch(() => undefined);
  }

  precargar(): Promise<Cache> {
    return this.cargar();
  }

  /** Vacía la caché (p. ej. en pruebas). */
  invalidar() {
    this.cache = null;
  }

  async rolId(nombre: string): Promise<string> {
    const id = (await this.cargar()).roles.get(nombre);
    if (!id) throw new InternalServerErrorException(`Falta el rol "${nombre}" en el catálogo de la base.`);
    return id;
  }

  async metodoNombre(metodoId: string): Promise<string> {
    const n = (await this.cargar()).metodos.get(metodoId);
    if (!n) throw new InternalServerErrorException(`Falta el método de pago "${metodoId}" en el catálogo de la base.`);
    return n;
  }

  async metodos(): Promise<Map<string, string>> {
    return (await this.cargar()).metodos;
  }

  private cargar(): Promise<Cache> {
    this.cache ??= (async () => {
      const [roles, metodos] = await Promise.all([
        this.db.query<{ rol_id: string; rol_nombre: string }>('SELECT rol_id, rol_nombre FROM roles'),
        this.db.query<{ metodo_id: string; metodo_nombre: string }>('SELECT metodo_id, metodo_nombre FROM metodos_pago'),
      ]);
      return {
        roles: new Map(roles.map((r) => [r.rol_nombre, r.rol_id])),
        metodos: new Map(metodos.map((m) => [m.metodo_id, m.metodo_nombre])),
      };
    })().catch((e) => {
      this.cache = null;
      throw e;
    });
    return this.cache;
  }
}
