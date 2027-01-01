// بلاطات خريطة غامقة بالعربي — بروكسي تيست فقط (كاش على الديسك إلزامي)
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { darkenPng } = require('./pngdark.js');   // 2026-12-12: التغميق جوه Node — من غير عملية بايثون لكل بلاطة

const CACHE = path.join(__dirname, 'tilecache', 'dark');
const DARKEN = path.join(__dirname, 'darken.py');
// 2026-12-12: مسار مطلق — PATH داخل عملية التطبيق غير مضمون
const PY = ['/usr/bin/python3', '/usr/local/bin/python3'].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } }) || 'python3';
const UA = 'diziel-test-tileproxy/0.1 (+https://test.diziel.app; test only)';
const RE = /^\/tiles\/dark\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/;
const MINZ = 3, MAXZ = 18;
const MAX_CONCURRENT_UPSTREAM = 4;
const MAX_UPSTREAM_PER_MIN = 240;
const MAX_REQ_PER_MIN_PER_IP = 240;

let inflightUp = 0;
const upStamp = [];
const ipStamp = new Map();
const pending = new Map();

function rateOk(arr, max) {
  const now = Date.now();
  while (arr.length && now - arr[0] > 60000) arr.shift();
  if (arr.length >= max) return false;
  arr.push(now); return true;
}

function tilePath(z, x, y) { return path.join(CACHE, String(z), String(x), y + '.png'); }
function send404(res) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('no tile'); }
function send429(res) { res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' }); res.end('rate limited'); }

function serveFile(res, p, hit) {
  fs.stat(p, (err, st) => {
    if (err) return send404(res);
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': st.size,
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Tile-Cache': hit ? 'HIT' : 'MISS'
    });
    fs.createReadStream(p).pipe(res);
  });
}

function fetchAndDarken(z, x, y, out, done) {
  if (inflightUp >= MAX_CONCURRENT_UPSTREAM) return done(new Error('busy'));
  if (!rateOk(upStamp, MAX_UPSTREAM_PER_MIN)) return done(new Error('upstream-rate'));
  inflightUp++;
  const url = 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png';
  let settled = false;
  const fin = (e) => { if (settled) return; settled = true; inflightUp--; done(e); };
  const req = https.get(url, { headers: { 'User-Agent': UA, 'Accept': 'image/png,*/*' }, timeout: 15000 }, (r) => {
    if (r.statusCode !== 200) { r.resume(); return fin(new Error('upstream-' + r.statusCode)); }
    const chunks = [];
    r.on('data', (c) => chunks.push(c));
    r.on('end', () => {
      const buf = Buffer.concat(chunks);
      const tmpOut = out + '.tmp';
      try {
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(tmpOut, darkenPng(buf));
      } catch (e) { return fin(e); }
      fs.rename(tmpOut, out, (e3) => fin(e3 || null));
    });
  });
  req.on('error', fin);
  req.on('timeout', () => req.destroy(new Error('upstream-timeout')));
}

function tryServe(req, res) {
  const p = String(req.url || '').split('?')[0];
  const m = RE.exec(p);
  if (!m) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return true; }
  const z = +m[1], x = +m[2], y = +m[3];
  const n = Math.pow(2, z);
  if (z < MINZ || z > MAXZ || x >= n || y >= n) { send404(res); return true; }
  const ip = String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '?').split(',')[0].trim();
  let arr = ipStamp.get(ip); if (!arr) { arr = []; ipStamp.set(ip, arr); }
  if (!rateOk(arr, MAX_REQ_PER_MIN_PER_IP)) { send429(res); return true; }
  const file = tilePath(z, x, y);
  fs.stat(file, (err, st) => {
    if (!err && st.size > 0) return serveFile(res, file, true);
    if (pending.has(file)) { pending.get(file).push(res); return; }
    pending.set(file, [res]);
    fetchAndDarken(z, x, y, file, (e) => {
      const waiters = pending.get(file) || [];
      pending.delete(file);
      if (e) {
        console.error('tiledark ' + z + '/' + x + '/' + y + ': ' + (e && (e.message || e.code || e)));
        const code = /upstream-(\d+)/.test(String(e.message)) ? 502 : (/busy|rate/.test(String(e.message)) ? 429 : 502);
        for (const w of waiters) { try { w.writeHead(code, { 'Content-Type': 'text/plain' }); w.end('tile error'); } catch (_) {} }
        return;
      }
      for (const w of waiters) serveFile(w, file, false);
    });
  });
  return true;
}

module.exports = { tryServe, render: fetchAndDarken, tilePath, CACHE };

if (require.main === module && process.argv[2] === 'render') {
  const list = process.argv.slice(3);
  let i = 0;
  const step = () => {
    if (i >= list.length) return process.exit(0);
    const t = list[i++].split('/').map(Number);
    const out = tilePath(t[0], t[1], t[2]);
    const t0 = Date.now();
    fetchAndDarken(t[0], t[1], t[2], out, (e) => {
      let sz = 0; try { sz = fs.statSync(out).size; } catch (_) {}
      console.log(list[i - 1], e ? 'ERR ' + e.message : 'OK ' + sz + 'b', (Date.now() - t0) + 'ms');
      step();
    });
  };
  step();
} else if (require.main === module) {
  const port = +(process.argv[2] || 8799);
  http.createServer((req, res) => { if (!tryServe(req, res)) { res.writeHead(404); res.end('only /tiles/dark/'); } })
    .listen(port, '127.0.0.1', () => console.log('tiledark on', port, 'cache', CACHE));
}
