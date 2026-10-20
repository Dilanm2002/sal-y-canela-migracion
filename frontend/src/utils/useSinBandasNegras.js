import { useEffect, useState } from 'react';

/**
 * Algunas tomas del video traen bandas negras a los lados (fotos verticales en un cuadro ancho).
 * En CADA cuadro que se muestra (requestVideoFrameCallback; si no existe, cada repintado) se mira el
 * cuadro en pequeño, se mide dónde empieza la imagen de verdad y se acerca el video lo justo para que
 * llene el panel. Se aplica en el mismo cuadro del cambio de toma, sin animación: no se ve el «zoom».
 *
 * Devuelve `listo`: true cuando ya se midió el primer cuadro. Hasta entonces el video debe estar oculto
 * (así no se ve primero una imagen de espera ni la toma sin ajustar).
 */
export function useSinBandasNegras(ref, activo) {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!activo || !v) return undefined;
    const W = 96, H = 54;
    const lienzo = document.createElement('canvas');
    lienzo.width = W; lienzo.height = H;
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    const OSCURO = 14; // luminancia media (0-255) por debajo: banda negra (bajo, para no confundir fotos oscuras)
    let ultimo = '';
    let vivo = true;
    let primero = true;

    const medir = () => {
      if (!ctx || v.readyState < 2 || !v.videoWidth) return false;
      try { ctx.drawImage(v, 0, 0, W, H); } catch { return false; }
      let px;
      try { px = ctx.getImageData(0, 0, W, H).data; } catch { return false; }
      const lum = (x, y) => { const i = (y * W + x) * 4; return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; };
      const col = (x) => { let t = 0; for (let y = 0; y < H; y++) t += lum(x, y); return t / H; };
      const fila = (y) => { let t = 0; for (let x = 0; x < W; x++) t += lum(x, y); return t / W; };
      let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
      while (x0 < x1 && col(x0) < OSCURO) x0++;
      while (x1 > x0 && col(x1) < OSCURO) x1--;
      while (y0 < y1 && fila(y0) < OSCURO) y0++;
      while (y1 > y0 && fila(y1) < OSCURO) y1--;
      // Cuadro casi todo oscuro (fundido entre tomas): se deja como estaba
      if (x1 - x0 < W * 0.2 || y1 - y0 < H * 0.2) return true;
      // Qué parte del video se ve en el panel con object-fit: cover (en fracción del cuadro)
      const panel = v.getBoundingClientRect();
      const s0 = Math.max(panel.width / v.videoWidth, panel.height / v.videoHeight);
      const visW = Math.min(1, panel.width / s0 / v.videoWidth);
      const visH = Math.min(1, panel.height / s0 / v.videoHeight);
      const contW = (x1 - x0 + 1) / W, contH = (y1 - y0 + 1) / H;
      const k = Math.min(3, Math.max(1, visW / contW, visH / contH));
      // Centrar la imagen real (si las bandas no son iguales a cada lado)
      const cx = ((x0 + x1 + 1) / 2 / W - 0.5) * v.videoWidth * s0 * k;
      const cy = ((y0 + y1 + 1) / 2 / H - 0.5) * v.videoHeight * s0 * k;
      // Redondeo: dentro de una misma toma el valor no «tiembla» de un cuadro a otro
      const nuevo = k > 1.01 ? `translate(${Math.round(-cx)}px, ${Math.round(-cy)}px) scale(${k.toFixed(2)})` : '';
      if (nuevo !== ultimo) { v.style.transform = nuevo; ultimo = nuevo; }
      return true;
    };

    const conCuadro = typeof v.requestVideoFrameCallback === 'function';
    let id = 0;
    const paso = () => {
      if (!vivo) return;
      if (medir() && primero) { primero = false; setListo(true); }
      id = conCuadro ? v.requestVideoFrameCallback(paso) : requestAnimationFrame(paso);
    };
    id = conCuadro ? v.requestVideoFrameCallback(paso) : requestAnimationFrame(paso);
    // El primer cuadro (aunque el video aún no avance) también cuenta para mostrarlo ya ajustado
    const alCargar = () => { if (medir() && primero) { primero = false; setListo(true); } };
    v.addEventListener('loadeddata', alCargar);
    if (v.readyState >= 2) alCargar();
    return () => {
      vivo = false;
      if (conCuadro) v.cancelVideoFrameCallback?.(id); else cancelAnimationFrame(id);
      v.removeEventListener('loadeddata', alCargar);
    };
  }, [ref, activo]);
  return listo;
}
