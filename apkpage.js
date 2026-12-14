'use strict';
// صفحة تحميل تطبيقات ديزل (APK) — 2026-12-14 (طلب محمد عبر Main)
// الجدول app_builds هو مصدر الحقيقة للصفحة، مش قراءة الفولدر. الملفات في public/download/apk/<app_key>/ ومستثناة من جيت.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('./db');

const PUB = path.join(__dirname, 'public');
const ROOT = path.join(PUB, 'download', 'apk');
const APPS = [
  ['client', 'تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'],
  ['partner', 'تطبيق السائق والشريك', 'استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات.'],
  ['staff', 'تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'],
];
const ADMIN_ROLES = ['admin', 'executive'];
let ready = false;

function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS app_builds (id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, build_number INTEGER, file_path TEXT NOT NULL, size_bytes INTEGER, sha256 TEXT, built_at TEXT, notes TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0)");
  D.db.exec('CREATE INDEX IF NOT EXISTS idx_app_builds_key ON app_builds(app_key, id DESC)');
  ready = true;
}
const all = (key) => { ensure(); return D.db.prepare('SELECT * FROM app_builds WHERE app_key=? AND COALESCE(is_test,0)=0 ORDER BY id DESC').all(String(key)); };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mb = (n) => (Number(n || 0) / 1048576).toFixed(1) + ' ميجا';
const day = (s) => { const t = String(s || '').slice(0, 10); return t || '—'; };

function registry() {
  ensure();
  const out = APPS.map(([key, name, blurb]) => {
    const rows = all(key);
    const one = (r) => ({ version: r.version, build_number: r.build_number, size_bytes: r.size_bytes, sha256: r.sha256, built_at: r.built_at, notes: r.notes, url: r.file_path, name: r.name });
    return { key, name, blurb, icon: '/app/' + key + '/icons/Icon-192.png', latest: rows[0] ? one(rows[0]) : null, previous: rows.slice(1).map(one) };
  });
  return { apps: out, count: out.reduce((n, a) => n + (a.latest ? 1 + a.previous.length : 0), 0) };
}

function page() {
  const R = registry();
  const card = (a) => {
    const L = a.latest;
    return '<section class="card">' +
      '<div class="hd"><img src="' + a.icon + '" alt="" width="56" height="56" loading="lazy">' +
      '<div><h2>' + esc(a.name) + '</h2><p class="blurb">' + esc(a.blurb) + '</p></div></div>' +
      (L
        ? '<dl class="facts"><div><dt>آخر إصدار</dt><dd>' + esc(L.version) + (L.build_number ? ' <span class="muted">(بناء ' + esc(L.build_number) + ')</span>' : '') + '</dd></div>' +
          '<div><dt>تاريخ البناء</dt><dd>' + esc(day(L.built_at)) + '</dd></div>' +
          '<div><dt>الحجم</dt><dd>' + esc(mb(L.size_bytes)) + '</dd></div></dl>' +
          '<a class="btn" href="' + esc(L.url) + '" download>تحميل APK</a>' +
          (L.notes ? '<p class="note">' + esc(L.notes) + '</p>' : '') +
          (a.previous.length ? '<details class="prev"><summary>الإصدارات السابقة (' + a.previous.length + ')</summary><ul>' +
            a.previous.map((p) => '<li><a href="' + esc(p.url) + '" download>' + esc(p.version) + (p.build_number ? ' (بناء ' + esc(p.build_number) + ')' : '') + '</a><span class="muted"> · ' + esc(day(p.built_at)) + ' · ' + esc(mb(p.size_bytes)) + '</span></li>').join('') +
            '</ul></details>' : '')
        : '<p class="empty">لسه مفيش نسخة مرفوعة للتطبيق ده.</p>') +
      '</section>';
  };
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>تحميل تطبيقات ديزل | Diziel - ديزل</title>' +
    '<meta name="description" content="حمّل تطبيقات ديزل للعميل والسائق والموظفين — آخر إصدار APK مباشرة بدون تسجيل دخول.">' +
    '<style>:root{--ink:#15181a;--muted:#5a6166;--rule:#e3e2dc;--panel:#faf8f2;--accent:#9a6f14;--link:#0f4f47}' +
    '*{box-sizing:border-box}body{margin:0;background:#fff;color:var(--ink);font-family:"Noto Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;font-size:17px;line-height:1.85}' +
    '.wrap{max-width:900px;margin:0 auto;padding:28px 20px 72px}.top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:18px;border-bottom:1px solid var(--rule)}' +
    '.brand{font-size:20px;font-weight:700}.brand span{color:var(--accent)}h1{font-size:30px;line-height:1.35;margin:30px 0 4px}.lead{color:var(--muted);margin:0 0 26px;font-size:16px}' +
    '.card{border:1px solid var(--rule);border-radius:16px;padding:20px 22px;margin:0 0 18px;background:#fff}' +
    '.hd{display:flex;gap:14px;align-items:flex-start}.hd img{border-radius:14px;flex:none}.hd h2{margin:0;font-size:20px}.blurb{margin:2px 0 0;color:var(--muted);font-size:14.5px}' +
    'dl.facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 18px;background:var(--panel);border:1px solid var(--rule);border-radius:14px;padding:14px 18px;margin:14px 0}' +
    'dl.facts div{margin:0}dl.facts dt{color:var(--muted);font-size:13px;margin:0}dl.facts dd{margin:0;font-size:16px;font-weight:600}' +
    '.btn{display:inline-block;background:var(--link);color:#fff;text-decoration:none;border-radius:12px;padding:12px 26px;font-weight:700}' +
    '.btn:hover{background:#0b3d37}.muted{color:var(--muted);font-weight:400}.note{color:var(--muted);font-size:14px;margin:10px 0 0}' +
    '.prev{margin:14px 0 0;border-top:1px solid var(--rule);padding-top:12px}.prev summary{cursor:pointer;color:var(--link);font-size:15px;font-weight:600}' +
    '.prev ul{list-style:none;margin:10px 0 0;padding:0}.prev li{padding:6px 0;font-size:15px}.prev a{color:var(--ink)}.empty{color:var(--muted);margin:14px 0 0}' +
    'footer{margin-top:30px;color:var(--muted);font-size:13.5px;border-top:1px solid var(--rule);padding-top:14px}' +
    '@media(max-width:560px){dl.facts{grid-template-columns:1fr 1fr}}</style></head><body><div class="wrap">' +
    '<div class="top"><div class="brand">ديزل <span>Diziel</span></div><a class="lang" href="/">الموقع</a></div>' +
    '<h1>تحميل تطبيقات ديزل</h1>' +
    '<p class="lead">آخر إصدار من كل تطبيق، مباشرة بصيغة APK. التحميل مفتوح بدون تسجيل دخول.</p>' +
    R.apps.map(card).join('') +
    '<footer>ملف APK لأجهزة أندرويد فقط. لو التطبيق مش بيقبل التثبيت، اسمح بـ«التثبيت من مصادر غير معروفة» من إعدادات الجهاز.</footer>' +
    '</div></body></html>';
}

function readRawToFile(req, dest, limit) {
  return new Promise((resolve, reject) => {
    let n = 0; const h = crypto.createHash('sha256');
    const ws = fs.createWriteStream(dest);
    let done = false;
    const fail = (e) => { if (done) return; done = true; try { ws.destroy(); } catch (x) {} try { fs.unlinkSync(dest); } catch (x) {} reject(e); };
    req.on('data', (c) => { n += c.length; if (n > limit) return fail(Object.assign(new Error('حجم الملف أكبر من المسموح'), { status: 413 })); h.update(c); if (!ws.write(c)) { req.pause(); ws.once('drain', () => req.resume()); } });
    req.on('end', () => { if (done) return; ws.end(() => { done = true; resolve({ size: n, sha256: h.digest('hex') }); }); });
    req.on('error', fail);
    ws.on('error', fail);
  });
}

function insertRow(b, user) {
  ensure();
  const key = String(b.app_key || '').trim();
  if (!APPS.some((a) => a[0] === key)) throw Object.assign(new Error('app_key غير معروف'), { status: 400 });
  const version = String(b.version || '').trim().slice(0, 40);
  if (!version) throw Object.assign(new Error('version مطلوب'), { status: 400 });
  const name = (APPS.find((a) => a[0] === key) || [])[1] || key;
  const now = new Date().toISOString();
  const info = D.db.prepare('INSERT INTO app_builds (app_key,name,version,build_number,file_path,size_bytes,sha256,built_at,notes,created_at,created_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,0)')
    .run(key, name, version, b.build_number ? Number(b.build_number) : null, b.file_path, b.size_bytes || null, b.sha256 || null, b.built_at || now, b.notes || null, now, user || '');
  try { D.audit(user || '', 'app_build_add', 'app_builds', key + ':' + version, { file: b.file_path, size: b.size_bytes, sha256: b.sha256 }); } catch (e) {}
  return { ok: true, id: info.lastInsertRowid, app_key: key, version };
}

async function adminRoute({ req, res, p, u, send, readBody, method }) {
  if (!u || !ADMIN_ROLES.includes(String(u.role || ''))) throw Object.assign(new Error('الرفع والتسجيل للأدمن والمالك بس'), { status: 403 });
  if (method === 'POST' && p[1] === 'register') {
    const b = await readBody(req, 64 * 1024);
    const rel = String(b.file_path || '').replace(/^\/+/, '');
    const abs = path.join(PUB, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs)) throw Object.assign(new Error('الملف مش موجود في فولدر التطبيقات'), { status: 400 });
    const buf = fs.readFileSync(abs);
    return send(res, 200, insertRow(Object.assign({}, b, { file_path: '/download/apk/' + path.relative(ROOT, abs).split(path.sep).join('/'), size_bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') }), u.username));
  }
  if (method === 'POST' && p[1] === 'file') {
    const q = new URL(req.url, 'http://x').searchParams;
    const key = String(q.get('key') || '');
    if (!APPS.some((a) => a[0] === key)) throw Object.assign(new Error('key غير معروف'), { status: 400 });
    const version = String(q.get('version') || '').trim().slice(0, 40);
    if (!version) throw Object.assign(new Error('version مطلوب'), { status: 400 });
    const dir = path.join(ROOT, key); fs.mkdirSync(dir, { recursive: true });
    const fname = key + '-' + version.replace(/[^0-9A-Za-z._-]/g, '_') + (q.get('build') ? '+' + String(q.get('build')).replace(/[^0-9]/g, '') : '') + '.apk';
    const dest = path.join(dir, fname);
    const r = await readRawToFile(req, dest, 200 * 1024 * 1024);
    return send(res, 200, insertRow({ app_key: key, version, build_number: q.get('build'), file_path: '/download/apk/' + key + '/' + fname, size_bytes: r.size, sha256: r.sha256, notes: q.get('notes') || null }, u.username));
  }
  throw Object.assign(new Error('مسار غير معروف'), { status: 404 });
}

module.exports = { ensure, registry, page, adminRoute, ROOT, APPS };
