import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

/** Bucket y carpeta del sitio estático (subirImagenStorage): las fotos nuevas quedan junto a las de siempre. */
const BUCKET = 'menu-imagenes';
const CARPETA = 'menu';
/** El frontend ya comprime a 600×450 JPEG (≈ 30-80 kB); 2 MB deja margen sin aceptar archivos grandes. */
export const IMAGEN_MAX_BYTES = 2 * 1024 * 1024;

const TIPOS: Record<string, { ext: string; firma: (b: Buffer) => boolean }> = {
  'image/jpeg': { ext: 'jpg', firma: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', firma: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', firma: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
};

/**
 * Decodifica un data URL de imagen y comprueba que el contenido sea de verdad JPEG, PNG o WebP
 * (por la firma de los primeros bytes, no solo por lo que dice el data URL).
 */
export function leerImagen(dataUrl: string): { mime: string; ext: string; datos: Buffer } {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl ?? ''));
  if (!m) throw new BadRequestException('imagen: debe ser una foto JPEG, PNG o WebP.');
  const datos = Buffer.from(m[2], 'base64');
  if (!datos.length) throw new BadRequestException('imagen: el archivo está vacío.');
  if (datos.length > IMAGEN_MAX_BYTES) throw new BadRequestException('imagen: la foto no puede superar 2 MB.');
  const tipo = TIPOS[m[1]];
  if (!tipo.firma(datos)) throw new BadRequestException('imagen: el archivo no es una imagen válida.');
  return { mime: m[1], ext: tipo.ext, datos };
}

/**
 * Sube la foto de un plato a Supabase Storage con la clave de servidor (nunca desde el navegador) y
 * devuelve su URL pública, con `?v=` para que el navegador no muestre la foto anterior en caché.
 */
@Injectable()
export class ImagenesService {
  constructor(private readonly config: ConfigService) {}

  async subirFotoPlato(dataUrl: string): Promise<{ url: string }> {
    const { mime, ext, datos } = leerImagen(dataUrl);
    const base = this.config.get<string>('SUPABASE_URL')?.replace(/\/$/, '');
    const key = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!base || !key) {
      throw new ServiceUnavailableException('La subida de fotos no está configurada en este servidor. Pide al administrador que configure Supabase Storage.');
    }
    const ruta = `${CARPETA}/plato-${randomUUID()}.${ext}`;
    const r = await fetch(`${base}/storage/v1/object/${BUCKET}/${ruta}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': mime, 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' },
      body: new Uint8Array(datos),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    if (!r?.ok) throw new BadGatewayException('No se pudo guardar la foto. Intenta de nuevo en un momento.');
    return { url: `${base}/storage/v1/object/public/${BUCKET}/${ruta}?v=${Date.now()}` };
  }
}
