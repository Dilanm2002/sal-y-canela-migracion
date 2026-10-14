import { Link } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import { Alert, usePageTitle } from '../components/ui';
import { CORREO_NEGOCIO } from '../utils/negocio';
import '../components/publico/publico.css';

/**
 * Política de privacidad (Sal-y-Canela/privacidad.html). El texto se conserva y solo se ajusta
 * lo que cambió con la migración: los datos ya no viven en Supabase sino en el servidor propio
 * del restaurante, y no hay acceso con Google.
 */
export default function Privacidad() {
  usePageTitle('Política de privacidad');
  return (
    <div className="privacidad">
      <div className="container">
        <article className="card prose">
          <h1>Política de privacidad</h1>
          <p className="muted"><strong>Última actualización:</strong> octubre de 2026</p>

          <p>
            En Sal y Canela ("nosotros") respetamos tu privacidad. Este documento explica qué información recopilamos a
            través de nuestro sitio web y aplicación de pedidos, para qué la usamos y qué derechos tienes sobre ella.
          </p>

          <h2>1. Datos que recopilamos</h2>
          <ul>
            <li><strong>Al crear una cuenta:</strong> nombre, apellido, nombre de usuario, correo electrónico, teléfono y contraseña (esta última se guarda cifrada, nunca en texto plano).</li>
            <li><strong>Al hacer un pedido:</strong> los platos elegidos, la mesa o modalidad (para llevar), y el historial de tus pedidos y pagos si tienes una cuenta.</li>
            <li><strong>Al escribirnos por el formulario de contacto:</strong> nombre, correo, teléfono (opcional) y el mensaje que envíes.</li>
          </ul>

          <h2>2. Para qué usamos tus datos</h2>
          <ul>
            <li>Gestionar tu cuenta y tu sesión.</li>
            <li>Procesar y dar seguimiento a tus pedidos.</li>
            <li>Responder tus mensajes o consultas.</li>
            <li>Mejorar nuestro menú y servicio con base en lo que más se pide.</li>
          </ul>
          <p>No vendemos ni compartimos tus datos personales con terceros para fines publicitarios.</p>

          <h2>3. Dónde se guardan tus datos</h2>
          <p>
            Guardamos esta información en la base de datos del restaurante, a la que solo se accede a través de nuestro
            servidor con conexión cifrada. El acceso a los datos operativos del negocio (pedidos, gastos, mensajes) está
            restringido por permisos: las acciones sensibles (cobrar un pedido, leer mensajes de contacto) requieren una
            sesión de personal autorizado.
          </p>
          <p>
            En tu navegador solo guardamos lo necesario para que el sitio funcione: tu sesión (mientras la pestaña está
            abierta) y tu orden en curso, para que no la pierdas si cierras la página.
          </p>

          <h2>4. Tus derechos</h2>
          <p>De acuerdo con la Ley Orgánica de Protección de Datos Personales del Ecuador, puedes solicitarnos en cualquier momento:</p>
          <ul>
            <li><strong>Acceso</strong> a los datos que tenemos sobre ti.</li>
            <li><strong>Rectificación</strong> de datos incorrectos o desactualizados.</li>
            <li><strong>Eliminación</strong> de tu cuenta y tus datos personales.</li>
            <li><strong>Oposición</strong> al uso de tus datos para fines específicos.</li>
          </ul>
          <p>
            Para ejercer cualquiera de estos derechos, escríbenos a <a href={`mailto:${CORREO_NEGOCIO}`}>{CORREO_NEGOCIO}</a> o
            usa el <Link to="/contacto">formulario de contacto</Link> del sitio.
          </p>

          <h2>5. Cambios a esta política</h2>
          <p>
            Podemos actualizar este documento ocasionalmente. Si hacemos cambios importantes, lo indicaremos en esta misma
            página con una nueva fecha de "última actualización".
          </p>

          <Alert tone="info" icon={Info} title="Nota">
            Este documento es una plantilla general redactada para reflejar honestamente cómo funciona hoy la aplicación.
            No reemplaza asesoría legal: antes de operar formalmente, conviene que un abogado la revise para confirmar que
            cumple con todos los requisitos de la Ley Orgánica de Protección de Datos Personales del Ecuador.
          </Alert>

          <p style={{ marginTop: 24 }}>
            <Link to="/" className="btn"><ArrowLeft size={18} aria-hidden="true" /> Volver al inicio</Link>
          </p>
        </article>
      </div>
    </div>
  );
}
