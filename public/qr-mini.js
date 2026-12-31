/* qr-mini.js — مولّد QR في المتصفح (نفس خوارزمية vaultgate.js/bol.js، من غير أي مكتبة خارجية).
   UJ-XSS-01/QR: السيرفر بقى ميبعتش SVG خام — بيبعت otpauth_uri، والشاشة بترسم الـQR محليًا على canvas.
   الاستخدام: dzQR.draw(containerEl, 'otpauth://...')  أو  dzQR.matrix(text) */
(function () {
  'use strict';
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; }
const gmul = (a, b) => (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
function rsDivisor(deg) { const res = new Array(deg).fill(0); res[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { res[j] = gmul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; } root = gmul(root, 2); } return res; }
function rsEcc(data, deg) { const div = rsDivisor(deg); const res = new Array(deg).fill(0); for (const b of data) { const f = b ^ res.shift(); res.push(0); if (f) for (let i = 0; i < deg; i++) res[i] ^= gmul(div[i], f); } return res; }

// [كلمات البيانات، كلمات التصحيح، سعة البايت، مستوى التصحيح (0=M, 1=L)]
const VERSIONS = {
  1: { data: 16, ecc: 10, cap: 14, lvl: 0 },
  2: { data: 26, ecc: 16, cap: 26, lvl: 0 },
  3: { data: 44, ecc: 26, cap: 42, lvl: 0 },
  4: { data: 80, ecc: 20, cap: 78, lvl: 1 }
};

function formatBits(data5) {
  let d = data5 << 10;
  const g = 0b10100110111;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= g << (i - 10);
  return ((data5 << 10) | d) ^ 0b101010000010010;
}

function matrix(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let v = null;
  for (const k of [1, 2, 3, 4]) if (bytes.length <= VERSIONS[k].cap) { v = k; break; }
  if (!v) throw new Error('qr: النص أطول من 78 بايت');
  const V = VERSIONS[v], size = 17 + 4 * v;

  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = V.data * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) dataCw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const pads = [0xec, 0x11]; let pi = 0;
  while (dataCw.length < V.data) dataCw.push(pads[pi++ % 2]);
  const ecc = rsEcc(dataCw, V.ecc);
  const all = dataCw.concat(ecc);

  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const setF = (r, c, val) => { m[r][c] = { t: 'F', v: val }; };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const rr = r + i, cc = c + j; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; const ii = Math.max(0, Math.min(6, i)), jj = Math.max(0, Math.min(6, j)); setF(rr, cc, (i < 0 || j < 0 || i > 6 || j > 6) ? 0 : (ii % 6 === 0 || jj % 6 === 0 || (ii >= 2 && ii <= 4 && jj >= 2 && jj <= 4)) ? 1 : 0); } };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (v >= 2) { const c = size - 7; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) setF(c + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0); }
  setF(size - 8, 8, 1);
  const setR = (r, c) => { m[r][c] = { t: 'R', v: 0 }; };
  for (let i = 0; i <= 8; i++) { if (i !== 6) { setR(8, i); setR(i, 8); } }
  for (let i = 0; i < 8; i++) { setR(8, size - 1 - i); setR(size - 1 - i, 8); }

  let bitIdx = 0; const totalBits = all.length * 8;
  const bitAt = (k) => (all[k >> 3] >> (7 - (k & 7))) & 1;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const cc of [col, col - 1]) {
        if (m[r][cc] !== null) continue;
        let b = bitIdx < totalBits ? bitAt(bitIdx) : 0; bitIdx++;
        if ((r + cc) % 2 === 0) b ^= 1;                 // قناع 0
        m[r][cc] = { t: 'D', v: b };
      }
    }
    upward = !upward;
  }
  if (bitIdx < totalBits) throw new Error('qr: مساحة غير كافية (bitIdx=' + bitIdx + ' < ' + totalBits + ')');

  const fmt = formatBits((V.lvl << 3) | 0);              // مستوى + قناع 0
  const posA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const posB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  for (let i = 0; i < 15; i++) { m[posA[i][0]][posA[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; m[posB[i][0]][posB[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; }

  return m.map(row => row.map(cell => (cell && cell.v) ? 1 : 0));
}


  function draw(container, text, opts) {
    if (!container) return null;
    var o = opts || {}, scale = o.scale || 5, border = o.border == null ? 4 : o.border;
    var mm = matrix(String(text || ''));
    var n = mm.length, w = (n + border * 2) * scale;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = w;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'QR');
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, w);
    ctx.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (mm[r][c]) ctx.fillRect((c + border) * scale, (r + border) * scale, scale, scale);
    while (container.firstChild) container.removeChild(container.firstChild);
    container.appendChild(cv);
    return cv;
  }
  window.dzQR = { matrix: matrix, draw: draw };
})();
