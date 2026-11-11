import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DbService } from '../common/db/db.service';

/** Atributos del usuario con que la API se conectó a PostgreSQL. */
export interface PrivilegiosDb {
  usuario: string;
  superusuario: boolean;
  crea_bases: boolean;
  crea_roles: boolean;
  tablas_propias: number;
  crea_en_public: boolean;
}

/**
 * Mínimo privilegio: la API solo necesita leer y escribir filas. Devuelve lo que sobra
 * (vacío = correcto). Ver src/database/seguridad/usuario-aplicacion.sql.
 */
export function privilegiosDeMas(p: PrivilegiosDb): string[] {
  const sobra: string[] = [];
  if (p.superusuario) sobra.push('es superusuario');
  if (p.crea_roles) sobra.push('puede crear usuarios');
  if (p.crea_bases) sobra.push('puede crear bases de datos');
  if (p.tablas_propias > 0) sobra.push(`es dueño de ${p.tablas_propias} tabla(s) (puede borrarlas o alterarlas)`);
  if (p.crea_en_public) sobra.push('puede crear objetos en el esquema public');
  return sobra;
}

export const SQL_PRIVILEGIOS = `
SELECT current_user AS usuario, r.rolsuper AS superusuario, r.rolcreatedb AS crea_bases, r.rolcreaterole AS crea_roles,
       (SELECT count(*)::int FROM pg_tables WHERE tableowner = current_user) AS tablas_propias,
       has_schema_privilege(current_user, 'public', 'CREATE') AS crea_en_public
  FROM pg_roles r WHERE r.rolname = current_user`;

/**
 * Al arrancar revisa con qué privilegios se conectó la API y avisa en el log si son de más
 * (p. ej. si usa el dueño de la base en lugar de `salycanela_app`). No detiene la API: el
 * aviso queda en los registros de Render para corregir la DATABASE_URL.
 */
@Injectable()
export class PrivilegiosDbService implements OnApplicationBootstrap {
  private readonly logger = new Logger('PrivilegiosDB');

  constructor(private readonly db: DbService) {}

  async onApplicationBootstrap() {
    try {
      const p = await this.db.one<PrivilegiosDb>(SQL_PRIVILEGIOS);
      if (!p) return;
      const sobra = privilegiosDeMas(p);
      if (sobra.length) {
        this.logger.warn(`El usuario de la base «${p.usuario}» tiene privilegios de más: ${sobra.join('; ')}. Usa un usuario con mínimo privilegio (src/database/seguridad/usuario-aplicacion.sql).`);
      } else {
        this.logger.log(`Usuario de la base «${p.usuario}» con mínimo privilegio: solo lee y escribe datos.`);
      }
    } catch (e) {
      this.logger.warn(`No se pudieron revisar los privilegios de la base: ${(e as Error).message}`);
    }
  }
}
