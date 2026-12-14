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
const mb = (n, L) => (Number(n || 0) / 1048576).toFixed(1) + (L === 'ar' ? ' ميجا' : ' MB');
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

const TXT = {
  en: { title: 'Download Diziel apps', desc: 'Download the latest Diziel apps for client, driver and staff — direct APK, no sign-in needed.',
        h1: 'Download Diziel apps', lead: 'The latest build of each app, straight as an APK. No sign-in needed.',
        latest: 'Latest version', build: 'build', built: 'Built', size: 'Size', dl: 'Download APK',
        prev: 'Previous versions', none: 'No build uploaded yet for this app.', site: 'Website', toggle: 'العربية',
        footer: 'APK is for Android devices only. If your phone refuses to install it, allow "Install from unknown sources" in the device settings.',
        apps: { client: ['Client app', 'Book a move, track the shipment, and get the delivery proof on your phone.'],
                partner: ['Driver & partner app', 'Take trips, log loading and delivery, and upload the proof.'],
                staff: ['Staff app', 'Operations, review and approval screens for the Diziel team.'] } },
  ar: { title: 'تحميل تطبيقات ديزل', desc: 'حمّل تطبيقات ديزل للعميل والسائق والموظفين — آخر إصدار APK مباشرة بدون تسجيل دخول.',
        h1: 'تحميل تطبيقات ديزل', lead: 'آخر إصدار من كل تطبيق، مباشرة بصيغة APK. التحميل مفتوح بدون تسجيل دخول.',
        latest: 'آخر إصدار', build: 'بناء', built: 'تاريخ البناء', size: 'الحجم', dl: 'تحميل APK',
        prev: 'الإصدارات السابقة', none: 'لسه مفيش نسخة مرفوعة للتطبيق ده.', site: 'الموقع', toggle: 'English',
        footer: 'ملف APK لأجهزة أندرويد فقط. لو التطبيق مش بيقبل التثبيت، اسمح بـ«التثبيت من مصادر غير معروفة» من إعدادات الجهاز.',
        apps: { client: ['تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'],
                partner: ['تطبيق السائق والشريك', 'استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات.'],
                staff: ['تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'] } },
};

function page(lang, req) {
  const P = require('./pubs');
  const L = P.LANGS.includes(lang) ? lang : 'en';
  const T = TXT[L];
  const R = registry();
  const card = (a) => {
    const v = a.latest;
    const nm = (T.apps[a.key] || [a.name, a.blurb])[0];
    const bl = (T.apps[a.key] || [a.name, a.blurb])[1];
    return '<section class="card"><div class="hd"><img src="' + a.icon + '" alt="" width="56" height="56" loading="lazy">' +
      '<div><h2>' + esc(nm) + '</h2><p class="blurb">' + esc(bl) + '</p></div></div>' +
      (v
        ? '<dl class="facts"><div><dt>' + T.latest + '</dt><dd>' + esc(v.version) + (v.build_number ? ' <span class="muted">(' + T.build + ' ' + esc(v.build_number) + ')</span>' : '') + '</dd></div>' +
          '<div><dt>' + T.built + '</dt><dd>' + esc(day(v.built_at)) + '</dd></div>' +
          '<div><dt>' + T.size + '</dt><dd>' + esc(mb(v.size_bytes, L)) + '</dd></div></dl>' +
          '<a class="btn" href="' + esc(v.url) + '" download>' + T.dl + '</a>' +
          (v.notes ? '<p class="note">' + esc(v.notes) + '</p>' : '') +
          (a.previous.length ? '<details class="prev"><summary>' + T.prev + ' (' + a.previous.length + ')</summary><ul>' +
            a.previous.map((x) => '<li><a href="' + esc(x.url) + '" download>' + esc(x.version) + (x.build_number ? ' (' + T.build + ' ' + esc(x.build_number) + ')' : '') + '</a><span class="muted"> · ' + esc(day(x.built_at)) + ' · ' + esc(mb(x.size_bytes, L)) + '</span></li>').join('') +
            '</ul></details>' : '')
        : '<p class="empty">' + T.none + '</p>') + '</section>';
  };
  return P.shell({
    lang: L, req: req || { url: '/download' }, title: T.title + ' | Diziel - ديزل', desc: T.desc,
    css: P.BASE_CSS,
    siteLabel: T.site, toggleLabel: T.toggle,
    body: '<h1>' + T.h1 + '</h1><p class="lead">' + T.lead + '</p>' + R.apps.map(card).join(''),
    footer: T.footer,
  });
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

// 2026-12-15: رفع ملف التطبيق — مسار واحد للجلسة (أدمن/مالك) ولمفتاح الـAPI.
// يقبل apk و aab (المعامل ext)، وسقف 200 ميجا، والملف بيتخزن تحت مجلد التطبيق.
const MAX_UPLOAD = 200 * 1024 * 1024;
async function uploadFile({ req, actor }) {
  const q = new URL(req.url, 'http://x').searchParams;
  const key = String(q.get('key') || '').trim();
  if (!APPS.some((a) => a[0] === key)) throw Object.assign(new Error('key غير معروف — اختار: ' + APPS.map(a => a[0]).join('، ')), { status: 400 });
  const version = String(q.get('version') || '').trim().slice(0, 40);
  if (!version) throw Object.assign(new Error('version مطلوب'), { status: 400 });
  const ext = String(q.get('ext') || q.get('type') || 'apk').toLowerCase() === 'aab' ? 'aab' : 'apk';
  const dir = path.join(ROOT, key); fs.mkdirSync(dir, { recursive: true });
  const fname = key + '-' + version.replace(/[^0-9A-Za-z._-]/g, '_') + (q.get('build') ? '+' + String(q.get('build')).replace(/[^0-9]/g, '') : '') + '.' + ext;
  const dest = path.join(dir, fname);
  const r = await readRawToFile(req, dest, MAX_UPLOAD);
  return insertRow({ app_key: key, version, build_number: q.get('build'), file_path: '/download/apk/' + key + '/' + fname, size_bytes: r.size, sha256: r.sha256, notes: (q.get('notes') || null), ext }, actor || '');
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
    return send(res, 200, await uploadFile({ req, actor: (u && u.username) || '' })), true;
  }
  if (false) {
    const q = new URL(req.url, 'http://x').searchParams;
    const key = String(q.get('key') || '');
    const version = '';
    const dir = '';
    const fname = '';
    const dest = '';
    const r = { size: 0, sha256: '' };
    return send(res, 200, insertRow({ app_key: key, version, build_number: q.get('build'), file_path: '/download/apk/' + key + '/' + fname, size_bytes: r.size, sha256: r.sha256, notes: q.get('notes') || null }, u.username));
  }
  throw Object.assign(new Error('مسار غير معروف'), { status: 404 });
}

module.exports = { ensure, registry, page, adminRoute, uploadFile, MAX_UPLOAD, ROOT, APPS };
