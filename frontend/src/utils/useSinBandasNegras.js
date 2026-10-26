import { useEffect, useState } from 'react';

/**
 * Video de fondo «de cine» (login y landing). El video trae fotos que cambian de golpe cada pocos
 * segundos y algunas con bandas negras a los lados. En lugar de mostrar el <video> tal cual, se dibuja
 * en un <canvas> encima (el video sigue reproduciéndose, invisible):
 * - Bandas negras: en cada cuadro se mide dónde empieza la imagen de verdad y se dibuja recortada para
 *   llenar el panel (como object-fit: cover, pero sin las bandas).
 * - Cortes: si un cuadro es muy distinto del anterior, la última imagen que se vio se mezcla con la
 *   nueva durante ~0.9 s (fundido cruzado real: no hay «rebote» a la imagen vieja).
 * - Movimiento lento de cámara (Ken Burns): cada toma se acerca muy despacio mientras se muestra.
 * Con «reducir movimiento» no hay fundidos ni acercamiento (solo el recorte de las bandas).
 *
 * Devuelve `listo`: true cuando ya se dibujó el primer cuadro (hasta entonces, el panel muestra su fondo).
 */
export function useSinBandasNegras(ref, activo) {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!activo || !v) return undefined;
    const movimiento = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const FUNDIDO_MS = 900;
    const KEN_MS = 3200; // lo que dura (más o menos) cada toma
    const KEN_ZOOM = 0.045; // cuánto se acerca en ese tiempo

    // Lienzo que se ve (mismas clases que el video: misma posición, tamaño y paralaje)
    const lienzo = document.createElement('canvas');
    lienzo.setAttribute('aria-hidden', 'true');
    // Sin «listo» hasta tener el primer cuadro (un lienzo vacío se vería negro)
    lienzo.className = v.className.replace(/\blisto\b/g, '').trim();
    v.after(lienzo);
    // El video sigue andando, pero lo que se ve es el lienzo. Se deja de 2 px (visible, para que el
    // navegador no lo pause) y así ningún navegador le pone encima sus botones («sacar video», etc.)
    Object.assign(v.style, { opacity: '0', width: '2px', height: '2px', inset: 'auto', left: '0', top: '0', pointerEvents: 'none' });
    const ctx = lienzo.getContext('2d', { alpha: false });

    // Miniatura para medir bandas y detectar cortes
    // Miniatura chica: basta para ver bandas y cortes, y leerla cuesta poco (rendimiento en celular)
    const TW = 48, TH = 27;
    const mini = document.createElement('canvas');
    mini.width = TW; mini.height = TH;
    const mctx = mini.getContext('2d', { willReadFrequently: true });
    // Copia de lo último que se vio (para el fundido)
    const antes = document.createElement('canvas');
    const actx = antes.getContext('2d');

    const OSCURO = 14; // luminancia media por debajo: banda negra
    let recorte = null; // { sx, sy, sw, sh } del video que se dibuja
    let lumPrev = null;
    let fundidoDesde = 0; // instante en que empezó el fundido (0 = sin fundido)
    let tomaDesde = performance.now();
    let ultimoT = -1;
    let vivo = true;
    let primero = true;
    let raf = 0;
    let ultimoDibujo = 0;
    const CUADRO_MS = 1000 / 30; // 30 cuadros/s bastan (el video es de 24): la mitad de trabajo que a 60

    const tamanio = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.round(lienzo.clientWidth * dpr));
      const h = Math.max(1, Math.round(lienzo.clientHeight * dpr));
      if (lienzo.width !== w || lienzo.height !== h) {
        lienzo.width = w; lienzo.height = h;
        antes.width = w; antes.height = h;
      }
      return [w, h];
    };

    /** Mide el cuadro actual: recorte sin bandas y si es un corte de toma. */
    const analizar = () => {
      try { mctx.drawImage(v, 0, 0, TW, TH); } catch { return { corte: false }; }
      let px;
      try { px = mctx.getImageData(0, 0, TW, TH).data; } catch { return { corte: false }; }
      const lum = (x, y) => { const i = (y * TW + x) * 4; return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; };
      const col = (x) => { let t = 0; for (let y = 0; y < TH; y++) t += lum(x, y); return t / TH; };
      const fila = (y) => { let t = 0; for (let x = 0; x < TW; x++) t += lum(x, y); return t / TW; };
      // ¿Corte? Diferencia media de brillo con el cuadro anterior (muestra de 1 de cada 4 píxeles)
      const l = new Float32Array((TW * TH) >> 2);
      let dif = 0;
      for (let i = 0, j = 0; j < l.length; i += 16, j++) {
        l[j] = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        if (lumPrev) dif += Math.abs(l[j] - lumPrev[j]);
      }
      const corte = !!lumPrev && dif / l.length > 24;
      lumPrev = l;
      // Bandas negras
      let x0 = 0, x1 = TW - 1, y0 = 0, y1 = TH - 1;
      while (x0 < x1 && col(x0) < OSCURO) x0++;
      while (x1 > x0 && col(x1) < OSCURO) x1--;
      while (y0 < y1 && fila(y0) < OSCURO) y0++;
      while (y1 > y0 && fila(y1) < OSCURO) y1--;
      if (x1 - x0 >= TW * 0.2 && y1 - y0 >= TH * 0.2) {
        const vw = v.videoWidth, vh = v.videoHeight;
        recorte = { sx: (x0 / TW) * vw, sy: (y0 / TH) * vh, sw: ((x1 - x0 + 1) / TW) * vw, sh: ((y1 - y0 + 1) / TH) * vh };
      }
      return { corte };
    };

    /** Dibuja el video (recortado sin bandas, en «cover» y con el acercamiento lento) en el lienzo. */
    const dibujarVideo = (w, h, ahora) => {
      const r = recorte ?? { sx: 0, sy: 0, sw: v.videoWidth, sh: v.videoHeight };
      const escala = Math.max(w / r.sw, h / r.sh);
      const ken = movimiento ? 1 + KEN_ZOOM * Math.min(1, (ahora - tomaDesde) / KEN_MS) : 1;
      const dw = r.sw * escala * ken, dh = r.sh * escala * ken;
      ctx.drawImage(v, r.sx, r.sy, r.sw, r.sh, (w - dw) / 2, (h - dh) / 2, dw, dh);
    };

    const suave = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2); // ease-in-out

    const cuadro = (ahora) => {
      if (!vivo) return;
      raf = requestAnimationFrame(cuadro);
      if (v.readyState < 2 || !v.videoWidth) return;
      // Sin cuadro nuevo ni fundido en curso, no se redibuja más de 30 veces por segundo
      if (!primero && !fundidoDesde && v.currentTime === ultimoT && ahora - ultimoDibujo < CUADRO_MS) return;
      ultimoDibujo = ahora;
      const [w, h] = tamanio();
      // Solo se analiza cuando el video avanzó a un cuadro nuevo
      if (v.currentTime !== ultimoT) {
        ultimoT = v.currentTime;
        const { corte } = analizar();
        if (corte && !primero && movimiento) {
          // Lo último que se vio queda guardado y se mezcla con la toma nueva
          actx.drawImage(lienzo, 0, 0);
          fundidoDesde = ahora;
          tomaDesde = ahora;
        } else if (corte) {
          tomaDesde = ahora;
        }
      }
      dibujarVideo(w, h, ahora);
      if (fundidoDesde) {
        const k = Math.min(1, (ahora - fundidoDesde) / FUNDIDO_MS);
        if (k < 1) {
          ctx.globalAlpha = 1 - suave(k);
          ctx.drawImage(antes, 0, 0);
          ctx.globalAlpha = 1;
        } else {
          fundidoDesde = 0;
        }
      }
      if (primero) { primero = false; lienzo.classList.add('listo'); setListo(true); }
    };
    raf = requestAnimationFrame(cuadro);
    // Fuera de la pantalla (al bajar en la landing) no se dibuja: ahorra batería
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => {
      cancelAnimationFrame(raf);
      if (en.isIntersecting && vivo) raf = requestAnimationFrame(cuadro);
    }) : null;
    io?.observe(lienzo);

    return () => {
      vivo = false;
      cancelAnimationFrame(raf);
      io?.disconnect();
      lienzo.remove();
      Object.assign(v.style, { opacity: '', width: '', height: '', inset: '', left: '', top: '', pointerEvents: '' });
    };
  }, [ref, activo]);
  return listo;
}
