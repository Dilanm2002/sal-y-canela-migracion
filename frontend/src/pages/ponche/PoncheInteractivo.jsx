/**
 * Landing Ponche Suizo › «Sírvete uno»: vaso de ponche en SVG que se puede mover.
 * - Al aparecer en pantalla se sirve solo (chorro, el vaso se llena con una ola, sube la espuma y cae la canela).
 * - Se arrastra (mouse o dedo) para inclinarlo, con física de resorte: el líquido queda nivelado y la espuma tiembla.
 * - «Agítalo» lo sacude y remueve sus vetas cremosas (es espeso, casi un helado: sin burbujas); «Servir otro» lo vuelve a llenar. Flechas ← → lo inclinan con el teclado.
 * Con «reducir movimiento» se muestra lleno y quieto.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw, Snowflake, Vibrate } from 'lucide-react';
import { dinero } from '../../utils/format';

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Nivel del líquido (y del borde superior) dentro del vaso: vacío → lleno
const NIVEL_VACIO = 330;
const NIVEL_LLENO = 62;
const SERVIR_MS = 2300;

// Superficie: el ponche es espeso (casi un helado), así que la ola es baja y lenta (periodo 80 px)
const OLA = (() => {
  let d = 'M -240 0';
  for (let x = -240; x <= 560; x += 20) d += ` Q ${x + 10} ${x % 40 === 0 ? -3 : 3} ${x + 20} 0`;
  return `${d} L 560 400 L -240 400 Z`;
})();

/**
 * Vetas cremosas (en lugar de burbujas, que lo harían parecer gaseosa): trazos suaves de caramelo y
 * crema que se mueven despacio dentro del vaso, como un batido espeso.
 */
const VETAS = [
  { d: 'M 70 40 C 110 20, 150 70, 190 45 S 250 30, 260 60', w: 14, c: '#FCD9A2', o: 0.45, t: 11 },
  { d: 'M 60 95 C 100 120, 140 70, 185 100 S 240 125, 255 95', w: 10, c: '#D98A3E', o: 0.25, t: 14 },
  { d: 'M 75 150 C 115 130, 150 180, 195 150 S 235 135, 250 160', w: 16, c: '#FFE2B4', o: 0.35, t: 12 },
  { d: 'M 90 205 C 125 225, 150 185, 185 210 S 215 230, 225 205', w: 9, c: '#CF8239', o: 0.22, t: 16 },
  { d: 'M 100 250 C 125 235, 155 265, 185 248 S 205 240, 210 255', w: 12, c: '#F9D196', o: 0.4, t: 13 },
];
const CANELA = Array.from({ length: 22 }, (_, i) => ({ x: 92 + ((i * 53) % 118), y: 18 + ((i * 29) % 26), r: 1.3 + (i % 3) * 0.5 }));
const CHISPAS = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2, d: 70 + (i % 3) * 16 }));

const ETIQUETAS = [
  { lado: 'izq', top: '18%', titulo: 'Cremoso artesanal', texto: 'Batido a mano, suave' },
  { lado: 'der', top: '30%', titulo: 'Copa de siempre', texto: 'El vaso clásico de Ambato' },
  { lado: 'izq', top: '58%', titulo: 'Espeso y bien frío', texto: 'Casi como un helado', icono: true },
  { lado: 'der', top: '68%', titulo: 'Receta de 1952', texto: 'La original de Ambato' },
];

export default function PoncheInteractivo({ precio, menuPonche }) {
  const caja = useRef(null);
  const vaso = useRef(null);
  const liquido = useRef(null);
  const espuma = useRef(null);
  const sombra = useRef(null);
  const quieto = useRef(sinMovimiento());
  // Física del vaso (sin re-render en cada cuadro)
  const fis = useRef({ a: 0, v: 0, meta: 0, arrastrando: false, x0: 0, a0: 0 });
  const [fase, setFase] = useState(() => (quieto.current ? 'listo' : 'vacio')); // vacio | sirviendo | listo
  const [agitando, setAgitando] = useState(false);
  const nivel = useRef(quieto.current ? NIVEL_LLENO : NIVEL_VACIO);

  // Bucle de animación: resorte del ángulo + líquido nivelado + espuma que tiembla
  useEffect(() => {
    if (quieto.current) return undefined;
    let raf = 0;
    const paso = () => {
      const f = fis.current;
      if (!f.arrastrando) { f.v += (f.meta - f.a) * 0.08; f.v *= 0.86; f.a += f.v; } else { f.v = (f.meta - f.a) * 0.35; f.a = f.meta; }
      const a = f.a;
      if (vaso.current) vaso.current.setAttribute('transform', `rotate(${a.toFixed(2)} 150 420)`);
      // La superficie se queda horizontal: el líquido gira al revés que el vaso
      if (liquido.current) liquido.current.setAttribute('transform', `translate(0 ${nivel.current.toFixed(1)}) rotate(${(-a * 0.9).toFixed(2)} 150 0)`);
      if (espuma.current) espuma.current.setAttribute('transform', `translate(${(-f.v * 1.4).toFixed(2)} 0) skewX(${(-f.v * 2.2).toFixed(2)})`);
      if (sombra.current) sombra.current.setAttribute('transform', `translate(${(a * 1.4).toFixed(1)} 0) scale(${(1 - Math.abs(a) / 120).toFixed(3)} 1)`);
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Servir: el nivel sube de vacío a lleno con una curva suave
  const servir = useCallback(() => {
    if (quieto.current) { setFase('listo'); return; }
    setFase('sirviendo');
    const t0 = performance.now();
    const desde = NIVEL_VACIO;
    nivel.current = desde;
    const sube = (t) => {
      const k = Math.min(1, (t - t0) / SERVIR_MS);
      const e = 1 - (1 - k) ** 3;
      nivel.current = desde + (NIVEL_LLENO - desde) * e;
      if (k < 1) requestAnimationFrame(sube);
      else { setFase('listo'); fis.current.v += 2.5; } // al terminar, un pequeño bamboleo
    };
    requestAnimationFrame(sube);
  }, []);

  // Se sirve solo la primera vez que el vaso se ve
  useEffect(() => {
    if (quieto.current || !caja.current || !('IntersectionObserver' in window)) { if (!quieto.current) servir(); return undefined; }
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { io.disconnect(); servir(); } }, { threshold: 0.55 });
    io.observe(caja.current);
    return () => io.disconnect();
  }, [servir]);

  const agitar = () => {
    if (quieto.current) return;
    setAgitando(true);
    const f = fis.current;
    [0, 140, 280, 420, 560].forEach((ms, i) => setTimeout(() => { f.v += i % 2 ? -9 : 9; }, ms));
    setTimeout(() => setAgitando(false), 1400);
  };
  const otro = () => { if (fase !== 'sirviendo') { nivel.current = NIVEL_VACIO; servir(); } };

  // Arrastrar para inclinar (mouse o dedo)
  const down = (e) => {
    if (quieto.current) return;
    const f = fis.current;
    f.arrastrando = true; f.x0 = e.clientX; f.a0 = f.a; f.meta = f.a;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const f = fis.current;
    if (!f.arrastrando) return;
    // Hasta 24°: así el vaso inclinado sigue dentro del margen del dibujo
    f.meta = Math.max(-24, Math.min(24, f.a0 + (e.clientX - f.x0) * 0.22));
  };
  const up = () => { const f = fis.current; f.arrastrando = false; f.meta = 0; };
  const teclas = (e) => {
    const f = fis.current;
    if (e.key === 'ArrowLeft') { e.preventDefault(); f.v -= 5; }
    if (e.key === 'ArrowRight') { e.preventDefault(); f.v += 5; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); agitar(); }
  };

  const lleno = fase === 'listo';

  return (
    <div className="ps-show">
      <div className="ps-show__escena">
        <div
          ref={caja}
          className={`ps-show__vaso fase-${fase}${agitando ? ' agitando' : ''}`}
          role="img"
          tabIndex={0}
          aria-label="Vaso de Ponche Suizo cremoso con canela. Arrástralo para inclinarlo; flechas izquierda y derecha para moverlo, Enter para agitarlo."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={teclas}
        >
          <span className="ps-show__aura" aria-hidden="true" />
          {/* Copos de frío alrededor */}
          {[0, 1, 2, 3, 4].map((i) => <Snowflake key={i} className={`ps-show__copo c${i}`} size={14 + (i % 3) * 5} aria-hidden="true" />)}

          {/* El dibujo tiene margen alrededor (viewBox de -120,-80 a 420,460): al inclinar el vaso no se sale de su
              área. En iPhone (WebKit) lo que se sale del <svg> se recorta aunque tenga overflow visible */}
          <svg className="ps-show__svg" viewBox="-120 -80 540 540" aria-hidden="true">
            <defs>
              <linearGradient id="psLiq" x1="0" y1="0" x2="0" y2="1">
                {/* Color de la foto: naranja caramelo, parejo y denso */}
                <stop offset="0" stopColor="#F8C988" />
                <stop offset="0.5" stopColor="#EEAE63" />
                <stop offset="1" stopColor="#DC9447" />
              </linearGradient>
              <linearGradient id="psVidrio" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.32" />
                <stop offset="0.18" stopColor="#FFFFFF" stopOpacity="0.06" />
                <stop offset="0.8" stopColor="#FFFFFF" stopOpacity="0.04" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.26" />
              </linearGradient>
              {/* Espuma como helado suave, del mismo color del ponche (no blanca) */}
              <radialGradient id="psEspuma" cx="0.42" cy="0.3" r="0.8">
                <stop offset="0" stopColor="#FFE3B3" />
                <stop offset="0.55" stopColor="#F6C17D" />
                <stop offset="1" stopColor="#E7A55C" />
              </radialGradient>
              <clipPath id="psInterior">
                <path d="M61,50 C64,160 98,262 121,324 L179,324 C202,262 236,160 239,50 Z" />
              </clipPath>
            </defs>

            {/* Sombra en la mesa */}
            <ellipse ref={sombra} className="ps-show__sombra" cx="150" cy="430" rx="92" ry="12" />

            {/* Chorro mientras se sirve */}
            {/* Chorro grueso, como de crema */}
            <rect className="ps-show__chorro" x="137" y="-40" width="26" height="380" rx="13" />

            <g ref={vaso}>
              {/* Líquido (recortado por el interior del vaso) */}
              <g clipPath="url(#psInterior)">
                <rect x="40" y="40" width="220" height="300" fill="#F8EEDF" opacity="0.18" />
                <g ref={liquido} transform={`translate(0 ${nivel.current})`}>
                  <path className="ps-show__ola ps-show__ola--atras" d={OLA} fill="#E39C52" />
                  <path className="ps-show__ola" d={OLA} fill="url(#psLiq)" />
                  {/* Textura espesa: vetas de crema y caramelo que se mueven despacio, y un brillo cremoso */}
                  <g className="ps-show__vetas">
                    {VETAS.map((v, i) => (
                      <path key={i} d={v.d} fill="none" stroke={v.c} strokeOpacity={v.o} strokeWidth={v.w} strokeLinecap="round" style={{ animationDuration: `${v.t}s`, animationDelay: `${-i * 2.3}s` }} />
                    ))}
                  </g>
                  <ellipse className="ps-show__brillo" cx="118" cy="120" rx="34" ry="120" fill="#FFF8EC" opacity="0.18" />
                </g>
                {/* Estrías verticales del vaso (como el de la foto) */}
                <g className="ps-show__estrias" aria-hidden="true">
                  {[72, 88, 104, 120, 136, 152, 168, 184, 200, 216, 230].map((x) => (
                    <path key={x} d={`M ${x} 60 L ${150 + (x - 150) * 0.32} 322`} stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="3.2" strokeLinecap="round" />
                  ))}
                </g>
              </g>

              {/* Vidrio: copa, tallo y base */}
              <path d="M50,40 C55,160 90,270 115,332 L185,332 C210,270 245,160 250,40" fill="url(#psVidrio)" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
              <path d="M50,40 C55,160 90,270 115,332" fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.5" />
              <path d="M70,70 C74,150 96,228 116,284" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="6" strokeLinecap="round" />
              {/* Pie de la copa como en la foto: anillo grueso de vidrio, tallo corto abultado y pie ancho en cono */}
              <path d="M116,330 C116,338 120,346 128,348 L172,348 C180,346 184,338 184,330 Z" fill="#FFFFFF" fillOpacity="0.32" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
              <path d="M132,348 C124,356 124,368 134,376 L166,376 C176,368 176,356 168,348 Z" fill="#FFFFFF" fillOpacity="0.26" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2" />
              <path d="M140,354 C136,360 136,366 140,370" fill="none" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M136,376 C118,386 92,396 70,404 C62,408 66,414 78,415 L222,415 C234,414 238,408 230,404 C208,396 182,386 164,376 Z" fill="#FFFFFF" fillOpacity="0.2" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2.5" strokeLinejoin="round" />
              <path d="M84,406 C110,398 128,390 140,382" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
              <ellipse cx="150" cy="413" rx="74" ry="4" fill="#FFFFFF" fillOpacity="0.25" />
              <ellipse cx="150" cy="40" rx="100" ry="10" fill="none" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="2.5" />

              {/* Corona de espuma: remolino suave como helado, del color del ponche, con puntitos de canela */}
              <g className="ps-show__corona">
                <g ref={espuma}>
                  <path d="M54,46 C46,22 72,10 98,14 C104,-6 128,-22 152,-30 C150,-16 158,-8 172,-6 C196,-6 220,6 228,22 C246,26 252,38 246,46 Z" fill="url(#psEspuma)" />
                  {/* Pliegues del remolino */}
                  <path d="M80,30 C104,22 130,24 150,14 C166,6 176,0 182,-4" fill="none" stroke="#FFEFD2" strokeOpacity="0.7" strokeWidth="5" strokeLinecap="round" />
                  <path d="M96,40 C130,36 170,34 214,26" fill="none" stroke="#D99146" strokeOpacity="0.35" strokeWidth="4" strokeLinecap="round" />
                  <ellipse cx="150" cy="45" rx="99" ry="11" fill="#EFB46B" />
                  {CANELA.map((c, i) => <circle key={i} className="ps-show__canela" cx={c.x} cy={c.y} r={c.r * 0.6} style={{ animationDelay: `${0.25 + (i % 7) * 0.06}s` }} />)}
                </g>
              </g>
            </g>
          </svg>

          {/* Chispas al terminar de servir */}
          {lleno && !quieto.current && (
            <span className="ps-show__chispas" aria-hidden="true">
              {CHISPAS.map((c, i) => <i key={i} style={{ '--x': `${Math.cos(c.a) * c.d}px`, '--y': `${Math.sin(c.a) * c.d}px` }} />)}
            </span>
          )}

          {/* Etiquetas que aparecen cuando está servido */}
          {ETIQUETAS.map((t, i) => (
            <span key={t.titulo} className={`ps-show__etq ps-show__etq--${t.lado}${lleno ? ' on' : ''}`} style={{ top: t.top, transitionDelay: lleno ? `${0.2 + i * 0.12}s` : '0s' }} aria-hidden="true">
              {t.icono && <Snowflake size={13} />}
              <strong>{t.titulo}</strong><small>{t.texto}</small>
            </span>
          ))}

          <span className="ps-show__pista" aria-hidden="true">Arrástralo ↔</span>
        </div>
        {/* Para jugar con el vaso: debajo de él (a la derecha manda «Pídelo ahora») */}
        <div className="ps-show__mini">
          <button type="button" className="ps-show__jugar" onClick={agitar} disabled={quieto.current || fase !== 'listo'}><Vibrate size={15} aria-hidden="true" /> Agítalo</button>
          <button type="button" className="ps-show__jugar" onClick={otro} disabled={fase === 'sirviendo'}><RotateCcw size={15} aria-hidden="true" /> Servir otro</button>
        </div>
      </div>

      {/* Orden en el celular: título → vaso → precio y botones (en escritorio, texto a la derecha) */}
      <div className="ps-show__cab">
        <p className="ps-capitulo">Sírvete uno</p>
        <h2 id="ps-show-t">Hecho para <em>antojarse</em></h2>
        <p className="ps-show__lead">Espeso y cremoso, casi como un helado, bien frío y servido en su copa de siempre. Muévelo, agítalo… y pídelo para la mesa o para llevar.</p>
      </div>
      <div className="ps-show__compra">
        <div className="ps-show__precio" aria-live="polite">
          {precio ? <><span>Ponche Suizo</span><strong>{dinero(precio)}</strong></> : <span>Ponche Suizo · en la carta</span>}
        </div>
        <div className="ps-show__ctas">
          <Link to={menuPonche} className="ps-btn ps-btn--lg ps-show__pedir">Pídelo ahora <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
      </div>
    </div>
  );
}
