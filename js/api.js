/**
 * Cliente API para Google Apps Script (POST text/plain sin CORS preflight),
 * almacenamiento seguro de configuración/sesión y caché de consulta sin internet.
 */
(function (global) {
  'use strict';

  var K_CFG = 'mass_pwa_cfg_v1';
  var K_SES = 'mass_pwa_ses_v1';
  var K_CACHE_PREFIX = 'mass_pwa_cache_v1_';

  var GAS_PREFIX = 'https://script.google.com/macros/s/';
  var GAS_SUFFIX = '/exec';

  var sesionMemoria = { pin: '', rol: '', recordar: true };

  // ---------------------------------------------------------------- configuración de Google Sheets

  function leerConfig() {
    try {
      var raw = localStorage.getItem(K_CFG);
      if (!raw) return { kpisUrl: '', vencUrl: '', local: '' };
      var c = JSON.parse(raw);
      return {
        kpisUrl: limpiarUrl(c.kpisUrl),
        vencUrl: limpiarUrl(c.vencUrl),
        local: String(c.local || '').trim()
      };
    } catch (e) {
      return { kpisUrl: '', vencUrl: '', local: '' };
    }
  }

  function guardarConfig(cfg) {
    var limpio = {
      kpisUrl: limpiarUrl(cfg.kpisUrl),
      vencUrl: limpiarUrl(cfg.vencUrl),
      local: String(cfg.local || '').trim()
    };
    localStorage.setItem(K_CFG, JSON.stringify(limpio));
    return limpio;
  }

  function tieneConfig() {
    var c = leerConfig();
    return Boolean(c.kpisUrl || c.vencUrl);
  }

  function limpiarUrl(u) {
    var t = String(u || '').trim();
    if (!t) return '';
    // Si pegaron solo el ID de despliegue, reconstruir la URL completa
    if (/^[A-Za-z0-9_\-]{30,}$/.test(t) && t.indexOf('http') !== 0) {
      return GAS_PREFIX + t + GAS_SUFFIX;
    }
    return t;
  }

  function esUrlValida(u) {
    if (!u) return false;
    try {
      var p = new URL(u);
      return p.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  function extraerIdGas(url) {
    if (!url) return '';
    if (url.indexOf(GAS_PREFIX) === 0 && url.slice(-GAS_SUFFIX.length) === GAS_SUFFIX) {
      var id = url.slice(GAS_PREFIX.length, -GAS_SUFFIX.length);
      if (/^[A-Za-z0-9_\-]+$/.test(id)) return id;
    }
    return '';
  }

  /**
   * Genera un enlace compacto para compartir con el personal (SIN incluir el PIN).
   * Usa el hash (#) para que las URLs no se envíen a registros del servidor de hosting.
   */
  function construirEnlaceCompartir(cfg) {
    var base = global.location.origin + global.location.pathname;
    var idK = extraerIdGas(cfg.kpisUrl);
    var idV = extraerIdGas(cfg.vencUrl);

    var params = [];
    if (cfg.kpisUrl) params.push(idK ? 'k=' + encodeURIComponent(idK) : 'ku=' + encodeURIComponent(cfg.kpisUrl));
    if (cfg.vencUrl) params.push(idV ? 'v=' + encodeURIComponent(idV) : 'vu=' + encodeURIComponent(cfg.vencUrl));
    if (cfg.local) params.push('l=' + encodeURIComponent(cfg.local));
    return base + '#' + params.join('&');
  }

  /** Parsea un enlace o hash de invitación y devuelve { kpisUrl, vencUrl, local } o null. */
  function parsearEnlaceCompartir(texto) {
    if (!texto) return null;
    var s = String(texto).trim();
    var idx = s.indexOf('#');
    var hash = idx >= 0 ? s.slice(idx + 1) : (s.indexOf('k=') >= 0 || s.indexOf('v=') >= 0 || s.indexOf('ku=') >= 0 || s.indexOf('vu=') >= 0 ? s : '');
    if (!hash) return null;

    var sp = new URLSearchParams(hash);
    var kpisUrl = sp.get('ku') || (sp.get('k') ? GAS_PREFIX + sp.get('k') + GAS_SUFFIX : '');
    var vencUrl = sp.get('vu') || (sp.get('v') ? GAS_PREFIX + sp.get('v') + GAS_SUFFIX : '');
    var local = sp.get('l') || '';
    if (!kpisUrl && !vencUrl) return null;
    if ((kpisUrl && !esUrlValida(kpisUrl)) || (vencUrl && !esUrlValida(vencUrl))) return null;
    return { kpisUrl: kpisUrl, vencUrl: vencUrl, local: local };
  }

  // ---------------------------------------------------------------- sesión PIN

  function cargarSesionGuardada() {
    try {
      var raw = localStorage.getItem(K_SES);
      if (!raw) return sesionMemoria;
      var s = JSON.parse(raw);
      if (s && s.pin && s.rol) {
        sesionMemoria = { pin: String(s.pin), rol: String(s.rol), recordar: true };
      }
    } catch (e) {}
    return sesionMemoria;
  }

  function guardarSesion(pin, rol, recordar) {
    sesionMemoria = { pin: String(pin || ''), rol: String(rol || ''), recordar: Boolean(recordar) };
    if (recordar && sesionMemoria.pin) {
      try {
        localStorage.setItem(K_SES, JSON.stringify({ pin: sesionMemoria.pin, rol: sesionMemoria.rol }));
      } catch (e) {}
    } else {
      try { localStorage.removeItem(K_SES); } catch (e) {}
    }
  }

  function obtenerSesion() {
    if (!sesionMemoria.pin) cargarSesionGuardada();
    return sesionMemoria;
  }

  function esCoordinador() {
    return obtenerSesion().rol === 'coordinador';
  }

  /** Borra PIN guardado y toda la caché local de datos (al cerrar sesión o revocar PIN). */
  function limpiarDatosSensibles() {
    sesionMemoria = { pin: '', rol: '', recordar: true };
    try { localStorage.removeItem(K_SES); } catch (e) {}
    limpiarCacheDatos();
  }

  function desconectarTienda() {
    limpiarDatosSensibles();
    try { localStorage.removeItem(K_CFG); } catch (e) {}
  }

  // ---------------------------------------------------------------- caché offline (solo lectura)

  function guardarCache(clave, datos) {
    try {
      localStorage.setItem(K_CACHE_PREFIX + clave, JSON.stringify({
        guardado: new Date().toISOString(),
        datos: datos
      }));
    } catch (e) {}
  }

  function leerCache(clave) {
    try {
      var raw = localStorage.getItem(K_CACHE_PREFIX + clave);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function limpiarCacheDatos() {
    try {
      var borrar = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(K_CACHE_PREFIX) === 0) borrar.push(k);
      }
      borrar.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  }

  // ---------------------------------------------------------------- llamadas HTTP a Apps Script

  function crearError(codigo, mensaje, red) {
    var e = new Error(mensaje);
    e.codigo = codigo;
    e.esRed = Boolean(red);
    return e;
  }

  function llamarUrl(url, payload, timeoutMs) {
    if (!url || !esUrlValida(url)) {
      return Promise.reject(crearError('URL_INVALIDA', 'Falta configurar una URL HTTPS válida de Google Apps Script.'));
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.reject(crearError('SIN_CONEXION', 'Sin conexión a internet.', true));
    }

    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 22000) : null;

    return fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload || {}),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (resp) {
      if (timer) clearTimeout(timer);
      return resp.text().then(function (txt) {
        var data;
        try {
          data = JSON.parse(txt);
        } catch (parseErr) {
          throw crearError(
            'RESPUESTA_NO_JSON',
            'Google Apps Script no devolvió JSON. Verifica que el enlace termine en /exec y esté publicado con acceso "Cualquier usuario".'
          );
        }
        if (!data || data.ok === false) {
          throw crearError((data && data.code) || 'ERROR_API', (data && data.error) || 'Error del servidor.');
        }
        return data;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.codigo) throw err;
      if (err && err.name === 'AbortError') {
        throw crearError('TIMEOUT', 'La hoja tardó demasiado en responder. Revisa tu conexión.', true);
      }
      throw crearError('SIN_CONEXION', 'No se pudo conectar con Google Sheets. Revisa tu internet.', true);
    });
  }

  function llamarModulo(modulo, action, extra) {
    var cfg = leerConfig();
    var url = modulo === 'kpis' ? cfg.kpisUrl : cfg.vencUrl;
    var ses = obtenerSesion();
    var payload = Object.assign({}, extra || {}, { action: action, pin: ses.pin });
    return llamarUrl(url, payload).then(function (res) {
      if (res.rol && res.rol !== ses.rol) {
        guardarSesion(ses.pin, res.rol, ses.recordar);
      }
      if (res.local && res.local !== cfg.local) {
        cfg.local = res.local;
        guardarConfig(cfg);
      }
      return res;
    });
  }

  function ping(url) {
    return llamarUrl(url, { action: 'ping' }, 15000);
  }

  /** Verifica el PIN contra todas las hojas configuradas y exige consistencia. */
  function verificarPinEnHojas(pin) {
    var cfg = leerConfig();
    var tareas = [];
    if (cfg.kpisUrl) tareas.push({ mod: 'kpis', p: llamarUrl(cfg.kpisUrl, { action: 'verificarPin', pin: pin }) });
    if (cfg.vencUrl) tareas.push({ mod: 'vencimientos', p: llamarUrl(cfg.vencUrl, { action: 'verificarPin', pin: pin }) });
    if (!tareas.length) {
      return Promise.reject(crearError('SIN_CONFIG', 'Primero configura al menos una hoja de Google Sheets.'));
    }

    return Promise.all(tareas.map(function (t) {
      return t.p.then(
        function (res) { return { ok: true, mod: t.mod, res: res }; },
        function (err) { return { ok: false, mod: t.mod, err: err }; }
      );
    })).then(function (resultados) {
      var exitos = resultados.filter(function (r) { return r.ok; });
      var fallos = resultados.filter(function (r) { return !r.ok; });

      if (!exitos.length) {
        throw fallos[0].err;
      }

      var aviso = '';
      if (fallos.length) {
        var modF = fallos[0].mod === 'kpis' ? 'KPIs' : 'Vencimientos';
        if (fallos[0].err && fallos[0].err.codigo === 'PIN_INCORRECTO') {
          aviso = 'El PIN entró en una hoja pero no coincide en ' + modF + '. El coordinador debe sincronizar los PINs en Ajustes.';
        } else {
          aviso = 'No se pudo validar ' + modF + ': ' + fallos[0].err.message;
        }
      }

      // Tomar rol más seguro en caso de desincronización temporal
      var roles = exitos.map(function (r) { return r.res.rol; });
      var rol = roles.every(function (x) { return x === 'coordinador'; }) ? 'coordinador' : 'equipo';
      var local = (exitos.find(function (r) { return r.mod === 'vencimientos' && r.res.local; }) || exitos[0]).res.local || cfg.local;

      if (local && local !== cfg.local) {
        cfg.local = local;
        guardarConfig(cfg);
      }

      return { rol: rol, local: local, aviso: aviso };
    });
  }

  /** Cambia PINs (y nombre del local opcional) en TODAS las hojas conectadas a la vez. */
  function cambiarPinesEnHojas(pinActual, pinEquipo, pinCoordinador, nombreLocal) {
    var cfg = leerConfig();
    var tareas = [];
    var payload = {
      action: 'cambiarPines',
      pin: pinActual,
      pinEquipo: pinEquipo,
      pinCoordinador: pinCoordinador,
      local: nombreLocal || ''
    };
    if (cfg.kpisUrl) tareas.push({ mod: 'KPIs', p: llamarUrl(cfg.kpisUrl, payload) });
    if (cfg.vencUrl) tareas.push({ mod: 'Vencimientos', p: llamarUrl(cfg.vencUrl, payload) });

    return Promise.all(tareas.map(function (t) {
      return t.p.then(
        function (res) { return { ok: true, mod: t.mod, res: res }; },
        function (err) { return { ok: false, mod: t.mod, err: err }; }
      );
    }));
  }

  global.MassAPI = {
    leerConfig: leerConfig,
    guardarConfig: guardarConfig,
    tieneConfig: tieneConfig,
    limpiarUrl: limpiarUrl,
    esUrlValida: esUrlValida,
    construirEnlaceCompartir: construirEnlaceCompartir,
    parsearEnlaceCompartir: parsearEnlaceCompartir,
    cargarSesionGuardada: cargarSesionGuardada,
    guardarSesion: guardarSesion,
    obtenerSesion: obtenerSesion,
    esCoordinador: esCoordinador,
    limpiarDatosSensibles: limpiarDatosSensibles,
    desconectarTienda: desconectarTienda,
    guardarCache: guardarCache,
    leerCache: leerCache,
    limpiarCacheDatos: limpiarCacheDatos,
    llamarModulo: llamarModulo,
    ping: ping,
    verificarPinEnHojas: verificarPinEnHojas,
    cambiarPinesEnHojas: cambiarPinesEnHojas
  };
})(window);
