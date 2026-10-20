/**
 * Landing Ponche Suizo › «Sírvete uno»: vaso de ponche en SVG que se puede mover.
 * - Al aparecer en pantalla se sirve solo (chorro, el vaso se llena con una ola, sube la espuma y cae la canela).
 * - Se arrastra (mouse o dedo) para inclinarlo, con física de resorte: el líquido queda nivelado y la espuma tiembla.
 * - «Agítalo» lo sacude y suelta burbujas; «Servir otro» lo vuelve a llenar. Flechas ← → lo inclinan con el teclado.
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

// Ola de la superficie: un trazo ancho que se desplaza en bucle (periodo 80 px)
const OLA = (() => {
  let d = 'M -240 0';
  for (let x = -240; x <= 560; x += 20) d += ` Q ${x + 10} ${x % 40 === 0 ? -7 : 7} ${x + 20} 0`;
  return `${d} L 560 400 L -240 400 Z`;
})();

const BURBUJAS = Array.from({ length: 14 }, (_, i) => ({ x: 105 + ((i * 37) % 95), r: 2 + (i % 3), d: 2.6 + (i % 5) * 0.55, t: (i * 0.41) % 3 }));
const CANELA = Array.from({ length: 22 }, (_, i) => ({ x: 92 + ((i * 53) % 118), y: 18 + ((i * 29) % 26), r: 1.3 + (i % 3) * 0.5 }));
const CHISPAS = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2, d: 70 + (i % 3) * 16 }));

const ETIQUETAS = [
  { lado: 'izq', top: '18%', titulo: 'Espuma artesanal', texto: 'Batida a mano, cremosa' },
  { lado: 'der', top: '30%', titulo: 'Canela por encima', texto: 'El toque de siempre' },
  { lado: 'izq', top: '58%', titulo: 'Bien frío', texto: 'Recién servido', icono: true },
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
    f.meta = Math.max(-28, Math.min(28, f.a0 + (e.clientX - f.x0) * 0.22));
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
          aria-label="Vaso de Ponche Suizo con espuma y canela. Arrástralo para inclinarlo; flechas izquierda y derecha para moverlo, Enter para agitarlo."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={teclas}
        >
          <span className="ps-show__aura" aria-hidden="true" />
          {/* Copos de frío alrededor */}
          {[0, 1, 2, 3, 4].map((i) => <Snowflake key={i} className={`ps-show__copo c${i}`} size={14 + (i % 3) * 5} aria-hidden="true" />)}

          <svg className="ps-show__svg" viewBox="0 0 300 460" aria-hidden="true">
            <defs>
              <linearGradient id="psLiq" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#F2D3A6" />
                <stop offset="0.45" stopColor="#E3B57C" />
                <stop offset="1" stopColor="#B97A3E" />
              </linearGradient>
              <linearGradient id="psVidrio" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.32" />
                <stop offset="0.18" stopColor="#FFFFFF" stopOpacity="0.06" />
                <stop offset="0.8" stopColor="#FFFFFF" stopOpacity="0.04" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.26" />
              </linearGradient>
              <radialGradient id="psEspuma" cx="0.4" cy="0.35" r="0.75">
                <stop offset="0" stopColor="#FFFDF7" />
                <stop offset="0.7" stopColor="#F7E6CC" />
                <stop offset="1" stopColor="#E9CFA8" />
              </radialGradient>
              <clipPath id="psInterior">
                <path d="M61,50 C64,160 98,262 121,324 L179,324 C202,262 236,160 239,50 Z" />
              </clipPath>
            </defs>

            {/* Sombra en la mesa */}
            <ellipse ref={sombra} className="ps-show__sombra" cx="150" cy="430" rx="92" ry="12" />

            {/* Chorro mientras se sirve */}
            <rect className="ps-show__chorro" x="143" y="-40" width="14" height="380" rx="7" />

            <g ref={vaso}>
              {/* Líquido (recortado por el interior del vaso) */}
              <g clipPath="url(#psInterior)">
                <rect x="40" y="40" width="220" height="300" fill="#F8EEDF" opacity="0.18" />
                <g ref={liquido} transform={`translate(0 ${nivel.current})`}>
                  <path className="ps-show__ola ps-show__ola--atras" d={OLA} fill="#D9A469" />
                  <path className="ps-show__ola" d={OLA} fill="url(#psLiq)" />
                  <g className="ps-show__burbujas">
                    {BURBUJAS.map((b, i) => <circle key={i} cx={b.x} cy={260} r={b.r} style={{ animationDuration: `${b.d}s`, animationDelay: `${b.t}s` }} />)}
                  </g>
                </g>
              </g>

              {/* Vidrio: copa, tallo y base */}
              <path d="M50,40 C55,160 90,270 115,332 L185,332 C210,270 245,160 250,40" fill="url(#psVidrio)" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
              <path d="M50,40 C55,160 90,270 115,332" fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.5" />
              <path d="M70,70 C74,150 96,228 116,284" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="6" strokeLinecap="round" />
              <path d="M138,332 L142,398 L158,398 L162,332 Z" fill="#FFFFFF" fillOpacity="0.28" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="2" />
              <ellipse cx="150" cy="408" rx="72" ry="13" fill="#FFFFFF" fillOpacity="0.22" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2.5" />
              <ellipse cx="150" cy="40" rx="100" ry="10" fill="none" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="2.5" />

              {/* Pajita a rayas */}
              <g className="ps-show__pajita">
                <rect x="188" y="-30" width="13" height="210" rx="6" fill="#FFF8EF" transform="rotate(14 194 80)" />
                <rect x="188" y="-30" width="13" height="210" rx="6" fill="url(#psRayas)" transform="rotate(14 194 80)" />
              </g>
              <defs>
                <pattern id="psRayas" width="13" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(14 194 80)">
                  <rect width="13" height="11" fill="#9C4316" />
                </pattern>
              </defs>

              {/* Corona de espuma con canela */}
              <g className="ps-show__corona">
                <g ref={espuma}>
                  <path d="M52,46 C40,10 86,-6 104,8 C112,-22 168,-26 180,2 C204,-14 252,6 246,46 Z" fill="url(#psEspuma)" />
                  <ellipse cx="150" cy="44" rx="99" ry="12" fill="#F3DFC1" />
                  {CANELA.map((c, i) => <circle key={i} className="ps-show__canela" cx={c.x} cy={c.y} r={c.r} style={{ animationDelay: `${0.25 + (i % 7) * 0.06}s` }} />)}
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
      </div>

      <div className="ps-show__texto">
        <p className="ps-capitulo">Sírvete uno</p>
        <h2 id="ps-show-t">Hecho para <em>antojarse</em></h2>
        <p className="ps-show__lead">Cremoso, espumoso y bien frío, con su canela por encima. Muévelo, agítalo… y pídelo para la mesa o para llevar.</p>
        <div className="ps-show__precio" aria-live="polite">
          {precio ? <><span>Ponche Suizo</span><strong>{dinero(precio)}</strong></> : <span>Ponche Suizo · en la carta</span>}
        </div>
        <div className="ps-show__ctas">
          <Link to={menuPonche} className="ps-btn ps-btn--lg ps-show__pedir">Pídelo ahora <ArrowRight size={18} aria-hidden="true" /></Link>
          <div className="ps-show__mini">
            <button type="button" className="ps-btn ps-btn--ghost-osc" onClick={agitar} disabled={quieto.current || fase !== 'listo'}><Vibrate size={16} aria-hidden="true" /> Agítalo</button>
            <button type="button" className="ps-btn ps-btn--ghost-osc" onClick={otro} disabled={fase === 'sirviendo'}><RotateCcw size={16} aria-hidden="true" /> Servir otro</button>
          </div>
        </div>
      </div>
    </div>
  );
}
