/**
 * Landing Ponche Suizo › «Dónde encontrarlo»: pestañas por local con el horario de la semana
 * (hoy resaltado) y si está abierto ahora, con la hora de cada local (Ecuador o New Jersey). Datos de ponchefrio.com y de Sal y Canela.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, Phone, Store, UtensilsCrossed } from 'lucide-react';
import { DIRECCION_NEGOCIO, TELEFONO_NEGOCIO } from '../../utils/negocio';

// Sal y Canela está dentro del Mercado Iñaquito: un solo local (el enlace de mapa es el del mercado)
const MAPA_SYC = 'https://maps.app.goo.gl/v5N5dzXKxwTzeDbB9';

/**
 * `horario[d]`: tramos [desde, hasta] del día d (0 = domingo … 6 = sábado); [] = cerrado;
 * 'pronto' = «Próximamente»; `horario: null` = sin horario confirmado.
 */
const LOCALES = [
  {
    id: 'syc', nombre: 'Sal y Canela', zona: 'Mercado Iñaquito, Quito', etiqueta: 'Colaboración', direccion: `Mercado Iñaquito · ${DIRECCION_NEGOCIO}`, telefono: TELEFONO_NEGOCIO, mapa: MAPA_SYC,
    // Lunes a viernes (sábado y domingo, cerrado)
    horario: [[], [['07:00', '18:00']], [['07:00', '18:00']], [['07:00', '18:00']], [['07:00', '18:00']], [['07:00', '18:00']], []],
  },
  {
    id: 'ambato', nombre: 'Ponche Frío Ambato', zona: 'Ambato', etiqueta: 'Donde nació', direccion: 'Bolívar y Lalama, Ambato, Tungurahua', telefono: '03-242-5305', mapa: 'https://maps.app.goo.gl/uFmj5bBfJLkXs42w7',
    horario: [[['09:00', '22:00']], [], [['10:00', '22:00']], [['10:00', '22:00']], [['10:00', '22:00']], [['12:00', '22:00']], [['09:00', '22:00']]],
  },
  {
    id: 'conocoto', nombre: 'Conocoto', zona: 'Valle de los Chillos', direccion: 'Sucre A, Pedro María Proaño y Bruning 1-56, Conocoto', mapa: 'https://maps.app.goo.gl/sZ3PuH8Zi6veGxPCA',
    horario: [
      [['08:00', '13:00'], ['15:00', '20:00']], [], [['08:00', '13:00'], ['15:00', '21:00']], [['08:00', '13:00']],
      [['15:00', '21:00']], [['08:00', '13:00'], ['15:00', '21:00']], [['08:00', '13:00'], ['15:00', '21:00']],
    ],
  },
  {
    id: 'nj', nombre: 'Ponche Suizo New Jersey', zona: 'Estados Unidos', direccion: '210 Somerset St, North Plainfield, NJ 07060',
    mapa: 'https://maps.app.goo.gl/e752UtDeQVNTrhT77',
    // Lunes a domingo 06:00–22:00, en hora de New Jersey (desde el 22 de septiembre, según @ponchesuizonj)
    zonaHoraria: 'America/New_York', nombreHora: 'hora de New Jersey',
    horario: Array.from({ length: 7 }, () => [['06:00', '22:00']]),
  },
];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0];

/**
 * Día (0-6) y minuto del día en la zona horaria del local (Ecuador por defecto). New Jersey va una hora
 * adelante de Ecuador de marzo a noviembre (horario de verano): por eso cada local usa su propia hora.
 */
function ahoraEn(zona = 'America/Guayaquil') {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: zona, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const v = (t) => partes.find((x) => x.type === t)?.value;
  return { dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(v('weekday')), min: Number(v('hour')) * 60 + Number(v('minute')) };
}
const aMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** 'abierto' | 'cerrado' | 'desconocido'. */
function estadoDe(local, ahora = ahoraEn(local.zonaHoraria)) {
  const tramos = local.horario?.[ahora.dia];
  if (!local.horario || tramos === 'pronto') return 'desconocido';
  return tramos.some(([a, b]) => ahora.min >= aMin(a) && ahora.min < aMin(b)) ? 'abierto' : 'cerrado';
}
const ESTADO = { abierto: 'Abierto', cerrado: 'Cerrado', desconocido: 'Por confirmar' };
const textoTramos = (t) => (t === 'pronto' ? 'Próximamente' : !t.length ? 'Cerrado' : t.map(([a, b]) => `${a} – ${b}`).join(' · '));

export default function Locales({ menuPonche }) {
  const [sel, setSel] = useState('syc');
  // Se vuelve a calcular cada minuto (cada local con su propia hora)
  const [, setMinuto] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setMinuto((m) => m + 1), 60_000);
    return () => clearInterval(iv);
  }, []);
  const local = LOCALES.find((l) => l.id === sel);
  const ahora = ahoraEn(local.zonaHoraria);
  const estado = estadoDe(local, ahora);

  // Pestañas con flechas del teclado (patrón ARIA tabs)
  const teclas = (e) => {
    const paso = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    const i = LOCALES.findIndex((l) => l.id === sel);
    const sig = LOCALES[(i + paso + LOCALES.length) % LOCALES.length];
    setSel(sig.id);
    document.getElementById(`ps-tab-${sig.id}`)?.focus();
  };

  return (
    <div className="ps-locales">
      <div className="ps-locales__tabs" role="tablist" aria-label="Locales" onKeyDown={teclas}>
        {LOCALES.map((l) => {
          const est = estadoDe(l);
          return (
            <button
              key={l.id}
              id={`ps-tab-${l.id}`}
              type="button"
              role="tab"
              aria-selected={sel === l.id}
              aria-controls="ps-local-panel"
              tabIndex={sel === l.id ? 0 : -1}
              className={`ps-locales__tab${l.id === 'syc' ? ' ps-locales__tab--syc' : ''}`}
              onClick={() => setSel(l.id)}
            >
              <span className="ps-locales__tab-nom">{l.nombre}</span>
              <span className="ps-locales__tab-zona">{l.zona}{l.etiqueta ? ` · ${l.etiqueta}` : ''}</span>
              <span className={`ps-estado ps-estado--${est}`}>{ESTADO[est]}</span>
            </button>
          );
        })}
      </div>

      <div className="ps-locales__panel" id="ps-local-panel" role="tabpanel" aria-labelledby={`ps-tab-${local.id}`} key={local.id}>
        <div className="ps-locales__cab">
          <span className="ps-locales__ico" aria-hidden="true">{local.id === 'syc' ? <UtensilsCrossed size={22} /> : <Store size={22} />}</span>
          <div>
            <h3>{local.nombre}</h3>
            <p>{local.direccion}</p>
          </div>
          <span className={`ps-estado ps-estado--${estado} ps-estado--grande`}>
            {estado === 'abierto' ? 'Abierto ahora' : estado === 'cerrado' ? 'Cerrado ahora' : 'Horario por confirmar'}
          </span>
        </div>

        {local.horario ? (
          <table className="ps-horario">
            <caption className="sr-only">Horario de {local.nombre} ({local.nombreHora ?? 'hora de Ecuador'})</caption>
            <tbody>
              {ORDEN_SEMANA.map((d) => (
                <tr key={d} className={d === ahora.dia ? 'ps-hoy' : undefined}>
                  <th scope="row">{DIAS[d]}{d === ahora.dia && <span className="ps-horario__hoy">Hoy</span>}</th>
                  <td>{textoTramos(local.horario[d])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {local.horario && local.nombreHora && <p className="ps-locales__zona">Horario en {local.nombreHora} (EE. UU.)</p>}
        {!local.horario && (
          <p className="ps-locales__nota">{local.nota}</p>
        )}

        <div className="ps-locales__acciones">
          <a href={local.mapa} target="_blank" rel="noopener noreferrer" className="ps-btn ps-btn--ghost-osc">Cómo llegar <MapPin size={16} aria-hidden="true" /></a>
          {local.telefono && <a href={`tel:${local.telefono.replace(/[\s-]/g, '')}`} className="ps-btn ps-btn--ghost-osc">Llamar <Phone size={16} aria-hidden="true" /></a>}
          {local.id === 'syc' && <Link to={menuPonche} className="ps-btn">Pedir aquí <ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
      </div>
    </div>
  );
}
