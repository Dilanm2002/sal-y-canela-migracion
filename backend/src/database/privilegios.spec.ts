import { privilegiosDeMas } from './privilegios';

describe('mínimo privilegio del usuario de la base', () => {
  const app = { usuario: 'salycanela_app', superusuario: false, crea_bases: false, crea_roles: false, tablas_propias: 0, crea_en_public: false };

  it('el usuario de la aplicación (solo filas) está correcto', () => {
    expect(privilegiosDeMas(app)).toEqual([]);
  });

  it('el dueño de la base tiene privilegios de más', () => {
    const dueno = { ...app, usuario: 'neondb_owner', crea_bases: true, crea_roles: true, tablas_propias: 34, crea_en_public: true };
    expect(privilegiosDeMas(dueno)).toEqual([
      'puede crear usuarios',
      'puede crear bases de datos',
      'es dueño de 34 tabla(s) (puede borrarlas o alterarlas)',
      'puede crear objetos en el esquema public',
    ]);
  });

  it('un superusuario siempre es un problema', () => {
    expect(privilegiosDeMas({ ...app, superusuario: true })).toContain('es superusuario');
  });
});
