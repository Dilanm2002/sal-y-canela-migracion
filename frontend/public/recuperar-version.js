/*
 * Recuperación tras publicar una versión nueva (pantalla en blanco).
 * Cada despliegue cambia los nombres de los archivos de /assets y borra los anteriores, pero la red
 * de Render puede seguir entregando la página vieja unos minutos. Si un archivo de /assets ya no
 * existe, se recarga con un parámetro único (?v=…) que la red no tiene guardado, así llega la
 * página nueva. Como mucho 3 intentos por minuto, para no entrar en bucle (p. ej. sin internet).
 * Es un archivo aparte (no inline) porque la política de seguridad solo permite scripts propios.
 */
(function () {
  var CLAVE = 'sc-recarga-version';

  function recargar() {
    var estado;
    try {
      estado = JSON.parse(sessionStorage.getItem(CLAVE) || 'null');
      if (!estado || Date.now() - estado.t > 60000) estado = { t: Date.now(), n: 0 };
      if (estado.n >= 3) return false;
      estado.n += 1;
      sessionStorage.setItem(CLAVE, JSON.stringify(estado));
    } catch (e) {
      return false;
    }
    var url = new URL(window.location.href);
    url.searchParams.set('v', Date.now().toString(36));
    window.location.replace(url.toString());
    return true;
  }

  window.__scRecargarVersion = recargar;

  // Un <script> o <link> de /assets que no cargó (404 del archivo de la versión anterior)
  window.addEventListener('error', function (e) {
    var el = e.target;
    var src = el && (el.src || el.href);
    if (src && src.indexOf('/assets/') !== -1) recargar();
  }, true);
})();
