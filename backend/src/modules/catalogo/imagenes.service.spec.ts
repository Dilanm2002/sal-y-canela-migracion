import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IMAGEN_MAX_BYTES, ImagenesService, leerImagen } from './imagenes.service';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const dataUrl = (mime: string, b: Buffer) => `data:${mime};base64,${b.toString('base64')}`;

describe('Foto de plato (POST /platos/imagen)', () => {
  it('acepta JPEG y PNG reales', () => {
    expect(leerImagen(dataUrl('image/jpeg', JPEG))).toMatchObject({ mime: 'image/jpeg', ext: 'jpg' });
    expect(leerImagen(dataUrl('image/png', PNG))).toMatchObject({ mime: 'image/png', ext: 'png' });
  });

  it.each([
    ['otro tipo', dataUrl('image/svg+xml', Buffer.from('<svg/>'))],
    ['no es data URL', 'https://ejemplo.com/foto.jpg'],
    ['dice JPEG pero no lo es', dataUrl('image/jpeg', Buffer.from('<script>alert(1)</script>'))],
    ['vacío', 'data:image/jpeg;base64,'],
  ])('rechaza: %s', (_n, v) => {
    expect(() => leerImagen(v)).toThrow(BadRequestException);
  });

  it('rechaza fotos de más de 2 MB', () => {
    const grande = Buffer.concat([JPEG, Buffer.alloc(IMAGEN_MAX_BYTES)]);
    expect(() => leerImagen(dataUrl('image/jpeg', grande))).toThrow(/2 MB/);
  });

  it('sin Supabase configurado responde 503 con un mensaje claro', async () => {
    const svc = new ImagenesService({ get: () => undefined } as unknown as ConfigService);
    await expect(svc.subirFotoPlato(dataUrl('image/jpeg', JPEG))).rejects.toThrow(ServiceUnavailableException);
  });
});
