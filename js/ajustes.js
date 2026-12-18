/**
 * Módulo Ajustes – Estado de tienda, cambio de Google Sheets (traspaso de cuenta),
 * cambio sincronizado de PINs, generación de enlace + Código QR para el personal.
 */
(function (global) {
  'use strict';

  var iniciado = false;
  function $(id) { return document.getElementById(id); }

  function render() {
    var cfg = global.MassAPI.leerConfig();
    var ses = global.MassAPI.obtenerSesion();
    var coord = global.MassAPI.esCoordinador();

    $('ajLocal').textContent = cfg.local || 'Tienda MASS';
    $('ajRol').textContent = coord ? 'Coordinador (acceso total)' : 'Equipo (consulta KPIs + gestión vencimientos)';
    $('ajEstadoKpis').textContent = cfg.kpisUrl ? 'Conectada' : 'No configurada';
    $('ajEstadoKpis').className = cfg.kpisUrl ? 'ok' : 'med';
    $('ajEstadoVenc').textContent = cfg.vencUrl ? 'Conectada' : 'No configurada';
    $('ajEstadoVenc').className = cfg.vencUrl ? 'ok' : 'med';

    $('btnAjElevarCoord').classList.toggle('oculto', coord);
    $('ajSoloCoord').classList.toggle('oculto', !coord);

    if (coord) {
      $('ajKpisUrl').value = cfg.kpisUrl || '';
      $('ajVencUrl').value = cfg.vencUrl || '';
      $('ajNombreLocal').value = cfg.local || '';
      actualizarQrYEnlace(cfg);
    }
  }

  function actualizarQrYEnlace(cfg) {
    var enlace = global.MassAPI.construirEnlaceCompartir(cfg);
    $('ajEnlaceTexto').textContent = enlace;
    var canvas = $('ajQrCanvas');
    try {
      global.MassQR.drawToCanvas(canvas, enlace, 240);
      canvas.classList.remove('oculto');
    } catch (e) {
      canvas.classList.add('oculto');
    }
  }

  function probarUrls(kpisUrl, vencUrl, cajaEstado) {
    kpisUrl = global.MassAPI.limpiarUrl(kpisUrl);
    vencUrl = global.MassAPI.limpiarUrl(vencUrl);
    if (!kpisUrl && !vencUrl) {
      cajaEstado.className = 'aviso err-box';
      cajaEstado.textContent = 'Ingresa al menos un enlace /exec de Google Apps Script.';
      cajaEstado.classList.remove('oculto');
      return Promise.resolve({ ok: false });
    }
    if ((kpisUrl && !global.MassAPI.esUrlValida(kpisUrl)) || (vencUrl && !global.MassAPI.esUrlValida(vencUrl))) {
      cajaEstado.className = 'aviso err-box';
      cajaEstado.textContent = 'Los enlaces deben empezar con https:// y terminar en /exec.';
      cajaEstado.classList.remove('oculto');
      return Promise.resolve({ ok: false });
    }

    cajaEstado.className = 'aviso info';
    cajaEstado.textContent = 'Probando conexión con Google Sheets…';
    cajaEstado.classList.remove('oculto');

    var pruebas = [];
    if (kpisUrl) pruebas.push({ esperado: 'kpis', nombre: 'KPIs', p: global.MassAPI.ping(kpisUrl) });
    if (vencUrl) pruebas.push({ esperado: 'vencimientos', nombre: 'Vencimientos', p: global.MassAPI.ping(vencUrl) });

    return Promise.all(pruebas.map(function (t) {
      return t.p.then(
        function (res) {
          if (res.modulo && res.modulo !== t.esperado) {
            return { ok: false, msg: t.nombre + ': pegaste el enlace del otro módulo (' + res.modulo + ').' };
          }
          return { ok: true, local: res.local || '', msg: t.nombre + ' ✓ (' + (res.local || 'OK') + ')' };
        },
        function (err) {
          return { ok: false, msg: t.nombre + ' ✗ ' + err.message };
        }
      );
    })).then(function (resultados) {
      var todoOk = resultados.every(function (r) { return r.ok; });
      var local = (resultados.find(function (r) { return r.local; }) || {}).local || '';
      cajaEstado.className = 'aviso ' + (todoOk ? 'ok-box' : 'err-box');
      cajaEstado.textContent = resultados.map(function (r) { return r.msg; }).join(' · ');
      return { ok: todoOk, kpisUrl: kpisUrl, vencUrl: vencUrl, local: local };
    });
  }

  function guardarUrls(ev) {
    ev.preventDefault();
    if (!global.MassAPI.esCoordinador()) return;
    var btn = $('btnAjGuardarUrls');
    var caja = $('ajUrlsEstado');
    btn.disabled = true;
    probarUrls($('ajKpisUrl').value, $('ajVencUrl').value, caja).then(function (res) {
      btn.disabled = false;
      if (!res.ok) return;
      var cfgAnt = global.MassAPI.leerConfig();
      var cambio = cfgAnt.kpisUrl !== res.kpisUrl || cfgAnt.vencUrl !== res.vencUrl;
      var nueva = global.MassAPI.guardarConfig({
        kpisUrl: res.kpisUrl,
        vencUrl: res.vencUrl,
        local: res.local || cfgAnt.local
      });
      actualizarQrYEnlace(nueva);
      render();
      if (cambio) {
        global.MassAPI.limpiarCacheDatos();
        global.MassKPIs.reset();
        global.MassVenc.reset();
        global.MassApp.toast('Hojas actualizadas ✓. Vuelve a ingresar tu PIN para validar la nueva cuenta.');
        global.MassAPI.limpiarDatosSensibles();
        global.MassApp.mostrarPantallaPin();
      } else {
        global.MassApp.toast('Enlaces verificados ✓');
      }
    });
  }

  function guardarPines(ev) {
    ev.preventDefault();
    if (!global.MassAPI.esCoordinador()) return;
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para cambiar los PINs', true);
    }

    var pe = $('ajPinEquipo').value.trim();
    var pc = $('ajPinCoord').value.trim();
    var local = $('ajNombreLocal').value.trim();
    var caja = $('ajPinesEstado');

    if (pe || pc) {
      if (!pe || !pc) {
        caja.className = 'aviso err-box';
        caja.textContent = 'Para cambiar PINs debes escribir tanto el PIN de equipo como el PIN de coordinador.';
        caja.classList.remove('oculto');
        return;
      }
      if (pe.length < 4 || pc.length < 4 || pe.length > 12 || pc.length > 12 || !/^[0-9A-Za-z]+$/.test(pe) || !/^[0-9A-Za-z]+$/.test(pc)) {
        caja.className = 'aviso err-box';
        caja.textContent = 'Cada PIN debe tener entre 4 y 12 números o letras.';
        caja.classList.remove('oculto');
        return;
      }
      if (pe === pc) {
        caja.className = 'aviso err-box';
        caja.textContent = 'El PIN de equipo y el PIN de coordinador deben ser diferentes.';
        caja.classList.remove('oculto');
        return;
      }
    } else if (!local) {
      return global.MassApp.toast('No hay cambios por guardar', true);
    }

    var btn = $('btnAjGuardarPines');
    btn.disabled = true;
    btn.textContent = 'Actualizando ambas hojas…';
    caja.classList.add('oculto');

    var ses = global.MassAPI.obtenerSesion();
    global.MassAPI.cambiarPinesEnHojas(ses.pin, pe, pc, local).then(function (resultados) {
      btn.disabled = false;
      btn.textContent = 'Guardar nuevos PINs';
      var todosOk = resultados.every(function (r) { return r.ok; });
      var detalles = resultados.map(function (r) {
        return r.ok ? (r.mod + ' ✓') : (r.mod + ' ✗ ' + r.err.message);
      }).join(' · ');

      caja.className = 'aviso ' + (todosOk ? 'ok-box' : 'err-box');
      caja.textContent = detalles;
      caja.classList.remove('oculto');

      if (todosOk) {
        if (pc) {
          global.MassAPI.guardarSesion(pc, 'coordinador', ses.recordar);
          $('ajPinEquipo').value = '';
          $('ajPinCoord').value = '';
        }
        if (local) {
          var cfg = global.MassAPI.leerConfig();
          cfg.local = local;
          global.MassAPI.guardarConfig(cfg);
          global.MassApp.actualizarCabecera();
        }
        render();
        global.MassApp.toast('PINs actualizados en todas las hojas ✓');
      }
    });
  }

  function copiarEnlace() {
    var txt = $('ajEnlaceTexto').textContent;
    if (!txt) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        global.MassApp.toast('Enlace copiado ✓ Pégalo en WhatsApp (sin incluir el PIN)');
      }).catch(function () {
        fallbackCopiar(txt);
      });
    } else {
      fallbackCopiar(txt);
    }
  }

  function fallbackCopiar(txt) {
    var ta = document.createElement('textarea');
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); global.MassApp.toast('Enlace copiado ✓'); }
    catch (e) { global.MassApp.toast('Copia el enlace manualmente', true); }
    document.body.removeChild(ta);
  }

  function compartirEnlace() {
    var txt = $('ajEnlaceTexto').textContent;
    var cfg = global.MassAPI.leerConfig();
    if (navigator.share) {
      navigator.share({
        title: 'App Tienda MASS · ' + (cfg.local || ''),
        text: 'Abre este enlace en Chrome para conectar la app de la tienda ' + (cfg.local || '') + ' (luego pide el PIN de equipo):',
        url: txt
      }).catch(function () {});
    } else {
      copiarEnlace();
    }
  }

  function init() {
    if (iniciado) return;
    iniciado = true;

    $('btnAjProbarUrls').addEventListener('click', function () {
      probarUrls($('ajKpisUrl').value, $('ajVencUrl').value, $('ajUrlsEstado'));
    });
    $('formAjUrls').addEventListener('submit', guardarUrls);
    $('formAjPines').addEventListener('submit', guardarPines);
    $('btnAjCopiarEnlace').addEventListener('click', copiarEnlace);
    $('btnAjCompartirEnlace').addEventListener('click', compartirEnlace);

    $('btnAjElevarCoord').addEventListener('click', function () {
      $('fPinElevar').value = '';
      $('modalElevar').classList.add('ver');
      setTimeout(function () { $('fPinElevar').focus(); }, 60);
    });
    $('btnElevarCancelar').addEventListener('click', function () { $('modalElevar').classList.remove('ver'); });
    $('formElevar').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var pin = $('fPinElevar').value.trim();
      if (!pin) return;
      var b = $('btnElevarOk');
      b.disabled = true;
      b.textContent = 'Verificando…';
      global.MassAPI.verificarPinEnHojas(pin).then(function (res) {
        b.disabled = false;
        b.textContent = 'Activar';
        if (res.rol !== 'coordinador') {
          global.MassApp.toast('Ese PIN corresponde al nivel Equipo, no Coordinador', true);
          return;
        }
        var ses = global.MassAPI.obtenerSesion();
        global.MassAPI.guardarSesion(pin, 'coordinador', ses.recordar);
        $('modalElevar').classList.remove('ver');
        global.MassApp.actualizarCabecera();
        render();
        global.MassKPIs.repintarEstado();
        global.MassApp.toast('Modo Coordinador activado ✓');
      }).catch(function (err) {
        b.disabled = false;
        b.textContent = 'Activar';
        global.MassApp.toast(err.message || 'PIN incorrecto', true);
      });
    });

    $('btnAjCerrarSesion').addEventListener('click', function () {
      if (!confirm('¿Cerrar sesión? Se borrará el PIN y los datos guardados en este celular.')) return;
      global.MassApp.cerrarSesion();
    });

    $('btnAjEscanearQr').addEventListener('click', function () {
      global.MassScanner.abrir({
        modo: 'qr',
        onDetect: function (valor) { global.MassApp.aplicarEnlaceInvitacion(valor, true); }
      });
    });

    $('btnAjLimpiarCache').addEventListener('click', function () {
      global.MassAPI.limpiarCacheDatos();
      global.MassApp.toast('Caché sin conexión borrada ✓');
    });

    $('btnAjDesconectar').addEventListener('click', function () {
      if (!confirm('¿Desconectar las hojas de Google Sheets de este celular? Luego podrás enlazar otra tienda o cuenta.')) return;
      global.MassAPI.desconectarTienda();
      global.MassKPIs.reset();
      global.MassVenc.reset();
      global.MassApp.mostrarOnboarding();
      global.MassApp.toast('Tienda desconectada');
    });
  }

  global.MassAjustes = {
    init: init,
    render: render,
    probarUrls: probarUrls
  };
})(window);
