/** Datos fijos del negocio (05 §0; vista-admin.js L9-11 del estático). */
export const NOMBRE_NEGOCIO = 'Sal y Canela';
export const RUC_NEGOCIO = '0601335128001';
export const REGIMEN_NEGOCIO = 'RIMPE Negocio Popular (exento de IVA)';
export const DIRECCION_NEGOCIO = 'Villalengua y Jorge Drom, Quito';
export const TELEFONO_NEGOCIO = '0984 870 280';
export const CORREO_NEGOCIO = 'info@salycanela.ec';
export const HORARIO_NEGOCIO = 'Lun – Vie · 7 am – 6 pm';
export const LEMA_NEGOCIO = 'Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad.';
/** IVA 0 % (RIMPE Negocio Popular): ped_subtotal = ped_total. */
export const IVA = 0;
/** Mesas físicas del local (index.html L2730). */
export const MESAS_FISICAS = 12;
/** Stock bajo (badge "Quedan N" y contador del panel). */
export const STOCK_BAJO = 5;
/** Foto del hero y de la tarjeta de compartir. */
/**
 * Fondo de la página de acceso (/login, /registro). Para usar un video, pon aquí su URL (MP4 o WebM,
 * idealmente < 4 MB y 10-20 s en bucle); se reproduce sin sonido solo en escritorio. Si está vacío,
 * se muestra ACCESO_POSTER (también es la imagen de espera del video).
 */
// 1080×1080 H.264 sin audio, 655 KB (antes 3.2 MB). Nombre nuevo para no usar la copia vieja en caché
export const ACCESO_VIDEO = '/media/acceso-v2.mp4';
export const ACCESO_POSTER = 'https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1100&h=1300&fit=crop&q=80&fm=webp';
export const HERO_IMG = 'https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1600&h=700&fit=crop&q=80&fm=webp';
