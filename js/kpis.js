/**
 * Módulo KPIs – Tablero mensual, selector de meses históricos, registro/corrección (solo coordinador)
 * y soporte de consulta sin conexión.
 */
(function (global) {
  'use strict';

  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var DIAS_SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', minimumFractionDigits: 2 });
  var pct = new Intl.NumberFormat('es-PE', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

  var datos = null;
  var mesSeleccionado = mesActualLocal();
  var mesesConocidos = [mesSeleccionado];
  var cargando = false;
  var iniciado = false;

  function $(id) { return document.getElementById(id); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function hoyLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
  }
  function mesActualLocal() { return hoyLocal().slice(0, 7); }
  function S(v) { return v == null ? '—' : soles.format(v); }
  function P(v) { return v == null || !isFinite(v) ? '—' : pct.format(v); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function aTexto(v) { return v == null ? '' : String(v); }

  function nombreMes(ym) {
    var p = ym.split('-').map(Number);
    return (MESES[p[1] - 1] || ym) + ' ' + p[0];
  }

  function desplazarMes(ym, delta) {
    var p = ym.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1 + delta, 1);
    return d.getFullYear() + '-' + dos(d.getMonth() + 1);
  }

  function leerMonto(txt) {
    var t = String(txt || '').replace(/S\/|\s/gi, '');
    if (t === '') return '';
    if (t.indexOf(',') >= 0 && t.indexOf('.') < 0 && /,\d{1,2}$/.test(t)) t = t.replace(',', '.');
    else t = t.replace(/,/g, '');
    var n = Number(t);
    return isFinite(n) ? n : NaN;
  }

  function calcular(r) {
    var p = r.mes.split('-').map(Number);
    var diasMes = new Date(p[0], p[1], 0).getDate();
    var venta = 0, conVenta = 0, mc = 0, md = 0;
    (r.dias || []).forEach(function (d) {
      if (d.venta != null) { venta += d.venta; conVenta++; }
      if (d.mc != null) mc += d.mc;
      if (d.md != null) md += d.md;
    });
    var meta = r.meta;
    var prom = conVenta ? venta / conVenta : null;
    var proy = prom != null ? prom * diasMes : null;
    var falta = meta ? Math.max(0, meta - venta) : null;
    var quedan = diasMes - conVenta;
    var hoyIso = r.hoy || hoyLocal();
    var mesHoy = hoyIso.slice(0, 7);
    var transcurrido = r.mes === mesHoy ? Number(hoyIso.slice(8, 10)) / diasMes : (r.mes < mesHoy ? 1 : 0);

    return {
      diasMes: diasMes, venta: venta, conVenta: conVenta, mc: mc, md: md, merma: mc + md,
      pctMerma: venta ? (mc + md) / venta : null,
      meta: meta, cumpl: meta ? venta / meta : null, prom: prom, proy: proy,
      pctProy: meta && proy != null ? proy / meta : null,
      falta: falta, necesaria: meta && quedan > 0 ? falta / quedan : null,
      transcurrido: transcurrido,
      esMesActual: r.mes === mesHoy
    };
  }

  function clase(v) { return v == null ? '' : v >= 1 ? 'ok' : v >= 0.9 ? 'med' : 'mal'; }

  function kpiHtml(et, val, nota, acc) {
    return '<div class="kpi' + (acc ? ' click' : '') + '"' + (acc ? ' data-acc="' + acc + '"' : '') + '>' +
      '<div class="et">' + esc(et) + '</div><div class="val">' + esc(val) + '</div>' +
      (nota ? '<div class="nota">' + esc(nota) + '</div>' : '') + '</div>';
  }

  function actualizarSelectorMeses() {
    var set = {};
    mesesConocidos.forEach(function (m) { set[m] = true; });
    set[mesSeleccionado] = true;
    set[mesActualLocal()] = true;
    var ordenados = Object.keys(set).sort().reverse();
    mesesConocidos = ordenados;

    var sel = $('kpiMesSelect');
    sel.innerHTML = ordenados.map(function (m) {
      var suf = m === mesActualLocal() ? ' (actual)' : '';
      return '<option value="' + esc(m) + '"' + (m === mesSeleccionado ? ' selected' : '') + '>' + esc(nombreMes(m) + suf) + '</option>';
    }).join('');
  }

  function aplicarPermisosRol() {
    var coord = global.MassAPI.esCoordinador();
    var offline = global.MassApp.estaOffline();
    $('tarjetaFormKpi').classList.toggle('oculto', !coord);
    $('avisoSoloLecturaKpi').classList.toggle('oculto', coord);
    if (coord) {
      $('btnGuardarKpi').disabled = offline;
      $('btnGuardarKpi').textContent = offline ? 'Sin conexión (solo consulta)' : 'Guardar día';
    }
  }

  function pintar(r) {
    datos = r;
    mesSeleccionado = r.mes;
    if (Array.isArray(r.meses) && r.meses.length) {
      mesesConocidos = r.meses.slice();
    }
    actualizarSelectorMeses();
    aplicarPermisosRol();

    var k = calcular(r);
    var coord = global.MassAPI.esCoordinador();
    var offline = global.MassApp.estaOffline();
    var avance = k.cumpl != null ? Math.min(k.cumpl, 1) * 100 : 0;

    var html = '<div class="tarjeta-head"><h2>Avance · ' + esc(nombreMes(r.mes)) + '</h2></div>' +
      '<div class="grande"><div class="pct ' + clase(k.pctProy) + '">' + P(k.cumpl) + '</div>' +
      '<div class="sub">' + S(k.venta) + ' de ' + (k.meta ? S(k.meta) : 'meta sin definir') + '</div></div>' +
      '<div class="barra-kpi"><div class="lleno" style="width:' + avance.toFixed(1) + '%"></div>' +
      '<div class="ritmo" style="left:calc(' + (k.transcurrido * 100).toFixed(1) + '% - 1px)"></div></div>' +
      '<div class="leyenda"><span>Venta acumulada</span><span>│ = días transcurridos</span></div>' +
      (k.pctProy != null ? '<div style="margin-top:10px"><span class="chip-estado ' + clase(k.pctProy) + '">Al ritmo actual cierra en ' + P(k.pctProy) + ' de la meta</span></div>' : '') +
      '<div class="grid-kpis">' +
        kpiHtml('Meta del mes', k.meta ? S(k.meta) : (coord ? 'Ingresar meta' : 'Sin definir'), '', coord ? 'meta' : '') +
        kpiHtml('Falta vender', S(k.falta), '') +
        kpiHtml('Venta diaria necesaria', S(k.necesaria), (k.diasMes - k.conVenta) + ' días por registrar') +
        kpiHtml('Promedio diario', S(k.prom), k.conVenta + ' de ' + k.diasMes + ' días con venta') +
        kpiHtml('Proyección de cierre', S(k.proy), k.pctProy != null ? P(k.pctProy) + ' de la meta' : '') +
        kpiHtml('Merma total', S(k.merma), P(k.pctMerma) + ' de la venta') +
        kpiHtml('Merma conocida', S(k.mc), '') +
        kpiHtml('Merma desconocida', S(k.md), '') +
      '</div>';

    if (coord) {
      html += '<div id="panelMeta"><label class="campo-label" for="fMeta">Meta / Proyectado de ' + esc(nombreMes(r.mes)) + ' (S/)</label>' +
        '<input class="campo-input" id="fMeta" inputmode="decimal" value="' + esc(aTexto(k.meta)) + '">' +
        '<div class="btn-fila">' +
          '<button class="btn sec" type="button" id="btnMetaCancelar">Cancelar</button>' +
          '<button class="btn" type="button" id="btnMeta"' + (offline ? ' disabled' : '') + '>Guardar meta</button>' +
        '</div></div>';
    }

    $('tarjetaAvance').innerHTML = html;

    if (coord) {
      var tMeta = document.querySelector('[data-acc="meta"]');
      if (tMeta) {
        tMeta.addEventListener('click', function () {
          if (global.MassApp.estaOffline()) {
            global.MassApp.toast('Conéctate a internet para cambiar la meta', true);
            return;
          }
          $('panelMeta').style.display = 'block';
          $('fMeta').focus();
        });
      }
      var btnCancel = $('btnMetaCancelar');
      if (btnCancel) btnCancel.addEventListener('click', function () { $('panelMeta').style.display = 'none'; });
      var btnMeta = $('btnMeta');
      if (btnMeta) btnMeta.addEventListener('click', guardarMeta);
      if (!k.meta && k.esMesActual && !offline) $('panelMeta').style.display = 'block';
    }

    pintarDias(r, k);

    // Ajustar la fecha por defecto del formulario al mes elegido si cambió
    var fActual = $('fFecha').value;
    if (!fActual || fActual.slice(0, 7) !== r.mes) {
      $('fFecha').value = k.esMesActual ? (r.hoy || hoyLocal()) : (r.mes + '-01');
      revisarFecha.ultima = null;
    }
    revisarFecha();
  }

  function pintarDias(r, k) {
    var coord = global.MassAPI.esCoordinador();
    var porFecha = {};
    (r.dias || []).forEach(function (d) { porFecha[d.fecha] = d; });
    var p = r.mes.split('-').map(Number);
    var hoyIso = r.hoy || hoyLocal();
    var limite = k.esMesActual ? Number(hoyIso.slice(8, 10)) : k.diasMes;
    (r.dias || []).forEach(function (d) {
      if (d.venta != null || d.mc != null || d.md != null) limite = Math.max(limite, Number(d.fecha.slice(8)));
    });

    var items = [];
    for (var dia = limite; dia >= 1; dia--) {
      var iso = r.mes + '-' + dos(dia);
      var d = porFecha[iso];
      var sem = DIAS_SEM[new Date(p[0], p[1] - 1, dia).getDay()];
      var tiene = d && (d.venta != null || d.mc != null || d.md != null);
      var merma = tiene ? (d.mc || 0) + (d.md || 0) : null;
      var obsHtml = d && d.obs ? '<div class="obs-mini">' + esc(d.obs) + '</div>' : '';
      items.push('<li class="' + (coord ? 'editable' : '') + '" data-fecha="' + iso + '">' +
        '<div class="d">' + dos(dia) + '/' + dos(p[1]) + '<small>' + sem + '</small></div>' +
        '<div>' +
          (d && d.venta != null ? '<div class="v">' + S(d.venta) + '</div>' : '<div class="vacio">Sin venta registrada</div>') +
          obsHtml +
        '</div>' +
        '<div class="m">' + (tiene ? 'Merma<br>' + S(merma) : '') + '</div></li>');
    }
    $('listaDias').innerHTML = items.join('') || '<li class="cargando">Sin días registrados en este mes</li>';

    if (coord) {
      Array.prototype.forEach.call(document.querySelectorAll('#listaDias li[data-fecha]'), function (li) {
        li.addEventListener('click', function () {
          $('fFecha').value = li.getAttribute('data-fecha');
          revisarFecha(true);
          $('tarjetaFormKpi').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    }
  }

  function revisarFecha(forzar) {
    if (!datos || !global.MassAPI.esCoordinador()) return;
    var f = $('fFecha').value;
    var d = null;
    (datos.dias || []).forEach(function (x) { if (x.fecha === f) d = x; });
    var tiene = d && (d.venta != null || d.mc != null || d.md != null || d.obs);
    $('avisoEditarKpi').classList.toggle('oculto', !tiene);
    if (forzar || revisarFecha.ultima !== f) {
      $('fVenta').value = d ? aTexto(d.venta) : '';
      $('fMc').value = d ? aTexto(d.mc) : '';
      $('fMd').value = d ? aTexto(d.md) : '';
      $('fObs').value = d ? d.obs : '';
      revisarFecha.ultima = f;
    }
  }

  function cargar(silencioso) {
    var cfg = global.MassAPI.leerConfig();
    if (!cfg.kpisUrl) {
      $('kpisSinUrl').classList.remove('oculto');
      $('kpisContenido').classList.add('oculto');
      return Promise.resolve();
    }
    $('kpisSinUrl').classList.add('oculto');
    $('kpisContenido').classList.remove('oculto');
    actualizarSelectorMeses();

    // Mostrar caché inmediata para apertura veloz y consulta offline
    var cacheKey = 'kpis_' + mesSeleccionado;
    var cacheado = global.MassAPI.leerCache(cacheKey);
    if (cacheado && cacheado.datos && !datos) {
      pintar(cacheado.datos);
    }

    if (cargando) return Promise.resolve();
    cargando = true;
    if (!silencioso) global.MassApp.estadoVivo('carga', 'Actualizando KPIs…');

    return global.MassAPI.llamarModulo('kpis', 'obtenerMes', { mes: mesSeleccionado })
      .then(function (r) {
        cargando = false;
        global.MassAPI.guardarCache('kpis_' + r.mes, r);
        global.MassApp.marcarOnline();
        pintar(r);
      })
      .catch(function (err) {
        cargando = false;
        if (global.MassApp.manejarErrorAuth(err)) return;
        if (err && err.esRed) {
          var c = global.MassAPI.leerCache(cacheKey);
          global.MassApp.marcarOffline(c ? c.guardado : null);
          if (c && c.datos) {
            pintar(c.datos);
          } else {
            $('tarjetaAvance').innerHTML = '<div class="cargando">Sin conexión y sin datos guardados para ' + esc(nombreMes(mesSeleccionado)) + '.</div>';
            $('listaDias').innerHTML = '';
          }
          return;
        }
        global.MassApp.estadoVivo('error', 'Error al leer KPIs');
        global.MassApp.toast(err.message || 'No se pudo leer KPIs', true);
      });
  }

  function guardarDia(ev) {
    ev.preventDefault();
    if (!global.MassAPI.esCoordinador()) {
      global.MassApp.toast('Solo el coordinador puede registrar KPIs', true);
      return;
    }
    if (global.MassApp.estaOffline()) {
      global.MassApp.toast('Conéctate a internet para guardar cambios', true);
      return;
    }
    var f = $('fFecha').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return global.MassApp.toast('Elige una fecha válida', true);
    var v = leerMonto($('fVenta').value);
    var mc = leerMonto($('fMc').value);
    var md = leerMonto($('fMd').value);
    if ([v, mc, md].some(function (x) { return x !== '' && isNaN(x); })) {
      return global.MassApp.toast('Revisa los montos: ingresa solo números', true);
    }
    if (v === '' && mc === '' && md === '' && !$('fObs').value.trim()) {
      return global.MassApp.toast('No hay nada que guardar', true);
    }

    var btn = $('btnGuardarKpi');
    btn.disabled = true;
    btn.textContent = 'Guardando…';

    global.MassAPI.llamarModulo('kpis', 'guardarDia', {
      datos: { fecha: f, venta: v, mc: mc, md: md, obs: $('fObs').value.trim() }
    }).then(function (r) {
      btn.disabled = false;
      btn.textContent = 'Guardar día';
      revisarFecha.ultima = null;
      global.MassAPI.guardarCache('kpis_' + r.mes, r);
      global.MassApp.marcarOnline();
      pintar(r);
      global.MassApp.toast('Guardado ✓ ' + f.slice(8) + '/' + f.slice(5, 7));
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = 'Guardar día';
      if (global.MassApp.manejarErrorAuth(err)) return;
      global.MassApp.toast(err.message || 'No se pudo guardar', true);
    });
  }

  function guardarMeta() {
    if (!global.MassAPI.esCoordinador()) return;
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para guardar la meta', true);
    }
    var m = leerMonto($('fMeta').value);
    if (m === '' || isNaN(m) || m <= 0) {
      return global.MassApp.toast('Escribe la meta como número positivo (ej. 303529)', true);
    }
    var btn = $('btnMeta');
    btn.disabled = true;
    btn.textContent = 'Guardando…';

    global.MassAPI.llamarModulo('kpis', 'guardarMeta', { mes: mesSeleccionado, monto: m })
      .then(function (r) {
        global.MassAPI.guardarCache('kpis_' + r.mes, r);
        global.MassApp.marcarOnline();
        pintar(r);
        global.MassApp.toast('Meta guardada ✓');
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Guardar meta';
        if (global.MassApp.manejarErrorAuth(err)) return;
        global.MassApp.toast(err.message || 'No se pudo guardar la meta', true);
      });
  }

  function cambiarMes(nuevoMes) {
    mesSeleccionado = nuevoMes;
    datos = null;
    revisarFecha.ultima = null;
    cargar(false);
  }

  function init() {
    if (iniciado) return;
    iniciado = true;
    $('fFecha').value = hoyLocal();
    $('fFecha').addEventListener('change', function () { revisarFecha(); });
    $('formKpi').addEventListener('submit', guardarDia);
    $('kpiMesSelect').addEventListener('change', function () { cambiarMes(this.value); });
    $('btnMesAnterior').addEventListener('click', function () { cambiarMes(desplazarMes(mesSeleccionado, -1)); });
    $('btnMesSiguiente').addEventListener('click', function () { cambiarMes(desplazarMes(mesSeleccionado, 1)); });
  }

  function reset() {
    datos = null;
    mesSeleccionado = mesActualLocal();
    mesesConocidos = [mesSeleccionado];
    revisarFecha.ultima = null;
  }

  global.MassKPIs = {
    init: init,
    cargar: cargar,
    repintarEstado: function () { if (datos) pintar(datos); else aplicarPermisosRol(); },
    reset: reset
  };
})(window);
