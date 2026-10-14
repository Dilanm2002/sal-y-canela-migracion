import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { API_VERSION } from './version';

describe('API_VERSION', () => {
  it('es SemVer', () => {
    expect(API_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('coincide con package.json', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'));
    expect(pkg.version).toBe(API_VERSION);
  });

  it('coincide con la primera entrada de CHANGELOG.md (si existe)', () => {
    const ruta = join(__dirname, '..', '..', '..', 'CHANGELOG.md');
    if (!existsSync(ruta)) return;
    const m = readFileSync(ruta, 'utf8').match(/^## \[(\d+\.\d+\.\d+)\]/m);
    if (m) expect(m[1]).toBe(API_VERSION);
  });
});
