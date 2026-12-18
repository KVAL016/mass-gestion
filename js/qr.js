/**
 * Generador de Código QR 100% local (ISO/IEC 18004, Model 2, Byte Mode, EC Level M, Versiones 1–16).
 * Sin dependencias externas ni CDNs. Funciona completamente offline.
 */
(function (global) {
  'use strict';

  // Tablas GF(256) con polinomio primitivo 0x11d
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsCompute(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var msg = data.slice();
    for (var z = 0; z < ecLen; z++) msg.push(0);
    for (var i = 0; i < data.length; i++) {
      var coef = msg[i];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          msg[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return msg.slice(data.length);
  }

  // Especificación EC Level M para Versiones 1 a 16:
  // [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  var EC_M = {
    1:  [10, 1, 16, 0, 0],
    2:  [16, 1, 28, 0, 0],
    3:  [26, 1, 44, 0, 0],
    4:  [18, 2, 32, 0, 0],
    5:  [24, 2, 43, 0, 0],
    6:  [16, 4, 27, 0, 0],
    7:  [18, 4, 31, 0, 0],
    8:  [22, 2, 38, 2, 39],
    9:  [22, 3, 36, 2, 37],
    10: [26, 4, 43, 1, 44],
    11: [30, 1, 50, 4, 51],
    12: [22, 6, 36, 2, 37],
    13: [22, 8, 37, 1, 38],
    14: [24, 4, 40, 5, 41],
    15: [24, 5, 41, 5, 42],
    16: [28, 7, 45, 3, 46]
  };

  var ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
    11: [6, 30, 54],
    12: [6, 32, 58],
    13: [6, 34, 62],
    14: [6, 26, 46, 66],
    15: [6, 26, 48, 70],
    16: [6, 26, 50, 74]
  };

  // Format info (15 bits) para EC Level M (00) y máscaras 0..7 (ya con XOR 0x5412)
  var FORMAT_M = [
    0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0
  ];

  // Cálculo exacto BCH(18,6) de información de versión para V7..V16 (polinomio 0x1F25)
  function versionInfoBits(v) {
    var d = v << 12;
    var r = d;
    for (var i = 5; i >= 0; i--) {
      if ((r >>> (i + 12)) & 1) r ^= (0x1F25 << i);
    }
    return d | r;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    }
    return out;
  }

  function chooseVersion(byteLen) {
    for (var v = 1; v <= 16; v++) {
      var spec = EC_M[v];
      var totalData = spec[1] * spec[2] + spec[3] * spec[4];
      var countBits = v < 10 ? 8 : 16;
      var neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= totalData * 8) return v;
    }
    throw new Error('Texto demasiado largo para el código QR.');
  }

  function buildCodewords(bytes, version) {
    var spec = EC_M[version];
    var ecLen = spec[0], g1B = spec[1], g1D = spec[2], g2B = spec[3], g2D = spec[4];
    var totalData = g1B * g1D + g2B * g2D;

    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }

    pushBits(0x4, 4); // Modo Byte
    pushBits(bytes.length, version < 10 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    var maxBits = totalData * 8;
    var term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
      data.push(val);
    }
    var padBytes = [0xEC, 0x11];
    var pi = 0;
    while (data.length < totalData) {
      data.push(padBytes[pi % 2]);
      pi++;
    }

    var blocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (var b1 = 0; b1 < g1B; b1++) {
      var blk1 = data.slice(offset, offset + g1D);
      offset += g1D;
      blocks.push(blk1);
      ecBlocks.push(rsCompute(blk1, ecLen));
    }
    for (var b2 = 0; b2 < g2B; b2++) {
      var blk2 = data.slice(offset, offset + g2D);
      offset += g2D;
      blocks.push(blk2);
      ecBlocks.push(rsCompute(blk2, ecLen));
    }

    var out = [];
    var maxDataLen = Math.max(g1D, g2D);
    for (var d = 0; d < maxDataLen; d++) {
      for (var bi = 0; bi < blocks.length; bi++) {
        if (d < blocks[bi].length) out.push(blocks[bi][d]);
      }
    }
    for (var e = 0; e < ecLen; e++) {
      for (var ei = 0; ei < ecBlocks.length; ei++) {
        out.push(ecBlocks[ei][e]);
      }
    }
    return out;
  }

  function createMatrix(version) {
    var size = version * 4 + 17;
    var m = [];
    var fn = [];
    for (var r = 0; r < size; r++) {
      m.push(new Array(size).fill(0));
      fn.push(new Array(size).fill(false));
    }

    function setFn(r, c, val) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      m[r][c] = val ? 1 : 0;
      fn[r][c] = true;
    }

    function drawFinder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          var inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          var border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          var center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFn(r, c, inside && (border || center));
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      setFn(6, t, t % 2 === 0);
      setFn(t, 6, t % 2 === 0);
    }

    // Alignment patterns (solo omitir las 3 esquinas ocupadas por los finder patterns)
    var pos = ALIGN_POS[version];
    var lastPos = pos.length - 1;
    for (var i = 0; i < pos.length; i++) {
      for (var j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === lastPos) || (i === lastPos && j === 0)) continue;
        var ar = pos[i], ac = pos[j];
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            var dmax = Math.max(Math.abs(dr), Math.abs(dc));
            setFn(ar + dr, ac + dc, dmax !== 1);
          }
        }
      }
    }

    // Dark module
    setFn(4 * version + 9, 8, true);

    // Reserve format info areas
    for (var k = 0; k < 9; k++) {
      if (k !== 6) {
        fn[8][k] = true;
        fn[k][8] = true;
      }
    }
    for (var k2 = 0; k2 < 8; k2++) {
      fn[8][size - 1 - k2] = true;
      fn[size - 1 - k2][8] = true;
    }

    // Version info for V7+
    if (version >= 7) {
      var vbits = versionInfoBits(version);
      for (var vi = 0; vi < 18; vi++) {
        var bit = (vbits >>> vi) & 1;
        var row = Math.floor(vi / 3);
        var col = size - 11 + (vi % 3);
        setFn(row, col, bit);
        setFn(col, row, bit);
      }
    }

    return { size: size, m: m, fn: fn };
  }

  function placeData(mat, codewords) {
    var size = mat.size, m = mat.m, fn = mat.fn;
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var up = true;

    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var r = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (fn[r][c]) continue;
          var bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          m[r][c] = bit;
        }
      }
      up = !up;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    }
    return false;
  }

  function applyMaskAndFormat(mat, mask) {
    var size = mat.size;
    var out = mat.m.map(function (row) { return row.slice(); });
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (!mat.fn[r][c] && maskBit(mask, r, c)) out[r][c] ^= 1;
      }
    }
    var fmt = FORMAT_M[mask];
    for (var i = 0; i < 15; i++) {
      var bit = (fmt >>> i) & 1;
      // Columna 8 vertical (bit 0 arriba-der en fila 8, bit 14 en fila 8 col 0)
      if (i < 6) out[i][8] = bit;
      else if (i < 8) out[i + 1][8] = bit;
      else out[size - 15 + i][8] = bit;

      if (i < 8) out[8][size - 1 - i] = bit;
      else if (i < 9) out[8][15 - i] = bit;
      else out[8][14 - i] = bit;
    }
    return out;
  }

  function penalty(m) {
    var n = m.length, score = 0;
    // Regla 1: 5+ consecutivos
    for (var r = 0; r < n; r++) {
      var runR = 1, runC = 1;
      for (var c = 1; c < n; c++) {
        if (m[r][c] === m[r][c - 1]) runR++;
        else { if (runR >= 5) score += runR - 2; runR = 1; }
        if (m[c][r] === m[c - 1][r]) runC++;
        else { if (runC >= 5) score += runC - 2; runC = 1; }
      }
      if (runR >= 5) score += runR - 2;
      if (runC >= 5) score += runC - 2;
    }
    // Regla 2: bloques 2x2
    for (var r2 = 0; r2 < n - 1; r2++) {
      for (var c2 = 0; c2 < n - 1; c2++) {
        var v = m[r2][c2];
        if (v === m[r2][c2 + 1] && v === m[r2 + 1][c2] && v === m[r2 + 1][c2 + 1]) score += 3;
      }
    }
    // Regla 4: proporción de oscuros
    var dark = 0;
    for (var r4 = 0; r4 < n; r4++) for (var c4 = 0; c4 < n; c4++) dark += m[r4][c4];
    var pct = (dark * 100) / (n * n);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encode(text) {
    var bytes = utf8Bytes(String(text || ''));
    var version = chooseVersion(bytes.length);
    var codewords = buildCodewords(bytes, version);
    var mat = createMatrix(version);
    placeData(mat, codewords);

    var best = null, bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var cand = applyMaskAndFormat(mat, mask);
      var sc = penalty(cand);
      if (sc < bestScore) { bestScore = sc; best = cand; }
    }
    return best;
  }

  function drawToCanvas(canvas, text, targetPx) {
    var matrix = encode(text);
    var n = matrix.length;
    var quiet = 4;
    var total = n + quiet * 2;
    var scale = Math.max(3, Math.floor((targetPx || 240) / total));
    var px = total * scale;

    canvas.width = px;
    canvas.height = px;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#111827';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (matrix[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return matrix;
  }

  global.MassQR = {
    encode: encode,
    drawToCanvas: drawToCanvas
  };
})(window);
