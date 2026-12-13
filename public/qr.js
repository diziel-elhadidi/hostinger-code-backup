/* qr.js — مولّد QR للمتصفح (DZQR.svg). منقول من مولّد المشروع (vaultgate.js/bol.js)
   الإصدارات 1–4، تصحيح M للـ1–3 وL للـ4 (بلوك واحد). بدون أي مكتبة خارجية. */
(function (w) {
  var GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
  (function () { var x = 1; for (var i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255]; })();
  var gmul = function (a, b) { return (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; };
  function rsDivisor(deg) { var res = new Array(deg).fill(0); res[deg - 1] = 1; var root = 1; for (var i = 0; i < deg; i++) { for (var j = 0; j < deg; j++) { res[j] = gmul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; } root = gmul(root, 2); } return res; }
  function rsEcc(data, deg) { var div = rsDivisor(deg), res = new Array(deg).fill(0); for (var d = 0; d < data.length; d++) { var f = data[d] ^ res.shift(); res.push(0); if (f) for (var i = 0; i < deg; i++) res[i] ^= gmul(div[i], f); } return res; }
  var VERSIONS = { 1: { data: 16, ecc: 10, cap: 14, lvl: 0 }, 2: { data: 26, ecc: 16, cap: 26, lvl: 0 }, 3: { data: 44, ecc: 26, cap: 42, lvl: 0 }, 4: { data: 80, ecc: 20, cap: 78, lvl: 1 }, 5: { data: 108, ecc: 26, cap: 106, lvl: 1 } };
  function formatBits(data5) { var d = data5 << 10, g = 0b10100110111; for (var i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= g << (i - 10); return ((data5 << 10) | d) ^ 0b101010000010010; }
  function matrix(text) {
    var bytes = new TextEncoder().encode(text), v = null;
    for (var k = 1; k <= 5; k++) if (bytes.length <= VERSIONS[k].cap) { v = k; break; }
    if (!v) throw new Error('qr: النص أطول من 106 بايت');
    var V = VERSIONS[v], size = 17 + 4 * v, bits = [];
    var push = function (val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    push(0b0100, 4); push(bytes.length, 8);
    for (var b = 0; b < bytes.length; b++) push(bytes[b], 8);
    var capBits = V.data * 8; push(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8) bits.push(0);
    var dataCw = []; for (var i2 = 0; i2 < bits.length; i2 += 8) dataCw.push(parseInt(bits.slice(i2, i2 + 8).join(''), 2));
    var pads = [0xec, 0x11], pi = 0; while (dataCw.length < V.data) dataCw.push(pads[pi++ % 2]);
    var all = dataCw.concat(rsEcc(dataCw, V.ecc));
    var m = []; for (var r0 = 0; r0 < size; r0++) { m.push(new Array(size).fill(null)); }
    var setF = function (r, c, val) { m[r][c] = { t: 'F', v: val }; };
    var finder = function (r, c) { for (var i = -1; i <= 7; i++) for (var j = -1; j <= 7; j++) { var rr = r + i, cc = c + j; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; var ii = Math.max(0, Math.min(6, i)), jj = Math.max(0, Math.min(6, j)); setF(rr, cc, (i < 0 || j < 0 || i > 6 || j > 6) ? 0 : (ii % 6 === 0 || jj % 6 === 0 || (ii >= 2 && ii <= 4 && jj >= 2 && jj <= 4)) ? 1 : 0); } };
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    for (var i3 = 8; i3 < size - 8; i3++) { setF(6, i3, i3 % 2 === 0 ? 1 : 0); setF(i3, 6, i3 % 2 === 0 ? 1 : 0); }
    if (v >= 2) { var c0 = size - 7; for (var a = -2; a <= 2; a++) for (var b2 = -2; b2 <= 2; b2++) setF(c0 + a, c0 + b2, Math.max(Math.abs(a), Math.abs(b2)) !== 1 ? 1 : 0); }
    setF(size - 8, 8, 1);
    var setR = function (r, c) { m[r][c] = { t: 'R', v: 0 }; };
    for (var i4 = 0; i4 <= 8; i4++) { if (i4 !== 6) { setR(8, i4); setR(i4, 8); } }
    for (var i5 = 0; i5 < 8; i5++) { setR(8, size - 1 - i5); setR(size - 1 - i5, 8); }
    var bitIdx = 0, totalBits = all.length * 8;
    var bitAt = function (k) { return (all[k >> 3] >> (7 - (k & 7))) & 1; };
    var upward = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (var i6 = 0; i6 < size; i6++) {
        var r = upward ? size - 1 - i6 : i6;
        for (var ci = 0; ci < 2; ci++) {
          var cc2 = ci === 0 ? col : col - 1;
          if (m[r][cc2] !== null) continue;
          var bit = bitIdx < totalBits ? bitAt(bitIdx) : 0; bitIdx++;
          if ((r + cc2) % 2 === 0) bit ^= 1;
          m[r][cc2] = { t: 'D', v: bit };
        }
      }
      upward = !upward;
    }
    if (bitIdx < totalBits) throw new Error('qr: مساحة غير كافية');
    var fmt = formatBits((V.lvl << 3) | 0);
    var posA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    var posB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
    for (var i7 = 0; i7 < 15; i7++) { m[posA[i7][0]][posA[i7][1]] = { t: 'F', v: (fmt >> (14 - i7)) & 1 }; m[posB[i7][0]][posB[i7][1]] = { t: 'F', v: (fmt >> (14 - i7)) & 1 }; }
    return m.map(function (row) { return row.map(function (cell) { return (cell && cell.v) ? 1 : 0; }); });
  }
  function svg(text, opts) {
    var o = opts || {}, quiet = o.quiet == null ? 4 : o.quiet, size = o.size || 210;
    var mm = matrix(text), n = mm.length, mods = n + quiet * 2;
    var scale = Math.max(1, Math.floor(size / mods)), w = mods * scale, rects = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (mm[r][c]) rects += '<rect x="' + (c + quiet) * scale + '" y="' + (r + quiet) * scale + '" width="' + scale + '" height="' + scale + '"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + w + '" viewBox="0 0 ' + w + ' ' + w + '"><rect width="' + w + '" height="' + w + '" fill="#fff"/><g fill="#000">' + rects + '</g></svg>';
  }
  w.DZQR = { svg: svg, matrix: matrix };
})(window);
