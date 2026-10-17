import { useEffect, useState } from 'react';
import { Catalogo, MenuDia } from '../api/client';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { usePageTitle } from '../components/ui';
import { normalizarPlato, precioTxt, sinAcentos } from '../components/publico/catalogo';
import { CAMPOS_MENU_DIA, valorMenuDia } from '../components/publico/MenuDelDiaHoy';
import { CategoryIcon } from '../utils/icons';
import { fmtDateLong, horaEc, todayEc } from '../utils/format';
import { CATEGORIA_ALMUERZOS } from '../utils/reglas-pedido';
import '../components/publico/publico.css';

/** Foto del plato o el ícono de la categoría si no tiene (o si la imagen falla). */
function Foto({ src, categoria }) {
  const [error, setError] = useState(false);
  if (!src || error) {
    return (
      <div className="pantalla-menu__item-foto pantalla-menu__ph" aria-hidden="true">
        <CategoryIcon categoria={categoria} size={72} />
      </div>
    );
  }
  return <img className="pantalla-menu__item-foto" src={src} alt="" onError={() => setError(true)} />;
}

/**
 * Pantalla de TV del local (/pantalla-menu, sin PublicLayout; 02 §20.12 y pantalla-menu.html).
 * - Si hay Menú del Día registrado hoy: 4 tarjetas (sopa, plato fuerte, ensalada, jugo) con la foto
 *   del plato cuando el nombre coincide con uno de la carta.
 * - Si no: los platos activos de «Almuerzos» con ingredientes y precio (comportamiento del estático).
 * Se refresca con `menu:changed` / `products:changed` y, sin socket, cada 60 s. Reloj cada 30 s.
 */
export default function PantallaMenu() {
  usePageTitle('Menú del Día');
  const [hoy, setHoy] = useState(todayEc);
  const [hora, setHora] = useState(horaEc);
  const [datos, setDatos] = useState(null); // { menu, platos } | null mientras carga

  const cargar = () => {
    const fecha = todayEc();
    setHoy(fecha);
    // Un fallo pasajero no vacía la TV: se conserva la parte ya mostrada (del mismo día)
    Promise.allSettled([MenuDia.dia(fecha), Catalogo.platos()]).then(([m, p]) => {
      setDatos((prev) => {
        const previo = prev?.fecha === fecha ? prev : null;
        if (m.status === 'rejected' && p.status === 'rejected' && prev) return prev;
        return {
          fecha,
          menu: m.status === 'fulfilled' ? m.value : previo?.menu ?? null,
          platos: p.status === 'fulfilled' ? (p.value ?? []).map(normalizarPlato) : prev?.platos ?? [],
        };
      });
    });
  };

  useEffect(() => {
    cargar();
    const t = setInterval(() => setHora(horaEc()), 30000);
    return () => clearInterval(t);
  }, []);
  useCanal('menu:changed', cargar);
  useCanal('products:changed', cargar);
  usePollingRespaldo(cargar, 60000);

  const porNombre = new Map((datos?.platos ?? []).map((p) => [sinAcentos(p.nombre), p]));
  const campos = CAMPOS_MENU_DIA
    .map((c) => {
      const valor = valorMenuDia(datos?.menu, c.key);
      return valor ? { ...c, valor, plato: porNombre.get(sinAcentos(valor)) } : null;
    })
    .filter(Boolean);
  const almuerzos = (datos?.platos ?? []).filter((p) => p.categoria === CATEGORIA_ALMUERZOS);

  return (
    // tabIndex + role=region: si el contenido desborda (muchos platos), también se desplaza con el teclado
    <section className="pantalla-menu" aria-label="Menú del día" role="region" tabIndex={0}>
      <div className="pantalla-menu__reloj" aria-label={`Hora: ${hora}`}>{hora}</div>
      <div className="pantalla-menu__logo">Sal <span>y</span> Canela</div>
      <h1 className="pantalla-menu__titulo">Menú del Día</h1>
      <div className="pantalla-menu__fecha">{fmtDateLong(hoy)}</div>

      {!datos ? (
        <p className="pantalla-menu__vacio" role="status">Cargando…</p>
      ) : campos.length > 0 ? (
        <div className="pantalla-menu__contenido">
          {campos.map((c) => (
            <div key={c.key} className="pantalla-menu__item">
              <Foto src={c.plato?.imagen} categoria={c.plato?.categoria ?? c.label} />
              <div className="pantalla-menu__item-info">
                <div className="pantalla-menu__seccion-lbl">{c.label}</div>
                <div className="pantalla-menu__item-nombre">{c.valor}</div>
                {c.plato?.descripcion && <div className="pantalla-menu__item-desc">{c.plato.descripcion}</div>}
              </div>
            </div>
          ))}
        </div>
      ) : almuerzos.length > 0 ? (
        <div className="pantalla-menu__contenido">
          {almuerzos.map((p) => (
            <div key={p.id} className="pantalla-menu__item">
              <Foto src={p.imagen} categoria={p.categoria} />
              <div className="pantalla-menu__item-info">
                <div className="pantalla-menu__item-nombre">{p.nombre}</div>
                {p.ingredientes.length > 0 && (
                  <div className="pantalla-menu__seccion">
                    <div className="pantalla-menu__seccion-lbl">Ingredientes</div>
                    <div className="pantalla-menu__item-desc">{p.ingredientes.map((i) => i.nombre).join(', ')}</div>
                  </div>
                )}
                <div className="pantalla-menu__seccion">
                  <div className="pantalla-menu__seccion-lbl">Precio</div>
                  <div className="pantalla-menu__item-precio">${precioTxt(p.precio)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="pantalla-menu__vacio">Todavía no hay menú del día ni almuerzos activos hoy. Regístralo en el panel, en Menú del Día o Productos.</p>
      )}
    </section>
  );
}
