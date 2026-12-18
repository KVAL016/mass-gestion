/**
 * Escáner de cámara para Códigos de Barras (SKU) y Códigos QR (configuración de tienda).
 * Usa la API nativa BarcodeDetector de Chrome en Android 16 (0 KB externos).
 */
(function (global) {
  'use strict';

  var stream = null;
  var activo = false;
  var rafId = null;
  var onDetectCb = null;
  var torchOn = false;

  function soportado() {
    return typeof global.BarcodeDetector !== 'undefined' &&
      navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
  }

  function abrir(opciones) {
    var modo = (opciones && opciones.modo) || 'barcode'; // 'barcode' | 'qr'
    onDetectCb = opciones && opciones.onDetect;

    var modal = document.getElementById('modalScanner');
    var titulo = document.getElementById('scannerTitulo');
    var msg = document.getElementById('scannerEstado');
    var btnLinterna = document.getElementById('btnScannerLinterna');
    var video = document.getElementById('scannerVideo');

    titulo.textContent = modo === 'qr' ? 'Escanear QR de la tienda' : 'Escanear código de barras (SKU)';
    btnLinterna.classList.add('oculto');
    torchOn = false;

    if (!soportado()) {
      msg.textContent = 'Tu navegador no tiene escáner integrado. Ábrela desde Chrome en Android o ingresa el código manualmente.';
      modal.classList.add('ver');
      return;
    }

    msg.textContent = 'Iniciando cámara trasera…';
    modal.classList.add('ver');

    var formatos = modo === 'qr'
      ? ['qr_code']
      : ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

    var detector;
    try {
      detector = new global.BarcodeDetector({ formats: formatos });
    } catch (e) {
      detector = new global.BarcodeDetector();
    }

    navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    }).then(function (s) {
      stream = s;
      video.srcObject = s;
      return video.play();
    }).then(function () {
      activo = true;
      msg.textContent = modo === 'qr'
        ? 'Apunta al código QR que muestra el coordinador.'
        : 'Enfoca el código de barras dentro del recuadro amarillo.';

      // Verificar si la cámara soporta linterna
      try {
        var track = stream.getVideoTracks()[0];
        var caps = track && track.getCapabilities ? track.getCapabilities() : null;
        if (caps && caps.torch) btnLinterna.classList.remove('oculto');
      } catch (e) {}

      var ultimo = 0;
      function bucle(ts) {
        if (!activo) return;
        if (ts - ultimo >= 160 && video.readyState >= 2) {
          ultimo = ts;
          detector.detect(video).then(function (codigos) {
            if (!activo) return;
            if (codigos && codigos.length && codigos[0].rawValue) {
              var valor = String(codigos[0].rawValue).trim();
              if (navigator.vibrate) navigator.vibrate(70);
              var cb = onDetectCb;
              cerrar();
              if (cb) cb(valor);
            }
          }).catch(function () {});
        }
        rafId = requestAnimationFrame(bucle);
      }
      rafId = requestAnimationFrame(bucle);
    }).catch(function (err) {
      var detalle = err && err.name === 'NotAllowedError'
        ? 'Permiso de cámara denegado. Habilita la cámara para esta app en Chrome.'
        : 'No se pudo abrir la cámara (' + (err && err.message ? err.message : 'sin cámara') + ').';
      msg.textContent = detalle;
    });
  }

  function alternarLinterna() {
    if (!stream) return;
    try {
      var track = stream.getVideoTracks()[0];
      torchOn = !torchOn;
      track.applyConstraints({ advanced: [{ torch: torchOn }] });
      var btn = document.getElementById('btnScannerLinterna');
      btn.textContent = torchOn ? '🔦 Apagar luz' : '🔦 Linterna';
    } catch (e) {}
  }

  function cerrar() {
    activo = false;
    onDetectCb = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
      stream = null;
    }
    var video = document.getElementById('scannerVideo');
    if (video) video.srcObject = null;
    var modal = document.getElementById('modalScanner');
    if (modal) modal.classList.remove('ver');
  }

  global.MassScanner = {
    soportado: soportado,
    abrir: abrir,
    cerrar: cerrar,
    alternarLinterna: alternarLinterna
  };
})(window);
