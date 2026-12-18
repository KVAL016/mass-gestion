/**
 * Controlador principal de la PWA Unificada MASS.
 * Maneja onboarding, enlaces/QR de invitación (#k=...&v=...), login PIN 2 niveles,
 * navegación por pestañas, instalación PWA (beforeinstallprompt) y modo offline.
 */
(function (global) {
  'use strict';

  var tabActiva = 'venc';
  var offlineActual = false;
  var eventoInstalar = null;
  var refrescoTimer = null;

  function $(id) { return document.getElementById(id); }

  function toast(msg, error) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast ver' + (error ? ' error' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.className = 'toast' + (error ? ' error' : '');
    }, error ? 4800 : 2800);
  }

  function estadoVivo(clase, txt) {
    $('hdrVivo').className = 'vivo ' + (clase || '');
    $('hdrVivoTxt').textContent = txt;
  }

  function horaCorta(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function estaOffline() { return offlineActual; }

  function marcarOnline() {
    var estaba = offlineActual;
    offlineActual = false;
    $('bannerOffline').classList.add('oculto');
    var h = new Date();
    estadoVivo('', 'En vivo · ' + String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0'));
    if (estaba) {
      global.MassKPIs.repintarEstado();
      global.MassVenc.repintarEstado();
    }
  }

  function marcarOffline(fechaCacheIso) {
    var cambio = !offlineActual;
    offlineActual = true;
    var h = horaCorta(fechaCacheIso);
    $('bannerOfflineTxt').textContent = h
      ? 'Sin conexión · Modo consulta (datos guardados a las ' + h + ')'
      : 'Sin conexión a internet · Modo consulta';
    $('bannerOffline').classList.remove('oculto');
    estadoVivo('offline', 'Sin conexión');
    if (cambio) {
      global.MassKPIs.repintarEstado();
      global.MassVenc.repintarEstado();
    }
  }

  function manejarErrorAuth(err) {
    if (!err) return false;
    if (err.codigo === 'PIN_INCORRECTO' || err.codigo === 'PIN_REQUERIDO') {
      global.MassAPI.limpiarDatosSensibles();
      global.MassKPIs.reset();
      global.MassVenc.reset();
      mostrarPantallaPin('Tu PIN cambió o ya no es válido. Ingresa el PIN actual.');
      return true;
    }
    if (err.codigo === 'SOLO_COORDINADOR') {
      toast('Esta acción requiere el PIN de coordinador.', true);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- pantallas

  function ocultarTodasPantallas() {
    $('pantallaOnboarding').classList.add('oculto');
    $('pantallaPin').classList.add('oculto');
    $('pantallaApp').classList.add('oculto');
  }

  function mostrarOnboarding() {
    ocultarTodasPantallas();
    var cfg = global.MassAPI.leerConfig();
    $('onbKpisUrl').value = cfg.kpisUrl || '';
    $('onbVencUrl').value = cfg.vencUrl || '';
    $('onbEstado').classList.add('oculto');
    $('pantallaOnboarding').classList.remove('oculto');
  }

  function mostrarPantallaPin(mensajeError) {
    ocultarTodasPantallas();
    var cfg = global.MassAPI.leerConfig();
    $('pinNombreLocal').textContent = cfg.local ? 'TIENDA ' + cfg.local.toUpperCase() : 'TIENDA MASS';
    $('fPinAcceso').value = '';
    if (mensajeError) {
      $('pinError').textContent = mensajeError;
      $('pinError').classList.remove('oculto');
    } else {
      $('pinError').classList.add('oculto');
    }
    $('pantallaPin').classList.remove('oculto');
    setTimeout(function () { $('fPinAcceso').focus(); }, 80);
  }

  function actualizarCabecera() {
    var cfg = global.MassAPI.leerConfig();
    var coord = global.MassAPI.esCoordinador();
    $('hdrLocal').textContent = cfg.local || 'MASS';
    $('hdrRol').textContent = coord ? 'Coordinador' : 'Equipo';
    $('hdrRol').className = 'pill-rol' + (coord ? ' coord' : '');
  }

  function mostrarApp() {
    ocultarTodasPantallas();
    actualizarCabecera();
    $('pantallaApp').classList.remove('oculto');

    var cfg = global.MassAPI.leerConfig();
    if (tabActiva === 'kpis' && !cfg.kpisUrl && cfg.vencUrl) tabActiva = 'venc';
    if (tabActiva === 'venc' && !cfg.vencUrl && cfg.kpisUrl) tabActiva = 'kpis';

    cambiarTab(tabActiva);
    iniciarAutoRefresco();
  }

  function cambiarTab(nombre) {
    tabActiva = nombre;
    $('vistaKpis').classList.toggle('oculto', nombre !== 'kpis');
    $('vistaVenc').classList.toggle('oculto', nombre !== 'venc');
    $('vistaAjustes').classList.toggle('oculto', nombre !== 'ajustes');

    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
      b.classList.toggle('activo', b.getAttribute('data-tab') === nombre);
    });

    if (nombre === 'kpis') global.MassKPIs.cargar(false);
    else if (nombre === 'venc') global.MassVenc.cargar(false);
    else if (nombre === 'ajustes') global.MassAjustes.render();
  }

  function refrescarVistaActiva(silencioso) {
    if ($('pantallaApp').classList.contains('oculto')) return;
    if (tabActiva === 'kpis') global.MassKPIs.cargar(silencioso);
    else if (tabActiva === 'venc') global.MassVenc.cargar(silencioso);
    else if (tabActiva === 'ajustes') global.MassAjustes.render();
  }

  function iniciarAutoRefresco() {
    clearInterval(refrescoTimer);
    refrescoTimer = setInterval(function () {
      if (!document.hidden && navigator.onLine !== false) {
        refrescarVistaActiva(true);
      }
    }, 45000);
  }

  function cerrarSesion() {
    clearInterval(refrescoTimer);
    global.MassAPI.limpiarDatosSensibles();
    global.MassKPIs.reset();
    global.MassVenc.reset();
    mostrarPantallaPin();
    toast('Sesión cerrada');
  }

  // ---------------------------------------------------------------- enlace / QR de invitación

  function aplicarEnlaceInvitacion(texto, desdeQr) {
    var parsed = global.MassAPI.parsearEnlaceCompartir(texto);
    if (!parsed) {
      if (desdeQr) toast('Ese QR no corresponde a un enlace de configuración de la app MASS.', true);
      return false;
    }
    var actual = global.MassAPI.leerConfig();
    var yaTenía = actual.kpisUrl || actual.vencUrl;
    var esDistinto = actual.kpisUrl !== parsed.kpisUrl || actual.vencUrl !== parsed.vencUrl;

    if (yaTenía && esDistinto) {
      var nombre = parsed.local ? (' "' + parsed.local + '"') : '';
      if (!confirm('¿Conectar este celular a las nuevas hojas de Google Sheets' + nombre + '?')) {
        return false;
      }
    }
    global.MassAPI.limpiarDatosSensibles();
    global.MassKPIs.reset();
    global.MassVenc.reset();
    global.MassAPI.guardarConfig(parsed);
    toast('Tienda conectada ✓ Ingresa el PIN para entrar');
    mostrarPantallaPin();
    return true;
  }

  // ---------------------------------------------------------------- instalación PWA

  function configurarInstalacionPwa() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }

    global.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      eventoInstalar = e;
      $('bannerInstalar').classList.remove('oculto');
      $('btnAjInstalar').classList.remove('oculto');
    });

    global.addEventListener('appinstalled', function () {
      eventoInstalar = null;
      $('bannerInstalar').classList.add('oculto');
      $('btnAjInstalar').classList.add('oculto');
      toast('¡App instalada en tu celular ✓!');
    });

    function dispararInstalacion() {
      if (!eventoInstalar) return;
      eventoInstalar.prompt();
      eventoInstalar.userChoice.then(function () {
        eventoInstalar = null;
        $('bannerInstalar').classList.add('oculto');
      });
    }

    $('btnInstalarPwa').addEventListener('click', dispararInstalacion);
    $('btnAjInstalar').addEventListener('click', dispararInstalacion);
    $('btnCerrarBannerInstalar').addEventListener('click', function () {
      $('bannerInstalar').classList.add('oculto');
    });
  }

  // ---------------------------------------------------------------- eventos iniciales

  function initEventos() {
    // Onboarding
    $('btnOnbEscanearQr').addEventListener('click', function () {
      global.MassScanner.abrir({
        modo: 'qr',
        onDetect: function (valor) { aplicarEnlaceInvitacion(valor, true); }
      });
    });

    $('btnOnbProbar').addEventListener('click', function () {
      global.MassAjustes.probarUrls($('onbKpisUrl').value, $('onbVencUrl').value, $('onbEstado'));
    });

    $('formOnboarding').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var btn = $('btnOnbGuardar');
      btn.disabled = true;
      global.MassAjustes.probarUrls($('onbKpisUrl').value, $('onbVencUrl').value, $('onbEstado')).then(function (res) {
        btn.disabled = false;
        if (!res.ok) return;
        global.MassAPI.guardarConfig({ kpisUrl: res.kpisUrl, vencUrl: res.vencUrl, local: res.local });
        toast('Hojas conectadas ✓');
        mostrarPantallaPin();
      });
    });

    // Pantalla PIN
    $('formPin').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var pin = $('fPinAcceso').value.trim();
      var recordar = $('chkRecordarPin').checked;
      if (!pin) return;

      var btn = $('btnEntrarPin');
      var errBox = $('pinError');
      errBox.classList.add('oculto');
      btn.disabled = true;
      btn.textContent = 'Verificando PIN…';

      global.MassAPI.verificarPinEnHojas(pin).then(function (res) {
        btn.disabled = false;
        btn.textContent = 'Ingresar';
        global.MassAPI.guardarSesion(pin, res.rol, recordar);
        if (res.aviso) toast(res.aviso, true);
        mostrarApp();
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Ingresar';
        errBox.textContent = err.message || 'PIN incorrecto';
        errBox.classList.remove('oculto');
        $('fPinAcceso').select();
      });
    });

    $('btnPinCambiarHojas').addEventListener('click', function () {
      if (!confirm('¿Cambiar los enlaces de Google Sheets en este celular?')) return;
      mostrarOnboarding();
    });

    // Navegación inferior y cabecera
    Array.prototype.forEach.call(document.querySelectorAll('.nav-btn'), function (b) {
      b.addEventListener('click', function () { cambiarTab(b.getAttribute('data-tab')); });
    });

    $('btnRefrescarGlobal').addEventListener('click', function () { refrescarVistaActiva(false); });
    $('btnScannerCerrar').addEventListener('click', function () { global.MassScanner.cerrar(); });
    $('btnScannerLinterna').addEventListener('click', function () { global.MassScanner.alternarLinterna(); });
    $('modalScanner').addEventListener('click', function (ev) { if (ev.target === this) global.MassScanner.cerrar(); });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        global.MassScanner.cerrar();
        global.MassVenc.cerrarModal();
        $('modalElevar').classList.remove('ver');
      }
    });

    // Conectividad y visibilidad
    global.addEventListener('online', function () {
      toast('Conexión recuperada · Sincronizando…');
      refrescarVistaActiva(false);
    });
    global.addEventListener('offline', function () {
      marcarOffline(null);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refrescarVistaActiva(true);
    });
  }

  function arrancar() {
    global.MassKPIs.init();
    global.MassVenc.init();
    global.MassAjustes.init();
    initEventos();
    configurarInstalacionPwa();

    // 1. Verificar si abrieron un enlace mágico de invitación (#k=...&v=...)
    if (global.location.hash && global.location.hash.length > 2) {
      var hashActual = global.location.hash;
      try { global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) {}
      if (aplicarEnlaceInvitacion(hashActual, false)) return;
    }

    // 2. Si no hay hojas configuradas -> onboarding
    if (!global.MassAPI.tieneConfig()) {
      mostrarOnboarding();
      return;
    }

    // 3. Si hay sesión guardada (PIN recordado) -> abrir directo (soporta apertura offline!)
    var ses = global.MassAPI.cargarSesionGuardada();
    if (ses && ses.pin && ses.rol) {
      mostrarApp();
    } else {
      mostrarPantallaPin();
    }
  }

  global.MassApp = {
    toast: toast,
    estadoVivo: estadoVivo,
    estaOffline: estaOffline,
    marcarOnline: marcarOnline,
    marcarOffline: marcarOffline,
    manejarErrorAuth: manejarErrorAuth,
    actualizarCabecera: actualizarCabecera,
    mostrarOnboarding: mostrarOnboarding,
    mostrarPantallaPin: mostrarPantallaPin,
    aplicarEnlaceInvitacion: aplicarEnlaceInvitacion,
    cerrarSesion: cerrarSesion
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', arrancar);
  } else {
    arrancar();
  }
})(window);
