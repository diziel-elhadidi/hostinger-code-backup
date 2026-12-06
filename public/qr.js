/* ============================================================================
   qr.js — مولّد QR صغير مستقل (بدون أي مكتبات خارجية)
   الغرض: رسم كود otpauth:// لتطبيق المصادقة داخل شاشة التحقق بخطوتين.
   الوضع: Byte mode فقط + مستوى تصحيح M + إصدارات 1..10 (تكفي URI حتى ~200 حرف).
   الاستخدام:  DZQR.svg('otpauth://totp/...', { size: 220, quiet: 4 })  ->  نص SVG
              DZQR.canvas(el, 'text', { size: 220 })
   ========================================================================== */
(function (root) {
  'use strict';
  var ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
  // [eccPerBlock, blocksGroup1, dataPerBlockG1, blocksGroup2, dataPerBlockG2] — مستوى M
  var BLOCKS_M = {
    1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0],
    6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44]
  };

  // ---- GF(256) ----
  var EXP = new Array(512), LOG = new Array(256);
  (function () { var x = 1; for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255]; })();
  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }
  function rsGen(n) { var g = [1]; for (var i = 0; i < n; i++) { var ng = new Array(g.length + 1).fill(0); for (var j = 0; j < g.length; j++) { ng[j] ^= gmul(g[j], 1); ng[j + 1] ^= gmul(g[j], EXP[i]); } g = ng; } return g; }
  function rsRem(data, n) { var g = rsGen(n), res = data.slice().concat(new Array(n).fill(0)); for (var i = 0; i < data.length; i++) { var f = res[i]; if (!f) continue; for (var j = 0; j < g.length; j++) res[i + j] ^= gmul(g[j], f); } return res.slice(data.length); }

  // ---- bits ----
  function BitBuf() { this.bits = []; }
  BitBuf.prototype.put = function (v, n) { for (var i = n - 1; i >= 0; i--) this.bits.push((v >>> i) & 1); };
  BitBuf.prototype.bytes = function () { var out = [], b = 0; for (var i = 0; i < this.bits.length; i++) { b = (b << 1) | this.bits[i]; if ((i & 7) === 7) { out.push(b); b = 0; } } if (this.bits.length & 7) out.push(b << (8 - (this.bits.length & 7))); return out; };

  function utf8(s) {
    var out = [], enc = unescape(encodeURIComponent(String(s)));
    for (var i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i) & 0xff);
    return out;
  }

  function dataCodewords(v) { var b = BLOCKS_M[v]; return b[1] * b[2] + b[3] * b[4]; }

  function pickVersion(len) {
    for (var v = 1; v <= 10; v++) {
      var cc = v < 10 ? 8 : 16, need = 4 + cc + 8 * len;
      if (dataCodewords(v) * 8 >= need) return v;
    }
    throw new Error('النص طويل على مولّد الـQR (الحد ~10 إصدارات)');
  }

  function buildCodewords(text) {
    var data = utf8(text), v = pickVersion(data.length), cap = dataCodewords(v);
    var bb = new BitBuf();
    bb.put(4, 4);                                   // byte mode
    bb.put(data.length, v < 10 ? 8 : 16);
    for (var i = 0; i < data.length; i++) bb.put(data[i], 8);
    var maxBits = cap * 8;
    if (bb.bits.length + 4 <= maxBits) bb.put(0, Math.min(4, maxBits - bb.bits.length));
    while (bb.bits.length % 8 !== 0) bb.bits.push(0);
    var bytes = bb.bytes(), pad = [0xec, 0x11], k = 0;
    while (bytes.length < cap) bytes.push(pad[k++ % 2]);

    var spec = BLOCKS_M[v], eccN = spec[0], groups = [];
    var off = 0;
    for (var g = 0; g < spec[1]; g++) { groups.push(bytes.slice(off, off + spec[2])); off += spec[2]; }
    for (var g2 = 0; g2 < spec[3]; g2++) { groups.push(bytes.slice(off, off + spec[4])); off += spec[4]; }
    var eccs = groups.map(function (g) { return rsRem(g, eccN); });

    var out = [], maxLen = Math.max.apply(null, groups.map(function (g) { return g.length; }));
    for (var c = 0; c < maxLen; c++) for (var gi = 0; gi < groups.length; gi++) if (c < groups[gi].length) out.push(groups[gi][c]);
    for (var e = 0; e < eccN; e++) for (var gj = 0; gj < eccs.length; gj++) out.push(eccs[gj][e]);
    return { version: v, codewords: out };
  }

  // ---- matrix ----
  function makeMatrix(v) {
    var size = v * 4 + 17, m = [], res = [];
    for (var r = 0; r < size; r++) { m.push(new Array(size).fill(null)); res.push(new Array(size).fill(false)); }
    function setFn(r, c, dark) { if (r >= 0 && c >= 0 && r < size && c < size) { m[r][c] = dark ? 1 : 0; res[r][c] = true; } }
    function finder(r, c) {
      for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
        var rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        var inRing = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6);
        var dark = inRing && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(rr, cc, dark);
      }
    }
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    for (var i = 8; i < size - 8; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    var al = ALIGN[v];
    for (var a = 0; a < al.length; a++) for (var b2 = 0; b2 < al.length; b2++) {
      var ar = al[a], ac = al[b2];
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (var dr2 = -2; dr2 <= 2; dr2++) for (var dc2 = -2; dc2 <= 2; dc2++) setFn(ar + dr2, ac + dc2, Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1);
    }
    setFn(size - 8, 8, true);   // dark module
    // احتياطي مناطق الفورمات/الإصدار
    for (var q = 0; q < 9; q++) { if (m[8][q] === null) setFn(8, q, false); if (m[q][8] === null) setFn(q, 8, false); }
    for (var q2 = 0; q2 < 8; q2++) { setFn(8, size - 1 - q2, false); setFn(size - 1 - q2, 8, false); }
    if (v >= 7) {
      for (var i3 = 0; i3 < 6; i3++) for (var j3 = 0; j3 < 3; j3++) { setFn(size - 11 + j3, i3, false); setFn(i3, size - 11 + j3, false); }
    }
    return { size: size, m: m, res: res };
  }

  function placeData(mx, codewords) {
    var size = mx.size, bitIdx = 0, total = codewords.length * 8;
    var getBit = function (i) { return i < total ? (codewords[i >> 3] >>> (7 - (i & 7))) & 1 : 0; };
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var c = right - j;
          var upward = ((right + 1) & 2) === 0;
          var r = upward ? size - 1 - vert : vert;
          if (mx.res[r][c]) continue;
          mx.m[r][c] = getBit(bitIdx++);
        }
      }
    }
  }

  var MASKS = [
    function (r, c) { return (r + c) % 2 === 0; },
    function (r) { return r % 2 === 0; },
    function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; },
    function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return ((r * c) % 2) + ((r * c) % 3) === 0; },
    function (r, c) { return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; },
    function (r, c) { return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; }
  ];

  function applyMask(mx, k) {
    var out = mx.m.map(function (row) { return row.slice(); });
    for (var r = 0; r < mx.size; r++) for (var c = 0; c < mx.size; c++) if (!mx.res[r][c] && MASKS[k](r, c)) out[r][c] ^= 1;
    return out;
  }

  function penalty(g) {
    var size = g.length, p = 0, r, c, run, dark = 0;
    for (r = 0; r < size; r++) { run = 1; for (c = 1; c < size; c++) { if (g[r][c] === g[r][c - 1]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
    for (c = 0; c < size; c++) { run = 1; for (r = 1; r < size; r++) { if (g[r][c] === g[r - 1][c]) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
    for (r = 0; r < size - 1; r++) for (c = 0; c < size - 1; c++) { var v = g[r][c]; if (v === g[r][c + 1] && v === g[r + 1][c] && v === g[r + 1][c + 1]) p += 3; }
    var pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (r = 0; r < size; r++) for (c = 0; c + 11 <= size; c++) {
      var ok1 = true, ok2 = true;
      for (var i = 0; i < 11; i++) { if (g[r][c + i] !== pat[i]) ok1 = false; if (g[r][c + i] !== pat2[i]) ok2 = false; }
      if (ok1) p += 40; if (ok2) p += 40;
    }
    for (c = 0; c < size; c++) for (r = 0; r + 11 <= size; r++) {
      var ok3 = true, ok4 = true;
      for (var i2 = 0; i2 < 11; i2++) { if (g[r + i2][c] !== pat[i2]) ok3 = false; if (g[r + i2][c] !== pat2[i2]) ok4 = false; }
      if (ok3) p += 40; if (ok4) p += 40;
    }
    for (r = 0; r < size; r++) for (c = 0; c < size; c++) if (g[r][c]) dark++;
    var pct = (dark * 100) / (size * size);
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
  }

  function bchFormat(data) {           // 5 بت -> 15 بت (BCH) + قناع 0x5412
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  function bchVersion(v) {             // 6 بت -> 18 بت (BCH)
    var rem = v;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    return (v << 12) | rem;
  }

  function drawFormat(g, eccBits, mask, v) {
    var bits = bchFormat((eccBits << 3) | mask), size = g.length;
    var bit = function (i) { return (bits >>> i) & 1; };
    // النسخة الأولى (حوالين الفايندر العلوي الشمال)
    for (var i = 0; i <= 5; i++) g[i][8] = bit(i);
    g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
    for (var j = 9; j < 15; j++) g[8][14 - j] = bit(j);
    // النسخة التانية (يمين تحت)
    for (var k = 0; k < 8; k++) g[8][size - 1 - k] = bit(k);
    for (var m = 8; m < 15; m++) g[size - 15 + m][8] = bit(m);
    g[size - 8][8] = 1;   // الموديول الغامق الثابت
    if (v >= 7) {
      var vb = bchVersion(v);
      for (var n = 0; n < 18; n++) {
        var b = (vb >>> n) & 1, a1 = size - 11 + (n % 3), b1 = Math.floor(n / 3);
        g[b1][a1] = b; g[a1][b1] = b;
      }
    }
  }

  function matrix(text, opt) {
    opt = opt || {};
    var built = buildCodewords(text), mx = makeMatrix(built.version);
    placeData(mx, built.codewords);
    var best = null, bestP = Infinity, bestK = 0;
    var range = opt.mask == null ? [0, 1, 2, 3, 4, 5, 6, 7] : [opt.mask];
    for (var x = 0; x < range.length; x++) {
      var k = range[x];
      var g = applyMask(mx, k);
      drawFormat(g, 0 /* M = 00 */, k, built.version);
      var p = penalty(g);
      if (p < bestP) { bestP = p; best = g; bestK = k; }
    }
    return { size: mx.size, version: built.version, mask: bestK, grid: best };
  }

  function svg(text, opt) {
    opt = opt || {};
    var q = opt.quiet == null ? 4 : opt.quiet, px = opt.size || 200;
    var r = matrix(text), n = r.size + q * 2, cell = px / n, rects = [];
    for (var y = 0; y < r.size; y++) for (var x = 0; x < r.size; x++) {
      if (r.grid[y][x]) rects.push('<rect x="' + ((x + q) * cell).toFixed(3) + '" y="' + ((y + q) * cell).toFixed(3) + '" width="' + cell.toFixed(3) + '" height="' + cell.toFixed(3) + '"/>');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + px + ' ' + px + '" width="' + px + '" height="' + px + '" role="img" aria-label="QR" shape-rendering="crispEdges">'
      + '<rect width="' + px + '" height="' + px + '" fill="#fff"/><g fill="#0E1330">' + rects.join('') + '</g></svg>';
  }

  function canvas(el, text, opt) {
    opt = opt || {};
    var q = opt.quiet == null ? 4 : opt.quiet, px = opt.size || 200, r = matrix(text), n = r.size + q * 2;
    el.width = px; el.height = px;
    var ctx = el.getContext('2d'), cell = px / n;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px); ctx.fillStyle = opt.dark || '#0E1330';
    for (var y = 0; y < r.size; y++) for (var x = 0; x < r.size; x++) if (r.grid[y][x]) ctx.fillRect(Math.round((x + q) * cell), Math.round((y + q) * cell), Math.ceil(cell), Math.ceil(cell));
    return el;
  }

  var API = { matrix: matrix, svg: svg, canvas: canvas, versionOf: function (t) { return matrix(t).version; } };
  if (typeof module === 'object' && module.exports) module.exports = API;
  if (root) root.DZQR = API;
})(typeof window !== 'undefined' ? window : null);
