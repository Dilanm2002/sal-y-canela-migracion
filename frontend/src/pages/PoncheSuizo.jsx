/**
 * Landing aparte: «Ponche Suizo × Sal y Canela» (/ponche-suizo).
 * Página de marca, sin el header ni el footer del sitio: relato con scroll (historia desde 1952,
 * la colaboración, cómo se disfruta) y botones que llevan a la carta. Los precios salen del catálogo real.
 * Historia: ponchefrio.com/historia.html (Ponche Frío de Ambato; en Quito y New Jersey, «Ponche Suizo»).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, CakeSlice, Clock, Cookie, CupSoda, Facebook, HandHeart, Instagram, MapPin, Music2, Phone, Snowflake, Sparkle, Sparkles, UtensilsCrossed, Wheat } from 'lucide-react';
import { api } from '../api/client';
import { usePageTitle } from '../components/ui';
import { dinero, sinAcentos } from '../utils/format';
import { DIRECCION_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO, TELEFONO_NEGOCIO } from '../utils/negocio';
import { useSinBandasNegras } from '../utils/useSinBandasNegras';
import Locales from './ponche/Locales';
import PoncheInteractivo from './ponche/PoncheInteractivo';
import './ponche/ponche.css';
import './ponche/ponche-show.css';
import './ponche/ponche-fotos.css';

const VIDEO = '/media/acceso.mp4';
// Sal y Canela está en el Mercado Iñaquito (enlace de Google Maps del mercado)
const MAPA = 'https://maps.app.goo.gl/v5N5dzXKxwTzeDbB9';
const MENU_PONCHE = '/menu?q=Ponche';

const HISTORIA = [
  { anio: '1949', titulo: 'Una ciudad que se levanta', texto: 'Un terremoto sacude Ambato. La ciudad, golpeada, busca cómo volver a sonreír.' },
  { anio: '1951', titulo: 'Flores y frutas', texto: 'Nace la Fiesta de las Flores y las Frutas para devolverle el ánimo a la gente.' },
  { anio: '1952', titulo: 'Aparece el ponche', texto: 'En las primeras fiestas se sirve un batido cremoso y bien frío para acompañar el paseo. Así nace el Ponche Frío.' },
  { anio: 'Después', titulo: 'De la feria al centro', texto: 'Deja de ser cosa de feria y se vuelve parada obligada del centro de Ambato, tarde tras tarde.' },
  { anio: '70+', titulo: 'La misma receta', texto: 'Más de siete décadas preparándolo a mano, con la receta original y sin atajos. Ya es parte de la identidad ambateña.' },
  { anio: 'Hoy', titulo: 'Ponche Suizo en Quito', texto: 'Llega a Quito y hasta New Jersey, donde se le conoce como Ponche Suizo. Y ahora también se sirve en Sal y Canela.' },
];

const CIFRAS = [
  { valor: 1952, sufijo: '', etiqueta: 'Año en que nació en Ambato' },
  { valor: 70, sufijo: '+', etiqueta: 'Años con la receta original' },
  { valor: 100, sufijo: '%', etiqueta: 'Preparado a mano' },
  { valor: 4, sufijo: '', etiqueta: 'Lugares para tomarlo, con Sal y Canela' },
];

/** «Deliciosa tradición» (ponchefrio.com): lo que hace único al ponche, con sus imágenes. */
const VALORES = [
  { img: '/media/ponche/ambato.webp', alt: 'Ambato, Tungurahua', titulo: 'Producto 100% ambateño', texto: 'Se remonta a 1952, a la primera Fiesta de las Flores y las Frutas de Ambato, Tungurahua.' },
  { img: '/media/ponche/patrimonio.webp', alt: 'Sello Ecuador Patrimonio Gastronómico', titulo: 'Tradición gastronómica de Ambato', texto: 'Más de siete décadas de elaboración artesanal lo hicieron parte de la memoria de la ciudad.', sello: true },
  { img: '/media/ponche/receta.webp', alt: 'Brindis con vasos de Ponche Suizo', titulo: 'Receta original', texto: 'La receta conserva los sabores de sus inicios hasta hoy.' },
];
const FOTO_PONCHE = '/media/ponche/ponche-suizo.webp';

const REDES = [
  { icono: Instagram, label: 'Instagram Ponche Suizo Quito', href: 'https://www.instagram.com/ponchesuizouio' },
  { icono: Instagram, label: 'Instagram Ponche Suizo New Jersey', href: 'https://www.instagram.com/ponchesuizonj' },
  { icono: Facebook, label: 'Facebook Ponche Frío', href: 'https://www.facebook.com/share/1BkX6AvzmA/' },
  { icono: Music2, label: 'TikTok Ponche Frío', href: 'https://www.tiktok.com/@ponchefriodeambato' },
];

const CINTA = ['Desde 1952', 'Receta original', 'Servido bien frío', '100% artesanal', 'Tradición ambateña', 'Ahora en Sal y Canela'];

/** ¿La persona pidió menos movimiento? */
const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Agrega `.ps-visible` a los elementos `[data-ps-reveal]` cuando entran en pantalla (una sola vez). */
function useRevelar(raiz) {
  useEffect(() => {
    const els = raiz.current?.querySelectorAll('[data-ps-reveal]') ?? [];
    if (sinMovimiento() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('ps-visible')); return undefined; }
    const io = new IntersectionObserver((entradas) => {
      for (const en of entradas) if (en.isIntersecting) { en.target.classList.add('ps-visible'); io.unobserve(en.target); }
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    els.forEach((e) => io.observe(e));
    // Elementos que se montan después (p. ej. cuando llega la carta): también se observan
    const mo = new MutationObserver(() => {
      raiz.current?.querySelectorAll('[data-ps-reveal]:not(.ps-visible)').forEach((e) => io.observe(e));
    });
    if (raiz.current) mo.observe(raiz.current, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [raiz]);
}

/** Avance del scroll (0..1) de la página y de un elemento, sin re-render en cada píxel (CSS vars). */
function useScrollVars(raiz, linea) {
  useEffect(() => {
    let raf = 0;
    const calc = () => {
      raf = 0;
      const doc = document.documentElement;
      const total = Math.max(1, doc.scrollHeight - window.innerHeight);
      raiz.current?.style.setProperty('--ps-progreso', String(Math.min(1, window.scrollY / total)));
      raiz.current?.style.setProperty('--ps-scroll', `${window.scrollY}px`);
      raiz.current?.classList.toggle('ps-scrolled', window.scrollY > 40);
      const l = linea.current;
      if (l) {
        const r = l.getBoundingClientRect();
        const p = (window.innerHeight * 0.6 - r.top) / Math.max(1, r.height);
        l.style.setProperty('--ps-linea', String(Math.max(0, Math.min(1, p))));
        // Hitos ya alcanzados por la línea: se encienden
        l.querySelectorAll('[data-hito]').forEach((h) => {
          const hr = h.getBoundingClientRect();
          h.classList.toggle('ps-on', hr.top < window.innerHeight * 0.6);
        });
      }
    };
    const pedir = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', pedir); window.removeEventListener('resize', pedir); };
  }, [raiz, linea]);
}

/** Número que cuenta hasta su valor cuando aparece en pantalla. */
function Contador({ valor, sufijo }) {
  const ref = useRef(null);
  const [n, setN] = useState(() => (sinMovimiento() ? valor : 0));
  useEffect(() => {
    if (sinMovimiento()) return undefined;
    const el = ref.current;
    let raf = 0;
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      const desde = valor > 1000 ? valor - 60 : 0;
      const t0 = performance.now();
      const paso = (t) => {
        const k = Math.min(1, (t - t0) / 1400);
        const e = 1 - (1 - k) ** 3;
        setN(Math.round(desde + (valor - desde) * e));
        if (k < 1) raf = requestAnimationFrame(paso);
      };
      raf = requestAnimationFrame(paso);
    }, { threshold: 0.6 });
    if (el) io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [valor]);
  return <span ref={ref} className="ps-cifra__num">{n}{sufijo}</span>;
}

/** Tarjeta que se inclina un poco hacia el puntero (solo con mouse y sin «reducir movimiento»). */
function Inclinable({ className = '', children, ...p }) {
  const ref = useRef(null);
  const mover = (e) => {
    if (e.pointerType !== 'mouse' || sinMovimiento()) return;
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * 8).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(1)}%`);
  };
  const salir = () => { ref.current?.style.setProperty('--rx', '0deg'); ref.current?.style.setProperty('--ry', '0deg'); };
  return <div ref={ref} className={`ps-inclinable ${className}`} onPointerMove={mover} onPointerLeave={salir} {...p}>{children}</div>;
}

/** Busca un plato del catálogo por nombre (sin acentos ni mayúsculas). */
const buscarPlato = (platos, patron) => platos.find((p) => patron.test(sinAcentos(p.plat_nombre ?? p.nombre ?? '')));
const precioDe = (p) => (p ? Number(p.plat_precio ?? p.precio) : null);

export default function PoncheSuizo() {
  usePageTitle('Ponche Suizo × Sal y Canela');
  const raiz = useRef(null);
  const linea = useRef(null);
  const video = useRef(null);
  useRevelar(raiz);
  useScrollVars(raiz, linea);

  // Video de fondo: no se descarga con «reducir movimiento» ni con ahorro de datos (queda el degradado)
  const [conVideo] = useState(() => typeof window !== 'undefined' && !sinMovimiento() && !navigator.connection?.saveData);
  const videoListo = useSinBandasNegras(video, conVideo);

  // Precios reales de la carta (si el servidor tarda, la página se ve igual, solo sin el precio)
  const [platos, setPlatos] = useState([]);
  useEffect(() => {
    let vivo = true;
    // En segundo plano, sin la ventana de «Conectando…» (si tarda, la página ya se ve)
    api('/platos', { silencioso: true }).then((r) => { if (vivo) setPlatos(Array.isArray(r) ? r : (r?.data ?? [])); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const ponche = useMemo(() => buscarPlato(platos, /ponche/i), [platos]);
  const aplanchado = useMemo(() => buscarPlato(platos, /aplanch/i), [platos]);
  const postre = useMemo(() => buscarPlato(platos, /cheesecake|torta|pastel/i), [platos]);
  const precioPonche = precioDe(ponche);

  // `id` fijo: el nombre cambia cuando llega la carta (p. ej. «Algo dulce» → «Cheesecake») y la tarjeta
  // no debe volver a montarse (si no, se queda invisible esperando su animación de entrada)
  // Fotos reales de la carta para los bocaditos (hasta 3 platos de Bocaditos, Sanduches o Empanadas)
  const fotosBocaditos = useMemo(
    () => platos.filter((p) => /bocadito|sanduche|empanada/i.test(sinAcentos(p.cat_nombre ?? '')) && p.plat_imagen).slice(0, 3).map((p) => ({ src: p.plat_imagen, alt: p.plat_nombre })),
    [platos],
  );
  const foto = (p) => (p?.plat_imagen ? [{ src: p.plat_imagen, alt: p.plat_nombre }] : []);
  const ACOMPANANTES = [
    { id: 'aplanchado', icono: Wheat, titulo: aplanchado?.plat_nombre ?? 'Aplanchados', texto: 'Hojaldre crocante y dulce: el compañero clásico del ponche en Ambato.', precio: precioDe(aplanchado), to: '/menu?q=Aplanch', fotos: foto(aplanchado) },
    { id: 'postre', icono: CakeSlice, titulo: postre?.plat_nombre ?? 'Algo dulce', texto: 'En Ambato va con torta artesanal; aquí, con el postre de la casa.', precio: precioDe(postre), to: postre ? `/menu?q=${encodeURIComponent(postre.plat_nombre)}` : '/menu', fotos: foto(postre) },
    { id: 'bocaditos', icono: Cookie, titulo: 'Bocaditos de la casa', texto: 'Empanadas, sanduches y dulces de nuestra cocina.', to: '/menu', fotos: fotosBocaditos },
  ];

  const irA = (id) => (e) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: sinMovimiento() ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div className="ps" ref={raiz}>
      <a href="#ps-contenido" className="ps-saltar" onClick={irA('ps-contenido')}>Saltar al contenido</a>

      {/* Barra superior: progreso de lectura, la colaboración y el botón a la carta */}
      <header className="ps-barra">
        <span className="ps-barra__progreso" aria-hidden="true" />
        <div className="ps-wrap ps-barra__in">
          <Link to="/" className="ps-lockup" aria-label="Sal y Canela, ir al inicio">
            <span className="ps-lockup__ponche">Ponche Suizo</span>
            <span className="ps-lockup__x" aria-hidden="true">×</span>
            <span className="ps-lockup__syc">Sal <b>y</b> Canela</span>
          </Link>
          <nav className="ps-barra__nav" aria-label="Secciones">
            <a href="#ps-colab" onClick={irA('ps-colab')}>La colaboración</a>
            <a href="#ps-historia" onClick={irA('ps-historia')}>Historia</a>
            <a href="#ps-disfruta" onClick={irA('ps-disfruta')}>Cómo se disfruta</a>
            <a href="#ps-locales" onClick={irA('ps-locales')}>Locales</a>
          </nav>
          <Link to="/menu" className="ps-btn ps-btn--sm" aria-label="Ver el menú"><span><span className="ps-solo-ancho">Ver el </span>menú</span> <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      <main id="ps-contenido">
        {/* ── Hero ── */}
        <section className="ps-hero" aria-labelledby="ps-titulo">
          <div className="ps-hero__fondo" aria-hidden="true">
            {conVideo && <video ref={video} className={`ps-hero__video${videoListo ? ' listo' : ''}`} src={VIDEO} autoPlay muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback />}
            <span className="ps-hero__velo" />
            <span className="ps-hero__brillo" />
          </div>
          <div className="ps-wrap ps-hero__in">
            <p className="ps-eyebrow" data-ps-reveal><Snowflake size={15} aria-hidden="true" /> Colaboración en Quito</p>
            <h1 id="ps-titulo" className="ps-hero__titulo" data-ps-reveal>
              <span>El ponche de Ambato,</span>
              <em>ahora en nuestra mesa.</em>
            </h1>
            <p className="ps-hero__lead" data-ps-reveal>
              Ponche Suizo y Sal y Canela se juntan: más de 70 años de tradición ambateña, servidos bien fríos junto a la cocina de la abuela.
            </p>
            <div className="ps-hero__ctas" data-ps-reveal>
              <Link to={MENU_PONCHE} className="ps-btn ps-btn--lg">
                Pide tu Ponche Suizo{precioPonche ? ` · ${dinero(precioPonche)}` : ''} <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <a href="#ps-historia" className="ps-btn ps-btn--ghost ps-btn--lg" onClick={irA('ps-historia')}>Conoce su historia</a>
            </div>
          </div>
          {/* Sello giratorio «desde 1952» */}
          <div className="ps-sello" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <defs><path id="ps-circulo" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" /></defs>
              {/* El texto ocupa justo la vuelta completa (2π·46 ≈ 289): no se monta al final, en ningún tamaño ni navegador */}
              <text><textPath href="#ps-circulo" textLength="286" lengthAdjust="spacing">TRADICIÓN AMBATEÑA · RECETA ORIGINAL · </textPath></text>
            </svg>
            <span className="ps-sello__centro"><small>desde</small>1952</span>
          </div>
          <a href="#ps-colab" className="ps-bajar" onClick={irA('ps-colab')} aria-label="Bajar a la colaboración">
            <ArrowDown size={20} aria-hidden="true" />
          </a>
        </section>

        {/* ── Cinta ── */}
        <div className="ps-cinta" aria-hidden="true">
          <div className="ps-cinta__pista">
            {[0, 1].map((k) => (
              <span key={k} className="ps-cinta__grupo">
                {CINTA.map((t) => <span key={t}>{t} <Sparkle size={14} /></span>)}
              </span>
            ))}
          </div>
        </div>

        {/* ── Capítulo 1: la colaboración ── */}
        <section id="ps-colab" className="ps-seccion ps-colab" aria-labelledby="ps-colab-t">
          <div className="ps-wrap">
            <header className="ps-cabeza" data-ps-reveal>
              <p className="ps-capitulo">Capítulo 1</p>
              <h2 id="ps-colab-t">Dos tradiciones, <em>una misma mesa</em></h2>
              <p>Uno nació en una fiesta de Ambato en 1952; el otro, en la cocina de casa. Ahora se encuentran en Quito.</p>
            </header>
            <div className="ps-colab__grid">
              <Inclinable className="ps-marca ps-marca--ponche" data-ps-reveal>
                <span className="ps-marca__ico" aria-hidden="true"><CupSoda size={26} /></span>
                <h3>Ponche Suizo</h3>
                <p className="ps-marca__sub">Tradición ambateña desde 1952</p>
                <p>El batido ecuatoriano que sabe a tradición: espeso, cremoso y siempre bien frío, hecho a mano con la receta original.</p>
              </Inclinable>
              <span className="ps-colab__x" aria-hidden="true">×</span>
              <Inclinable className="ps-marca ps-marca--syc" data-ps-reveal>
                <span className="ps-marca__ico" aria-hidden="true"><UtensilsCrossed size={24} /></span>
                <h3>Sal <b>y</b> Canela</h3>
                <p className="ps-marca__sub">Restaurante artesanal en Quito</p>
                <p>{LEMA_NEGOCIO}</p>
              </Inclinable>
            </div>
            {/* «Deliciosa tradición»: lo que hace único al ponche */}
            <div className="ps-valores" aria-labelledby="ps-valores-t">
              <header className="ps-valores__cab" data-ps-reveal>
                <h3 id="ps-valores-t">Deliciosa tradición</h3>
                <span className="ps-valores__linea" aria-hidden="true" />
                <p>Más de 70 años de historia y sabor</p>
              </header>
              <ul>
                {VALORES.map((v) => (
                  <li key={v.titulo} data-ps-reveal>
                    <span className={`ps-valores__img${v.sello ? ' ps-valores__img--sello' : ''}`}>
                      <img src={v.img} alt={v.alt} width="180" height="180" loading="lazy" decoding="async" />
                    </span>
                    <strong>{v.titulo}</strong>
                    <p>{v.texto}</p>
                  </li>
                ))}
              </ul>
              <div className="ps-valores__cta" data-ps-reveal>
                <a href="#ps-historia" className="ps-btn" onClick={irA('ps-historia')}>Nuestra historia <ArrowDown size={16} aria-hidden="true" /></a>
              </div>
            </div>
          </div>
        </section>

        {/* ── Capítulo 2: historia (línea de tiempo que se llena con el scroll) ── */}
        <section id="ps-historia" className="ps-seccion ps-historia" aria-labelledby="ps-historia-t">
          <div className="ps-wrap">
            <header className="ps-cabeza ps-cabeza--claro" data-ps-reveal>
              <p className="ps-capitulo">Capítulo 2</p>
              <h2 id="ps-historia-t">Una historia que <em>se sirve fría</em></h2>
              <p>De una fiesta para levantar el ánimo de una ciudad, a más de 70 años de vasos llenos.</p>
            </header>
            <ol className="ps-linea" ref={linea}>
              <span className="ps-linea__eje" aria-hidden="true"><span className="ps-linea__relleno" /></span>
              {HISTORIA.map((h, i) => (
                <li key={h.anio} className={`ps-hito ${i % 2 ? 'ps-hito--der' : ''}`} data-hito data-ps-reveal>
                  <span className="ps-hito__punto" aria-hidden="true" />
                  <div className="ps-hito__card">
                    <span className="ps-hito__anio">{h.anio}</span>
                    <h3>{h.titulo}</h3>
                    <p>{h.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="ps-mini-cta" data-ps-reveal>
              <p>La historia se entiende mejor con un vaso en la mano.</p>
              <Link to={MENU_PONCHE} className="ps-btn">Probar el Ponche Suizo <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        {/* ── Cifras ── */}
        <section className="ps-cifras" aria-label="En cifras">
          <div className="ps-wrap ps-cifras__grid">
            {CIFRAS.map((c) => (
              <div key={c.etiqueta} className="ps-cifra" data-ps-reveal>
                <Contador valor={c.valor} sufijo={c.sufijo} />
                <span className="ps-cifra__lbl">{c.etiqueta}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Sírvete uno: el vaso interactivo ── */}
        <section id="ps-show" className="ps-seccion ps-showcase" aria-labelledby="ps-show-t">
          <div className="ps-wrap" data-ps-reveal>
            <PoncheInteractivo precio={precioPonche} menuPonche={MENU_PONCHE} />
          </div>
        </section>

        {/* ── Capítulo 3: cómo se disfruta ── */}
        <section id="ps-disfruta" className="ps-seccion ps-disfruta" aria-labelledby="ps-disfruta-t">
          <div className="ps-wrap">
            <header className="ps-cabeza" data-ps-reveal>
              <p className="ps-capitulo">Capítulo 3</p>
              <h2 id="ps-disfruta-t">Cómo se <em>disfruta</em></h2>
              <p>Así lo piden en Ambato desde hace décadas: un vaso bien frío y algo dulce o crocante al lado.</p>
            </header>
            {/* El ritual en 3 pasos, unidos por una línea */}
            <ol className="ps-ritual" data-ps-reveal>
              <li><span className="ps-ritual__n">01</span><Snowflake size={20} aria-hidden="true" /><strong>Bien frío</strong><span>Recién servido, para el calor de la tarde</span></li>
              <li><span className="ps-ritual__n">02</span><Sparkles size={20} aria-hidden="true" /><strong>Cremoso</strong><span>Batido a mano, espeso como un helado</span></li>
              <li><span className="ps-ritual__n">03</span><HandHeart size={20} aria-hidden="true" /><strong>Para todos</strong><span>Lo disfrutan grandes y chicos</span></li>
            </ol>

            {/* Bento: el ponche como protagonista y sus acompañantes en filas */}
            <div className="ps-bento">
              <Inclinable className="ps-estrella" data-ps-reveal>
                {/* La foto real del ponche, donde se pide */}
                <span className="ps-estrella__foto">
                  <img src={FOTO_PONCHE} alt="Vaso de Ponche Suizo espeso y cremoso, sobre la mesa" width="775" height="853" loading="lazy" decoding="async" />
                </span>
                <span className="ps-estrella__tag">La estrella</span>
                <h3>{ponche?.plat_nombre ?? 'Ponche Suizo'}</h3>
                <p>Espeso, cremoso y servido bien frío, casi como un helado. La receta ambateña de siempre, ahora en Quito.</p>
                <div className="ps-estrella__pie">
                  <span className={`ps-estrella__precio${precioPonche ? '' : ' sin-precio'}`}>{precioPonche ? dinero(precioPonche) : 'Precio en la carta'}{precioPonche && <small>el vaso</small>}</span>
                  <Link to={MENU_PONCHE} className="ps-btn">Pídelo <ArrowRight size={16} aria-hidden="true" /></Link>
                </div>
              </Inclinable>
              <div className="ps-acomp" data-ps-reveal>
                <p className="ps-acomp__titulo">Para acompañar</p>
                <ul>
                  {ACOMPANANTES.map((m) => (
                    <li key={m.id}>
                      <Link to={m.to} className="ps-acomp__fila" aria-label={`${m.titulo}${m.precio ? `, ${dinero(m.precio)}` : ''}: ver en el menú`}>
                        {/* Foto real de la carta (los bocaditos, en abanico); si no hay, un ícono */}
                        {m.fotos.length ? (
                          <span className={`ps-acomp__fotos n${m.fotos.length}`} aria-hidden="true">
                            {m.fotos.map((f) => <img key={f.src} src={f.src} alt="" width="84" height="84" loading="lazy" decoding="async" />)}
                          </span>
                        ) : (
                          <span className="ps-acomp__ico" aria-hidden="true"><m.icono size={30} /></span>
                        )}
                        <span className="ps-acomp__txt"><strong>{m.titulo}</strong><span>{m.texto}</span></span>
                        <span className={`ps-acomp__precio${m.precio ? '' : ' sin-precio'}`}>{m.precio ? dinero(m.precio) : 'Ver carta'}</span>
                        <span className="ps-acomp__ir" aria-hidden="true"><ArrowRight size={18} /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Dónde encontrarlo (locales y horarios) ── */}
        <section id="ps-locales" className="ps-seccion ps-donde" aria-labelledby="ps-locales-t">
          <div className="ps-wrap">
            <header className="ps-cabeza" data-ps-reveal>
              <p className="ps-capitulo">Dónde encontrarlo</p>
              <h2 id="ps-locales-t">De Ambato <em>a tu mesa</em></h2>
              <p>Además de Sal y Canela, el ponche se sirve en sus locales de siempre. Mira cuál está abierto ahora (hora de Ecuador).</p>
            </header>
            <div data-ps-reveal><Locales menuPonche={MENU_PONCHE} /></div>
          </div>
        </section>

        {/* ── Visítanos ── */}
        <section id="ps-visita" className="ps-seccion ps-visita" aria-labelledby="ps-visita-t">
          <div className="ps-wrap ps-visita__grid">
            <div data-ps-reveal>
              <p className="ps-capitulo">Visítanos</p>
              <h2 id="ps-visita-t">Tu ponche te espera <em>en Quito</em></h2>
              <p className="ps-visita__lead">Pásate por Sal y Canela y pídelo para la mesa o para llevar.</p>
              <ul className="ps-datos">
                <li><MapPin size={18} aria-hidden="true" /><span><strong>Dirección</strong>Mercado Iñaquito · {DIRECCION_NEGOCIO}</span></li>
                <li><Clock size={18} aria-hidden="true" /><span><strong>Horario</strong>{HORARIO_NEGOCIO}</span></li>
                <li><Phone size={18} aria-hidden="true" /><span><strong>Teléfono</strong><a href={`tel:${TELEFONO_NEGOCIO.replace(/\s/g, '')}`}>{TELEFONO_NEGOCIO}</a></span></li>
              </ul>
              <div className="ps-visita__ctas">
                <a href={MAPA} target="_blank" rel="noopener noreferrer" className="ps-btn ps-btn--ghost-osc">Cómo llegar <MapPin size={16} aria-hidden="true" /></a>
              </div>
            </div>
            <div className="ps-final" data-ps-reveal>
              <span className="ps-final__vaso" aria-hidden="true"><img src={FOTO_PONCHE} alt="" width="120" height="120" loading="lazy" decoding="async" /></span>
              <h3>Un vaso de historia, <em>a un toque</em></h3>
              <p>Mira la carta completa y arma tu pedido desde aquí.</p>
              <Link to="/menu" className="ps-btn ps-btn--lg ps-btn--bloque">Ver el menú <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link to={MENU_PONCHE} className="ps-final__alt">Ir directo al Ponche Suizo</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="ps-pie">
        <div className="ps-wrap ps-pie__in">
          <span className="ps-lockup ps-lockup--pie">
            <span className="ps-lockup__ponche">Ponche Suizo</span>
            <span className="ps-lockup__x" aria-hidden="true">×</span>
            <span className="ps-lockup__syc">Sal <b>y</b> Canela</span>
          </span>
          <div>
            <p className="ps-pie__lema">Desde 1952 · Tradición gastronómica de Ambato</p>
            <p>Ponche Frío / Ponche Suizo. Historia, locales y horarios según <a href="https://ponchefrio.com/" target="_blank" rel="noopener noreferrer">ponchefrio.com</a>.</p>
          </div>
          <div className="ps-pie__der">
            <ul className="ps-redes" aria-label="Redes de Ponche Suizo">
              {REDES.map((r) => (
                <li key={r.label}>
                  <a href={r.href} target="_blank" rel="noopener noreferrer" aria-label={r.label} data-tip={r.label}><r.icono size={18} aria-hidden="true" /></a>
                </li>
              ))}
            </ul>
            <nav aria-label="Enlaces">
              <Link to="/">Sal y Canela</Link>
              <Link to="/menu">Menú</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
