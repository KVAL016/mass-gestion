/**
 * Módulo Vencimientos + Catálogo (Código de barras EAN ↔ SKU Mass).
 * Semáforo A/B/C/D, política de retiro, escáner con autorrelleno desde Catálogo
 * (+ sugerencia opcional de Open Food Facts), editor de Catálogo y consulta sin conexión.
 */
(function (global) {
  'use strict';

  var GRUPOS = {
    V: { t: 'Vencidos', rango: 'Ya vencieron' },
    R: { t: 'Retirar sala', rango: 'Según política de retiro' },
    A: { t: 'A · Rojo', rango: 'Menor a 15 días' },
    B: { t: 'B · Verde', rango: 'De 15 a 29 días' },
    C: { t: 'C · Azul', rango: 'De 30 a 59 días' },
    D: { t: 'D · Negro', rango: '60 días o más' }
  };

  var SUGERENCIAS = [
    { clave: 'pollo importado', palabras: ['pollo importado', 'pollo para el dia', 'pollo para el día'] },
    { clave: 'pollo termoformado', palabras: ['milanesa', 'pollo termoformado'] },
    { clave: 'vacuno', palabras: ['vacuno', 'carne molida', 'bisteck', 'bistec'] },
    { clave: 'pizzas', palabras: ['pizza'] },
    { clave: 'lunchs', palabras: ['lunch', 'tamal', 'humita', 'piñon', 'pionono', 'torta'] },
    { clave: 'panes centro', palabras: ['petipan', 'chancay', 'keke', 'suli', 'pan de molde', 'pan frances', 'pan francés'] },
    { clave: 'snacks', palabras: ['frito lay', 'chipy', 'lays', 'cheetos', 'cheese tris', 'cheesetris', 'piqueo', 'papas fritas', 'chifle', 'snack'] },
    { clave: 'pilas', palabras: [' pila', 'pilas ', 'bateria', 'batería', 'duracell', 'energizer'] },
    { clave: 'fiambres', palabras: ['fiambre', 'embutido', 'jamon', 'jamón', 'jamonada', 'queso', 'leche', 'yogur', 'huevo', 'mantequilla',
      'salchicha', 'hot dog', 'hotdog', 'chorizo', 'cabanossi', 'chicharrón prensa', 'chicharron prensa', 'laive', 'gloria'] }
  ];

  var D = null;
  var filtro = 'todos';
  var editandoId = null;
  var editandoCatFila = null;
  var cargando = false;
  var iniciado = false;

  var soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

  function $(id) { return document.getElementById(id); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function S(n) { return n == null || n === '' || isNaN(n) ? '—' : soles.format(n); }
  function num(v) {
    var t = String(v == null ? '' : v).trim();
    if (t === '') return null;
    var n = Number(t.replace(/^S\/\s*/i, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function diasEntre(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  function fechaCorta(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  function sumarDias(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function plural(n, a, b) { return n + ' ' + (Math.abs(n) === 1 ? a : b); }

  function catalogoLista() {
    return (D && Array.isArray(D.catalogo)) ? D.catalogo : [];
  }

  function buscarEnCatalogoPorBarra(codigo) {
    var c = String(codigo || '').trim();
    if (!c) return null;
    var cat = catalogoLista();
    for (var i = 0; i < cat.length; i++) {
      if (cat[i].barcode && cat[i].barcode === c) return cat[i];
    }
    // Respaldo: si escanearon una etiqueta interna que contiene el SKU Mass
    for (var j = 0; j < cat.length; j++) {
      if (cat[j].sku && cat[j].sku === c) return cat[j];
    }
    return null;
  }

  function buscarEnCatalogoPorSku(sku) {
    var s = String(sku || '').trim();
    if (!s) return null;
    var cat = catalogoLista();
    for (var i = 0; i < cat.length; i++) {
      if (cat[i].sku && cat[i].sku === s) return cat[i];
    }
    return null;
  }

  function categoria(nombre) {
    if (!D || !D.listas) return null;
    for (var i = 0; i < D.listas.categorias.length; i++) {
      if (D.listas.categorias[i].nombre === nombre) return D.listas.categorias[i];
    }
    return null;
  }

  function estado(it) {
    if (!it.fechaISO) return { g: 'X', etiqueta: 'Sin fecha', dias: null };
    var dias = diasEntre(D.hoy, it.fechaISO);
    var g = dias < 0 ? 'V' : dias < 15 ? 'A' : dias < 30 ? 'B' : dias < 60 ? 'C' : 'D';
    var cat = categoria(it.categoria);
    var retiro = null, retirar = false;
    if (cat && cat.dias != null) {
      retiro = sumarDias(it.fechaISO, -cat.dias);
      retirar = dias >= 0 && retiro <= D.hoy;
    }
    var etiquetas = { V: 'VENCIDO', A: 'A · MENOR A 15 DÍAS', B: 'B · 15 A 29 DÍAS', C: 'C · 30 A 59 DÍAS', D: 'D · 60 DÍAS O MÁS' };
    var cant = num(it.cant), costo = num(it.costo);
    return {
      g: g, etiqueta: etiquetas[g], dias: dias, cat: cat, retiro: retiro, retirar: retirar,
      cant: cant, valor: cant != null && costo != null ? cant * costo : null
    };
  }

  function pintar() {
    if (!D) return;
    var offline = global.MassApp.estaOffline();
    $('vencHoyTxt').textContent = 'Hoy ' + fechaCorta(D.hoy) + ' · ' + plural(catalogoLista().length, 'producto', 'productos') + ' en catálogo';
    $('btnNuevoProd').disabled = offline;

    function z() { return { n: 0, u: 0, s: 0 }; }
    var tot = { V: z(), R: z(), A: z(), B: z(), C: z(), D: z(), todos: z() };
    var lista = (D.items || []).map(function (it) { return { it: it, e: estado(it) }; });

    lista.forEach(function (x) {
      var claves = ['todos'];
      if (GRUPOS[x.e.g]) claves.push(x.e.g);
      if (x.e.retirar) claves.push('R');
      claves.forEach(function (k) { tot[k].n++; tot[k].u += x.e.cant || 0; tot[k].s += x.e.valor || 0; });
    });

    var chips = '<button class="chip' + (filtro === 'todos' ? ' activo' : '') + '" data-f="todos" type="button">' +
      '<div class="t">Todos</div><div class="n">' + tot.todos.n + '</div>' +
      '<div class="d">' + plural(Math.round(tot.todos.u), 'unidad', 'unidades') + (tot.todos.s ? ' · ' + S(tot.todos.s) : '') + '</div></button>';

    ['R', 'A', 'B', 'C', 'D'].forEach(function (k) {
      chips += '<button class="chip g-' + k + (filtro === k ? ' activo' : '') + '" data-f="' + k + '" type="button">' +
        '<div class="t">' + GRUPOS[k].t + '</div><div class="n">' + tot[k].n + '</div>' +
        '<div class="d">' + GRUPOS[k].rango + (tot[k].s ? ' · ' + S(tot[k].s) : '') + '</div></button>';
    });
    $('vencResumen').innerHTML = chips;

    var q = $('vencBuscar').value.trim().toLowerCase();
    var vis = lista.filter(function (x) {
      if (filtro === 'R' && !x.e.retirar) return false;
      if (filtro !== 'todos' && filtro !== 'R' && x.e.g !== filtro) return false;
      if (!q) return true;
      var catMatch = x.it.sku ? buscarEnCatalogoPorSku(x.it.sku) : null;
      var barraTxt = catMatch ? catMatch.barcode : '';
      return [x.it.desc, x.it.sku, barraTxt, x.it.linea, x.it.comentario, x.it.accion, fechaCorta(x.it.fechaISO)].join(' ').toLowerCase().indexOf(q) >= 0;
    });

    var orden = $('vencOrden').value;
    vis.sort(function (a, b) {
      if (orden === 'nombre') return a.it.desc.localeCompare(b.it.desc, 'es');
      if (orden === 'valor') return (b.e.valor || 0) - (a.e.valor || 0);
      var da = a.e.dias == null ? 1e9 : a.e.dias;
      var db = b.e.dias == null ? 1e9 : b.e.dias;
      return orden === 'desc' ? db - da : da - db;
    });

    $('vencContador').textContent = vis.length === lista.length
      ? plural(vis.length, 'producto activo', 'productos activos')
      : 'Mostrando ' + vis.length + ' de ' + lista.length + ' productos';

    $('vencLista').innerHTML = vis.length
      ? vis.map(function (x) { return tarjetaHtml(x, offline); }).join('')
      : '<div class="vacio-box">No hay productos en esta vista.</div>';

    if ($('modalCatalogo').classList.contains('ver')) {
      pintarCatalogo();
    }
  }

  function tarjetaHtml(x, offline) {
    var it = x.it, e = x.e;
    var diasTxt = e.dias == null ? (it.fechaTexto || 'Sin fecha') : e.dias < 0 ? 'Venció hace ' + plural(-e.dias, 'día', 'días') : e.dias === 0 ? 'Vence HOY' : plural(e.dias, 'día', 'días');
    var retiroHtml = '';
    if (e.cat) {
      if (e.retiro) {
        var faltan = diasEntre(D.hoy, e.retiro);
        var cuando = e.g === 'V' ? 'Ya venció: retirar' : faltan < 0 ? 'Debió salir hace ' + plural(-faltan, 'día', 'días') : faltan === 0 ? 'Retirar HOY' : 'Retirar el ' + fechaCorta(e.retiro);
        retiroHtml = '<div class="retiro' + (e.retirar || e.g === 'V' ? ' ya' : '') + '"><div>' + esc(cuando) +
          '<small>' + esc(e.cat.dias === 0 ? 'Se retira el mismo día' : plural(e.cat.dias, 'día', 'días') + ' antes de la FV') + '</small></div></div>';
      } else {
        retiroHtml = '<div class="retiro"><div>Retiro según recepción<small>' + esc(e.cat.nota || '') + '</small></div></div>';
      }
    }
    var extra = '';
    if (it.accion) extra += '<div class="nota"><b>Acción:</b> ' + esc(it.accion) + '</div>';
    if (it.comentario) extra += '<div class="nota"><b>Comentario:</b> ' + esc(it.comentario) + '</div>';
    var meta = [it.sku ? 'SKU ' + it.sku : '', it.linea].filter(String).join(' · ');
    var dis = offline ? ' disabled' : '';

    return '<article class="card g-' + e.g + '">' +
      '<div class="fila1"><div><div class="desc">' + esc(it.desc || 'Sin descripción') + '</div>' + (meta ? '<div class="meta">' + esc(meta) + '</div>' : '') + '</div>' +
      '<span class="badge g-' + e.g + '">' + esc(e.etiqueta) + '</span></div>' +
      '<div class="datos">' +
        '<div class="dato"><div class="et">Vence</div><div class="v t-' + e.g + '">' + esc(fechaCorta(it.fechaISO) || it.fechaTexto || '—') + '</div></div>' +
        '<div class="dato"><div class="et">Días a vencer</div><div class="v t-' + e.g + '">' + esc(diasTxt) + '</div></div>' +
        '<div class="dato"><div class="et">Cantidad</div><div class="v">' + esc((it.cant === '' ? '—' : it.cant) + ' ' + (it.unidad || '')) + '</div></div>' +
      '</div>' +
      (e.valor != null ? '<div class="nota"><b>Posible merma:</b> ' + S(e.valor) + ' <span class="meta">(' + S(num(it.costo)) + ' c/u)</span></div>' : '') +
      retiroHtml + extra +
      '<div class="acc"><button type="button" class="b-edit" data-editar="' + esc(it.id) + '"' + dis + '>Editar</button>' +
      '<button type="button" class="b-del" data-eliminar="' + esc(it.id) + '"' + dis + '>Eliminar</button></div>' +
      '</article>';
  }

  function formAbierto() {
    return $('modalProd').classList.contains('ver') ||
      $('modalCatalogo').classList.contains('ver') ||
      $('modalCatItem').classList.contains('ver');
  }

  function cargar(silencioso) {
    var cfg = global.MassAPI.leerConfig();
    if (!cfg.vencUrl) {
      $('vencSinUrl').classList.remove('oculto');
      $('vencContenido').classList.add('oculto');
      return Promise.resolve();
    }
    $('vencSinUrl').classList.add('oculto');
    $('vencContenido').classList.remove('oculto');

    var cacheado = global.MassAPI.leerCache('vencimientos');
    if (cacheado && cacheado.datos && !D) {
      D = cacheado.datos;
      pintar();
    }

    if (cargando || (silencioso && formAbierto())) return Promise.resolve();
    cargando = true;
    if (!silencioso) global.MassApp.estadoVivo('carga', 'Actualizando vencimientos…');

    return global.MassAPI.llamarModulo('vencimientos', 'obtenerDatos', {})
      .then(function (r) {
        cargando = false;
        D = r;
        global.MassAPI.guardarCache('vencimientos', r);
        global.MassApp.marcarOnline();
        pintar();
        if (r.retirados) {
          global.MassApp.toast(plural(r.retirados, 'producto vencido pasó', 'productos vencidos pasaron') + ' a HISTORIAL VENCIDOS');
        }
      })
      .catch(function (err) {
        cargando = false;
        if (global.MassApp.manejarErrorAuth(err)) return;
        if (err && err.esRed) {
          var c = global.MassAPI.leerCache('vencimientos');
          global.MassApp.marcarOffline(c ? c.guardado : null);
          if (c && c.datos) {
            D = c.datos;
            pintar();
          } else {
            $('vencLista').innerHTML = '<div class="vacio-box">Sin conexión y sin datos guardados todavía.</div>';
          }
          return;
        }
        global.MassApp.estadoVivo('error', 'Error en Vencimientos');
        global.MassApp.toast(err.message || 'No se pudo leer Vencimientos', true);
      });
  }

  // ---------------------------------------------------------------- listas compartidas

  function llenarSelectUnidades(selectEl, valorActual) {
    var L = (D && D.listas) || { unidades: ['UND'] };
    var unidades = (L.unidades || ['UND']).slice();
    if (valorActual && unidades.indexOf(valorActual) < 0) unidades.push(valorActual);
    selectEl.innerHTML = unidades.map(function (u) { return '<option>' + esc(u) + '</option>'; }).join('');
  }

  function llenarSelectCategorias(selectEl, valorActual) {
    var L = (D && D.listas) || { categorias: [] };
    var grupos = {};
    (L.categorias || []).forEach(function (c) { (grupos[c.grupo] = grupos[c.grupo] || []).push(c); });
    var html = '<option value="">— Sin categoría —</option>';
    Object.keys(grupos).forEach(function (g) {
      html += '<optgroup label="' + esc(g) + '">' + grupos[g].map(function (c) {
        var d = c.dias == null ? 'según recepción' : c.dias === 0 ? 'mismo día' : plural(c.dias, 'día', 'días') + ' antes';
        return '<option value="' + esc(c.nombre) + '">' + esc(c.nombre) + ' (' + d + ')</option>';
      }).join('') + '</optgroup>';
    });
    if (valorActual && !categoria(valorActual)) {
      html += '<option value="' + esc(valorActual) + '">' + esc(valorActual) + '</option>';
    }
    selectEl.innerHTML = html;
  }

  function llenarListas(it) {
    var L = D.listas || { categorias: [], lineas: [], acciones: [], unidades: ['UND'] };
    llenarSelectUnidades($('fUnidad'), it && it.unidad);
    $('dlLineas').innerHTML = (L.lineas || []).map(function (u) { return '<option value="' + esc(u) + '">'; }).join('');
    llenarSelectCategorias($('fCat'), it && it.categoria);
    var acc = (L.acciones || []).slice();
    if (it && it.accion && acc.indexOf(it.accion) < 0) acc.push(it.accion);
    $('fAccion').innerHTML = '<option value="">— Pendiente —</option>' + acc.map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('');
  }

  function ayudaCategoria() {
    var c = categoria($('fCat').value);
    $('catAyuda').textContent = !c ? 'Define cuántos días antes del vencimiento sale de sala de ventas.' :
      c.dias == null ? (c.nota || 'No se calcula por fecha de vencimiento.') :
      c.dias === 0 ? 'Se retira el mismo día de la exhibición.' :
      'Se retira ' + plural(c.dias, 'día', 'días') + ' antes de la fecha de vencimiento.';
  }

  function sugerir(descInput, catSelect, actualizarAyuda) {
    if (catSelect.dataset.tocado === '1' || !D || !D.listas) return;
    var t = ' ' + descInput.value.toLowerCase() + ' ';
    for (var i = 0; i < SUGERENCIAS.length; i++) {
      var s = SUGERENCIAS[i];
      if (s.palabras.some(function (p) { return t.indexOf(p) >= 0; })) {
        var c = D.listas.categorias.filter(function (c) { return c.nombre.toLowerCase().indexOf(s.clave) >= 0; })[0];
        if (c) {
          catSelect.value = c.nombre;
          if (actualizarAyuda) ayudaCategoria();
        }
        return;
      }
    }
  }

  // ---------------------------------------------------------------- autorrelleno Código de barras ↔ SKU Mass

  function mostrarEstadoBarra(tipo, texto) {
    var box = $('barcodeEstado');
    if (!texto) { box.classList.add('oculto'); return; }
    box.className = 'aviso ' + tipo;
    box.textContent = texto;
    box.classList.remove('oculto');
  }

  function aplicarEntradaCatalogoAForm(entry, forzarSobrescribir) {
    if (!entry) return;
    if (entry.barcode && (forzarSobrescribir || !$('fBarcode').value.trim())) $('fBarcode').value = entry.barcode;
    if (entry.sku && (forzarSobrescribir || !$('fSku').value.trim())) $('fSku').value = entry.sku;
    if (entry.desc && (forzarSobrescribir || !$('fDesc').value.trim())) $('fDesc').value = entry.desc;
    if (entry.unidad && (forzarSobrescribir || !$('fUnidad').value)) {
      llenarSelectUnidades($('fUnidad'), entry.unidad);
      $('fUnidad').value = entry.unidad;
    }
    if (entry.costo != null && (forzarSobrescribir || !$('fCosto').value.trim())) $('fCosto').value = String(entry.costo);
    if (entry.linea && (forzarSobrescribir || !$('fLinea').value.trim())) $('fLinea').value = entry.linea;
    if (entry.categoria && (forzarSobrescribir || !$('fCat').value)) {
      llenarSelectCategorias($('fCat'), entry.categoria);
      $('fCat').value = entry.categoria;
      $('fCat').dataset.tocado = '1';
      ayudaCategoria();
    } else if (!entry.categoria) {
      sugerir($('fDesc'), $('fCat'), true);
    }
  }

  /** Consulta pública gratuita a Open Food Facts (solo para sugerir nombre de EAN desconocidos). */
  function consultarOpenFoodFacts(barcode, alEncontrar) {
    if (!/^\d{8,14}$/.test(barcode) || global.MassApp.estaOffline()) return;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { ctrl.abort(); }, 4500) : null;
    fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(barcode) + '.json?fields=product_name,product_name_es,brands,quantity', {
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (t) clearTimeout(t);
      return r.ok ? r.json() : null;
    }).then(function (json) {
      if (!json || json.status !== 1 || !json.product) return;
      var pr = json.product;
      var nom = (pr.product_name_es || pr.product_name || '').trim();
      var marca = (pr.brands || '').split(',')[0].trim();
      var cant = (pr.quantity || '').trim();
      var partes = [];
      if (marca && nom.toLowerCase().indexOf(marca.toLowerCase()) < 0) partes.push(marca);
      if (nom) partes.push(nom);
      if (cant && nom.toLowerCase().indexOf(cant.toLowerCase()) < 0) partes.push(cant);
      var nombreFinal = partes.join(' ').trim().slice(0, 150);
      if (nombreFinal) alEncontrar(nombreFinal);
    }).catch(function () {
      if (t) clearTimeout(t);
    });
  }

  function procesarCodigoBarraEnForm(codigo, vinoDeEscaner) {
    var limpio = String(codigo || '').replace(/[^0-9A-Za-z\-]/g, '').slice(0, 40);
    $('fBarcode').value = limpio;
    if (!limpio) { mostrarEstadoBarra('', ''); return; }

    var encontrado = buscarEnCatalogoPorBarra(limpio);
    if (encontrado) {
      aplicarEntradaCatalogoAForm(encontrado, Boolean(vinoDeEscaner));
      var detalleSku = encontrado.sku ? ('SKU ' + encontrado.sku) : 'sin SKU Mass aún';
      mostrarEstadoBarra('ok-box', '✓ Encontrado en Catálogo (' + detalleSku + '). Solo completa fecha y cantidad.');
      if (vinoDeEscaner) {
        global.MassApp.toast('✓ ' + encontrado.desc);
        setTimeout(function () { $('fFechaVenc').focus(); }, 80);
      }
      return;
    }

    mostrarEstadoBarra('info', 'Código nuevo (no está en Catálogo). Llena los datos y al guardar quedará memorizado.');
    if (vinoDeEscaner) {
      global.MassApp.toast('Código leído: ' + limpio + ' (nuevo)');
    }

    // Buscar sugerencia opcional de nombre en Open Food Facts sin bloquear al usuario
    consultarOpenFoodFacts(limpio, function (nombreSugerido) {
      if ($('fBarcode').value.trim() !== limpio) return;
      if (!$('fDesc').value.trim()) {
        $('fDesc').value = nombreSugerido;
        sugerir($('fDesc'), $('fCat'), true);
        mostrarEstadoBarra('ok-box', 'Nombre sugerido automáticamente · revisa la descripción, agrega el SKU Mass y guarda para memorizarlo.');
      }
    });
  }

  function procesarSkuEnForm() {
    var sku = $('fSku').value.trim();
    if (!sku) return;
    var encontrado = buscarEnCatalogoPorSku(sku);
    if (!encontrado) return;
    var faltanDatos = !$('fDesc').value.trim() || !$('fBarcode').value.trim();
    if (faltanDatos) {
      aplicarEntradaCatalogoAForm(encontrado, false);
      mostrarEstadoBarra('ok-box', '✓ SKU ' + sku + ' encontrado en Catálogo' + (encontrado.barcode ? ' (Barra ' + encontrado.barcode + ')' : '') + '.');
    }
  }

  // ---------------------------------------------------------------- modal producto vencimientos

  function abrirModal(it) {
    if (!D) return;
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para agregar o editar productos', true);
    }
    editandoId = it ? it.id : null;
    llenarListas(it);
    $('mProdTitulo').textContent = it ? 'Editar producto' : 'Nuevo producto';

    var catMatch = (it && it.sku) ? buscarEnCatalogoPorSku(it.sku) : null;
    $('fBarcode').value = catMatch ? (catMatch.barcode || '') : '';
    mostrarEstadoBarra('', '');

    $('fDesc').value = it ? it.desc : '';
    $('fFechaVenc').value = it ? it.fechaISO : '';
    $('fFechaVenc').min = D.hoy;
    $('fSku').value = it ? it.sku : '';
    $('fCant').value = it ? it.cant : '';
    $('fUnidad').value = it ? it.unidad : ((D.listas && D.listas.unidades[0]) || 'UND');
    $('fCosto').value = it && it.costo != null ? it.costo : '';
    $('fLinea').value = it ? it.linea : '';
    $('fCat').value = it ? it.categoria : '';
    $('fCat').dataset.tocado = it && it.categoria ? '1' : '0';
    $('fAccion').value = it ? it.accion : '';
    $('fCom').value = it ? it.comentario : '';
    $('chkGuardarCatalogo').checked = true;
    ayudaCategoria();
    $('modalProd').classList.add('ver');
    setTimeout(function () { (it ? $('fDesc') : $('fBarcode')).focus(); }, 60);
  }

  function cerrarModal() {
    $('modalProd').classList.remove('ver');
    editandoId = null;
  }

  function guardarProducto(ev) {
    ev.preventDefault();
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para guardar cambios', true);
    }
    var p = {
      id: editandoId || '',
      barcode: $('fBarcode').value.trim(),
      desc: $('fDesc').value.trim(),
      fechaISO: $('fFechaVenc').value,
      sku: $('fSku').value.trim(),
      cant: $('fCant').value.trim(),
      unidad: $('fUnidad').value,
      costo: $('fCosto').value.trim(),
      linea: $('fLinea').value.trim(),
      categoria: $('fCat').value,
      accion: $('fAccion').value,
      comentario: $('fCom').value.trim(),
      guardarEnCatalogo: $('chkGuardarCatalogo').checked
    };
    if (!p.desc) return global.MassApp.toast('Falta la descripción', true);
    if (!p.fechaISO) return global.MassApp.toast('Falta la fecha de vencimiento', true);
    if (D && p.fechaISO < D.hoy) return global.MassApp.toast('Esa fecha ya pasó: el producto está vencido y debe retirarse', true);
    if (num(p.cant) == null || num(p.cant) < 0) return global.MassApp.toast('La cantidad debe ser un número', true);
    if (p.costo && (num(p.costo) == null || num(p.costo) < 0)) return global.MassApp.toast('El costo debe ser un número', true);

    var b = $('btnProdGuardar');
    b.disabled = true;
    b.textContent = 'Guardando…';

    global.MassAPI.llamarModulo('vencimientos', 'guardarProducto', { datos: p })
      .then(function (r) {
        b.disabled = false;
        b.textContent = 'Guardar';
        D = r;
        global.MassAPI.guardarCache('vencimientos', r);
        global.MassApp.marcarOnline();
        cerrarModal();
        pintar();
        global.MassApp.toast(p.id ? 'Cambios guardados ✓' : 'Producto agregado ✓');
      })
      .catch(function (err) {
        b.disabled = false;
        b.textContent = 'Guardar';
        if (global.MassApp.manejarErrorAuth(err)) return;
        global.MassApp.toast(err.message || 'No se pudo guardar el producto', true);
      });
  }

  function eliminar(id) {
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para eliminar productos', true);
    }
    var it = (D && D.items || []).filter(function (x) { return x.id === id; })[0];
    if (!it || !confirm('¿Eliminar "' + it.desc + '"?\nSe borrará de la hoja de Vencimientos.')) return;
    global.MassApp.toast('Eliminando…');

    global.MassAPI.llamarModulo('vencimientos', 'eliminarProducto', { id: id })
      .then(function (r) {
        D = r;
        global.MassAPI.guardarCache('vencimientos', r);
        global.MassApp.marcarOnline();
        pintar();
        global.MassApp.toast('Producto eliminado ✓');
      })
      .catch(function (err) {
        if (global.MassApp.manejarErrorAuth(err)) return;
        global.MassApp.toast(err.message || 'No se pudo eliminar', true);
      });
  }

  // ---------------------------------------------------------------- gestor de CATÁLOGO

  function abrirCatalogo() {
    if (!D) return global.MassApp.toast('Espera a que carguen los datos de Vencimientos', true);
    $('catBuscar').value = '';
    pintarCatalogo();
    $('modalCatalogo').classList.add('ver');
  }

  function cerrarCatalogo() {
    $('modalCatalogo').classList.remove('ver');
  }

  function pintarCatalogo() {
    var offline = global.MassApp.estaOffline();
    var lista = catalogoLista();
    var q = $('catBuscar').value.trim().toLowerCase();
    $('btnCatNuevo').disabled = offline;

    var vis = lista.filter(function (c) {
      if (!q) return true;
      return [c.barcode, c.sku, c.desc, c.linea, c.categoria].join(' ').toLowerCase().indexOf(q) >= 0;
    });

    $('catContador').textContent = vis.length === lista.length
      ? plural(lista.length, 'producto', 'productos') + ' en catálogo'
      : 'Mostrando ' + vis.length + ' de ' + lista.length;

    if (!vis.length) {
      $('catLista').innerHTML = '<div class="vacio-box" style="padding:24px 8px;">' +
        (lista.length ? 'No hay coincidencias para "' + esc(q) + '".' : 'Tu catálogo está vacío. Se llenará solo al escanear productos o puedes agregarlos con <b>+ Agregar</b>.') +
        '</div>';
      return;
    }

    var dis = offline ? ' disabled' : '';
    $('catLista').innerHTML = vis.slice(0, 150).map(function (c) {
      var meta = [c.unidad, c.costo != null ? S(c.costo) : '', c.linea, c.categoria].filter(String).join(' · ');
      return '<div class="cat-item">' +
        '<div class="desc" style="font-size:14.5px;">' + esc(c.desc || 'Sin descripción') + '</div>' +
        '<div class="cat-codes">' +
          (c.barcode ? '<span class="code-pill">Barra: ' + esc(c.barcode) + '</span>' : '<span class="code-pill falta">Sin barra</span>') +
          (c.sku ? '<span class="code-pill sku">SKU: ' + esc(c.sku) + '</span>' : '<span class="code-pill falta">Sin SKU Mass</span>') +
        '</div>' +
        (meta ? '<div class="meta">' + esc(meta) + '</div>' : '') +
        '<div class="acc" style="padding-top:6px;">' +
          '<button type="button" class="b-edit" data-cat-edit="' + esc(c.fila) + '"' + dis + '>Editar</button>' +
          '<button type="button" class="b-del" data-cat-del="' + esc(c.fila) + '"' + dis + '>Eliminar</button>' +
        '</div></div>';
    }).join('');
  }

  function abrirModalCatItem(item, barcodeInicial) {
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para editar el Catálogo', true);
    }
    editandoCatFila = item ? item.fila : null;
    $('mCatItemTitulo').textContent = item ? 'Editar producto en Catálogo' : 'Nuevo producto en Catálogo';
    llenarSelectUnidades($('cUnidad'), item && item.unidad);
    llenarSelectCategorias($('cCat'), item && item.categoria);
    $('dlLineas').innerHTML = (((D && D.listas && D.listas.lineas) || [])).map(function (u) {
      return '<option value="' + esc(u) + '">';
    }).join('');
    $('cBarcode').value = item ? (item.barcode || '') : (barcodeInicial || '');
    $('cSku').value = item ? (item.sku || '') : '';
    $('cDesc').value = item ? (item.desc || '') : '';
    $('cUnidad').value = item ? (item.unidad || 'UND') : ((D.listas && D.listas.unidades[0]) || 'UND');
    $('cCosto').value = item && item.costo != null ? String(item.costo) : '';
    $('cLinea').value = item ? (item.linea || '') : '';
    $('cCat').value = item ? (item.categoria || '') : '';
    $('cCat').dataset.tocado = item && item.categoria ? '1' : '0';
    $('modalCatItem').classList.add('ver');
    setTimeout(function () { (item ? $('cDesc') : $('cBarcode')).focus(); }, 60);
  }

  function cerrarModalCatItem() {
    $('modalCatItem').classList.remove('ver');
    editandoCatFila = null;
  }

  function guardarCatItem(ev) {
    ev.preventDefault();
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para guardar en el Catálogo', true);
    }
    var payload = {
      fila: editandoCatFila,
      barcode: $('cBarcode').value.trim(),
      sku: $('cSku').value.trim(),
      desc: $('cDesc').value.trim(),
      unidad: $('cUnidad').value,
      costo: $('cCosto').value.trim(),
      linea: $('cLinea').value.trim(),
      categoria: $('cCat').value
    };
    if (!payload.barcode && !payload.sku) return global.MassApp.toast('Ingresa código de barras o SKU Mass', true);
    if (!payload.desc) return global.MassApp.toast('Falta la descripción del producto', true);
    if (payload.costo && (num(payload.costo) == null || num(payload.costo) < 0)) {
      return global.MassApp.toast('El costo debe ser un número', true);
    }

    var btn = $('btnCatItemGuardar');
    btn.disabled = true;
    btn.textContent = 'Guardando…';

    global.MassAPI.llamarModulo('vencimientos', 'guardarCatalogo', { datos: payload })
      .then(function (r) {
        btn.disabled = false;
        btn.textContent = 'Guardar en Catálogo';
        D.catalogo = r.catalogo || [];
        global.MassAPI.guardarCache('vencimientos', D);
        global.MassApp.marcarOnline();
        cerrarModalCatItem();
        pintar();
        pintarCatalogo();
        global.MassApp.toast('Catálogo actualizado ✓');
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Guardar en Catálogo';
        if (global.MassApp.manejarErrorAuth(err)) return;
        global.MassApp.toast(err.message || 'No se pudo guardar en el Catálogo', true);
      });
  }

  function eliminarCatItem(fila) {
    if (global.MassApp.estaOffline()) {
      return global.MassApp.toast('Conéctate a internet para editar el Catálogo', true);
    }
    var item = catalogoLista().filter(function (c) { return String(c.fila) === String(fila); })[0];
    if (!item || !confirm('¿Quitar "' + item.desc + '" del Catálogo?\n(No borra productos ya registrados en Vencimientos.)')) return;
    global.MassApp.toast('Eliminando del Catálogo…');

    global.MassAPI.llamarModulo('vencimientos', 'eliminarCatalogo', {
      fila: item.fila, barcode: item.barcode, sku: item.sku
    }).then(function (r) {
      D.catalogo = r.catalogo || [];
      global.MassAPI.guardarCache('vencimientos', D);
      global.MassApp.marcarOnline();
      pintar();
      pintarCatalogo();
      global.MassApp.toast('Producto quitado del Catálogo ✓');
    }).catch(function (err) {
      if (global.MassApp.manejarErrorAuth(err)) return;
      global.MassApp.toast(err.message || 'No se pudo eliminar', true);
    });
  }

  // ---------------------------------------------------------------- inicialización de eventos

  function init() {
    if (iniciado) return;
    iniciado = true;

    $('btnNuevoProd').addEventListener('click', function () { abrirModal(null); });
    $('btnProdCancelar').addEventListener('click', cerrarModal);
    $('modalProd').addEventListener('click', function (ev) { if (ev.target === this) cerrarModal(); });
    $('formProd').addEventListener('submit', guardarProducto);

    // Escáner y autorrelleno en formulario de Vencimientos
    $('btnScanBarcode').addEventListener('click', function () {
      global.MassScanner.abrir({
        modo: 'barcode',
        onDetect: function (codigo) { procesarCodigoBarraEnForm(codigo, true); }
      });
    });
    $('fBarcode').addEventListener('change', function () { procesarCodigoBarraEnForm(this.value, false); });
    $('fSku').addEventListener('change', procesarSkuEnForm);

    $('fDesc').addEventListener('input', function () { sugerir($('fDesc'), $('fCat'), true); });
    $('fCat').addEventListener('change', function () { this.dataset.tocado = '1'; ayudaCategoria(); });
    $('vencBuscar').addEventListener('input', pintar);
    $('vencOrden').addEventListener('change', pintar);

    $('vencResumen').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-f]');
      if (!b) return;
      filtro = filtro === b.getAttribute('data-f') ? 'todos' : b.getAttribute('data-f');
      pintar();
    });

    $('vencLista').addEventListener('click', function (ev) {
      var e = ev.target.closest('[data-editar]');
      var d = ev.target.closest('[data-eliminar]');
      if (e && D) abrirModal(D.items.filter(function (x) { return x.id === e.getAttribute('data-editar'); })[0]);
      if (d) eliminar(d.getAttribute('data-eliminar'));
    });

    // Gestor de Catálogo
    $('btnAbrirCatalogo').addEventListener('click', abrirCatalogo);
    $('btnCatCerrar').addEventListener('click', cerrarCatalogo);
    $('modalCatalogo').addEventListener('click', function (ev) { if (ev.target === this) cerrarCatalogo(); });
    $('catBuscar').addEventListener('input', pintarCatalogo);
    $('btnCatNuevo').addEventListener('click', function () {
      var q = $('catBuscar').value.trim();
      if (/^[0-9\-]{6,40}$/.test(q)) abrirModalCatItem(null, q);
      else {
        abrirModalCatItem(null, '');
        if (q) $('cDesc').value = q;
      }
    });

    $('btnCatScanBuscar').addEventListener('click', function () {
      global.MassScanner.abrir({
        modo: 'barcode',
        onDetect: function (codigo) {
          var limpio = String(codigo || '').replace(/[^0-9A-Za-z\-]/g, '').slice(0, 40);
          $('catBuscar').value = limpio;
          pintarCatalogo();
          if (!buscarEnCatalogoPorBarra(limpio) && !global.MassApp.estaOffline()) {
            if (confirm('El código ' + limpio + ' aún no está en el Catálogo. ¿Deseas agregarlo ahora?')) {
              abrirModalCatItem(null, limpio);
              consultarOpenFoodFacts(limpio, function (nom) {
                if (!$('cDesc').value.trim()) {
                  $('cDesc').value = nom;
                  sugerir($('cDesc'), $('cCat'), false);
                }
              });
            }
          }
        }
      });
    });

    $('catLista').addEventListener('click', function (ev) {
      var e = ev.target.closest('[data-cat-edit]');
      var d = ev.target.closest('[data-cat-del]');
      if (e) {
        var f = e.getAttribute('data-cat-edit');
        var it = catalogoLista().filter(function (c) { return String(c.fila) === String(f); })[0];
        if (it) abrirModalCatItem(it);
      }
      if (d) eliminarCatItem(d.getAttribute('data-cat-del'));
    });

    // Modal agregar/editar item de Catálogo
    $('btnCatItemCancelar').addEventListener('click', cerrarModalCatItem);
    $('modalCatItem').addEventListener('click', function (ev) { if (ev.target === this) cerrarModalCatItem(); });
    $('formCatItem').addEventListener('submit', guardarCatItem);
    $('cDesc').addEventListener('input', function () { sugerir($('cDesc'), $('cCat'), false); });
    $('cCat').addEventListener('change', function () { this.dataset.tocado = '1'; });
    $('btnCatScanCampo').addEventListener('click', function () {
      global.MassScanner.abrir({
        modo: 'barcode',
        onDetect: function (codigo) {
          var limpio = String(codigo || '').replace(/[^0-9A-Za-z\-]/g, '').slice(0, 40);
          $('cBarcode').value = limpio;
          global.MassApp.toast('Código leído: ' + limpio);
          if (!$('cDesc').value.trim()) {
            consultarOpenFoodFacts(limpio, function (nom) {
              if (!$('cDesc').value.trim()) {
                $('cDesc').value = nom;
                sugerir($('cDesc'), $('cCat'), false);
              }
            });
          }
        }
      });
    });
  }

  function cerrarTodosModales() {
    cerrarModal();
    cerrarModalCatItem();
    cerrarCatalogo();
  }

  function reset() {
    D = null;
    filtro = 'todos';
    editandoId = null;
    editandoCatFila = null;
  }

  global.MassVenc = {
    init: init,
    cargar: cargar,
    repintarEstado: function () { if (D) pintar(); },
    cerrarModal: cerrarTodosModales,
    reset: reset
  };
})(window);
