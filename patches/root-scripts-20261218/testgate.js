// 2026-12-16: بوابة بيئة التيست — كوكي موقّع بدل Basic Auth على مستوى السيرفر.
// الهدف: الفحص الآلي (fetch من المتصفح) يعدّي بعد ما يفتح /__gate?k=<token> مرة واحدة.
// أي طلب من غير الكوكي أو بتوكن غلط = 401 بصفحة بسيطة، من غير أي محتوى.
// بيئة التيست بس: الملف ده مبيتبعتش للبرود.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TOKEN_FILE = path.join(__dirname, '.testgate-token');
const COOKIE = 'dzgate';
const MAX_AGE = 365 * 24 * 3600;
const SCOPE = 'diziel-test-gate-v1';
// 2026-12-17: مفتاح جهاز منفصل لبناء التيست من التطبيق — مش .testgate-token ومش بيدّي كوكي.
// المتخزن هاش المفتاح بس، وكل جهاز يتلغي لوحده (scripts/testgate-device.js).
const DEVICES_FILE = path.join(__dirname, '.testgate-devices.json');
const DEVICE_HEADER = 'x-dz-device-key';
const DEVICE_HOST = 'test.diziel.app';

function token() {
  try {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (t) return t;
  } catch (e) {}
  try {
    const t = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(TOKEN_FILE, t + '\n', { mode: 0o600 });
    return t;
  } catch (e) { return ''; }
}

function sig(t) { return crypto.createHmac('sha256', t).update(SCOPE).digest('hex'); }

function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return out;
}

function eq(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  if (!x.length || x.length !== y.length) return false;
  try { return crypto.timingSafeEqual(x, y); } catch (e) { return false; }
}

function wantsHtml(req) {
  return /text\/html/i.test(String(req.headers.accept || '')) || req.headers.accept == null;
}

function sha256(v) { return crypto.createHash('sha256').update(v).digest('hex'); }

// بيقرا المفتاح ويشيله من الطلب فورًا، عشان مفيش كود بعد البوابة يقدر يسجّله
function takeDeviceKey(req) {
  const k = req.headers[DEVICE_HEADER];
  delete req.headers[DEVICE_HEADER];
  const raw = req.rawHeaders;
  if (raw) for (let i = raw.length - 2; i >= 0; i -= 2) if (String(raw[i]).toLowerCase() === DEVICE_HEADER) raw.splice(i, 2);
  return typeof k === 'string' ? k : '';
}

// /api/ بس: لازم المسار الخام والمسار بعد تطبيع السيرفر (new URL) الاتنين تحت /api/
function deviceScope(req) {
  if (String(req.headers.host || '').toLowerCase() !== DEVICE_HOST) return false;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto && proto !== 'https') return false;
  const raw = String(req.url || '').split('?')[0];
  let norm = '';
  try { norm = new URL(String(req.url || ''), 'http://x').pathname; } catch (e) { return false; }
  return raw.startsWith('/api/') && norm.startsWith('/api/') && !/^\/api\/+coord(\/|$)/.test(norm);
}

function deviceAllowed(key) {
  if (!key) return false;
  let list;
  try { list = JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8')); } catch (e) { return false; }
  const h = sha256(key);
  return Object.values(list || {}).some((d) => d && !d.revoked && eq(h, d.hash));
}

function deny(req, res) {
  const p = String(req.url || '/').split('?')[0];
  const isApi = /^\/api(\/|$)/.test(p);
  if (isApi || !wantsHtml(req)) {
    const body = JSON.stringify({ error: 'بيئة التيست محمية — افتح رابط الدخول /__gate?k=… أول', gate: true, need_gate: true });
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(body);
  }
  const html = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>401</title></head>'
    + '<body style="font:16px/1.6 system-ui,sans-serif;padding:48px;color:#222">'
    + '<h1 style="font-size:20px;margin:0 0 12px">401 — الوصول محتاج رابط دخول</h1>'
    + '<p style="margin:0;color:#555">بيئة التيست محمية. افتح رابط الدخول <code>/__gate?k=…</code> مرة واحدة على المتصفح ده.</p>'
    + '</body></html>';
  res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  return res.end(html);
}

// 2026-12-17 (أمر main): سماح مؤقت لعناوين IP محددة على بوابة التيست بس.
// الملف .testgate-allow.json (600) فيه [{ip, exp, note}] — المنتهي بيتشال تلقائيًا عند أول قراءة.
// ممنوع على برود: الملف ده جزء من testgate اللي بيتحمّل في التيست فقط، والشرط بيتقفل لو CODE_ENV=dashboard.
const ALLOW_FILE = path.join(__dirname, '.testgate-allow.json');
function ipAllowed(ip) {
  if (!ip) return false;
  let arr;
  try { arr = JSON.parse(fs.readFileSync(ALLOW_FILE, 'utf8')); } catch (e) { return false; }
  if (!Array.isArray(arr) || !arr.length) return false;
  const now = Date.now();
  const live = arr.filter((x) => x && Number(x.exp || 0) > now);
  if (live.length !== arr.length) { try { fs.writeFileSync(ALLOW_FILE, JSON.stringify(live), { mode: 0o600 }); } catch (e) {} }
  return live.some((x) => String(x.ip || '') === String(ip));
}
function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
}

function check(req, res) {
  const deviceKey = takeDeviceKey(req);
  const T = token();
  if (!T) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('gate token unavailable');
    return true;
  }
  const p = String(req.url || '/').split('?')[0];
  // 2026-12-17 (قرار main): /api/* على التيست مفتوح — البيانات كلها تجريبية (تم التحقق: 0 صف عميل حقيقي)
  if (p.indexOf('/api/') === 0) return false;
  const want = sig(T);
  const okCookie = eq(cookies(req)[COOKIE], want);

  if (p === '/__gate' || p === '/__gate/') {
    let k = '', to = '/';
    try {
      const u = new URL(String(req.url || '/'), 'https://gate.invalid');
      k = u.searchParams.get('k') || '';
      to = u.searchParams.get('to') || '/';
    } catch (e) {}
    if (!eq(k, T)) return deny(req, res);
    if (to.charAt(0) !== '/' || to.charAt(1) === '/') to = '/';
    res.writeHead(302, {
      'Set-Cookie': COOKIE + '=' + want + '; Path=/; Max-Age=' + MAX_AGE + '; HttpOnly; Secure; SameSite=Lax',
      'Location': to,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    res.end();
    return true;
  }

  if (okCookie) return false;
  if (ipAllowed(clientIp(req))) return false;   // 2026-12-17: سماح مؤقت لعنوان متصفح معروف (بينتهي بوقته)
  if (deviceKey && deviceScope(req) && deviceAllowed(deviceKey)) return false;
  return deny(req, res);
}

module.exports = { check, COOKIE, DEVICE_HEADER, DEVICES_FILE, sha256 };
