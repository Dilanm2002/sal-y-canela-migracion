import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MARGEN = 8; // distancia mínima al borde de la pantalla

/**
 * Tooltip de todo el sistema para `data-tip="…"`: se dibuja fuera del contenido (portal, posición fija),
 * así ninguna tabla o tarjeta con scroll lo recorta, y se ajusta para no salirse de la pantalla
 * (arriba del botón; si no cabe, abajo; corrido a la izquierda/derecha en los bordes).
 */
export default function TooltipGlobal() {
  const [tip, setTip] = useState(null); // { texto, el }
  const [pos, setPos] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    const objetivo = (e) => e.target instanceof Element ? e.target.closest('[data-tip]') : null;
    const mostrar = (e) => {
      const el = objetivo(e);
      if (el && el.dataset.tip) setTip((t) => (t?.el === el ? t : { texto: el.dataset.tip, el }));
    };
    const ocultar = (e) => {
      const el = objetivo(e);
      if (!el) return;
      // Sigue dentro del mismo botón (p. ej. pasa del ícono al borde): no se oculta
      if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return;
      setTip((t) => (t?.el === el ? null : t));
    };
    const quitar = () => setTip(null);
    const alEnfocar = (e) => { if (e.target.matches?.(':focus-visible')) mostrar(e); };
    document.addEventListener('pointerover', mostrar);
    document.addEventListener('pointerout', ocultar);
    document.addEventListener('focusin', alEnfocar);
    document.addEventListener('focusout', ocultar);
    window.addEventListener('scroll', quitar, true);
    window.addEventListener('pointerdown', quitar);
    return () => {
      document.removeEventListener('pointerover', mostrar);
      document.removeEventListener('pointerout', ocultar);
      document.removeEventListener('focusin', alEnfocar);
      document.removeEventListener('focusout', ocultar);
      window.removeEventListener('scroll', quitar, true);
      window.removeEventListener('pointerdown', quitar);
    };
  }, []);

  // Si el botón desaparece (se cerró un modal, cambió la fila), el tooltip se va con él
  useEffect(() => {
    if (!tip) return undefined;
    const t = setInterval(() => { if (!tip.el.isConnected) setTip(null); }, 300);
    return () => clearInterval(t);
  }, [tip]);

  // Posición: medir el tooltip ya dibujado y acomodarlo dentro de la pantalla
  useEffect(() => {
    if (!tip || !ref.current) { setPos(null); return; }
    const r = tip.el.getBoundingClientRect();
    const t = ref.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let top = r.top - t.height - 8;
    let abajo = false;
    if (top < MARGEN) { top = r.bottom + 8; abajo = true; }
    const left = Math.min(Math.max(r.left + r.width / 2 - t.width / 2, MARGEN), vw - t.width - MARGEN);
    setPos({ top, left, abajo, flecha: Math.min(Math.max(r.left + r.width / 2 - left, 12), t.width - 12) });
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div
      ref={ref}
      className={`tip-global${pos?.abajo ? ' abajo' : ''}`}
      role="tooltip"
      style={pos ? { top: pos.top, left: pos.left, '--flecha': `${pos.flecha}px` } : { top: -9999, left: -9999 }}
    >
      {tip.texto}
    </div>,
    document.body,
  );
}
