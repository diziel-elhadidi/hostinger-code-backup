'use strict';
// صفحة تحميل تطبيقات ديزل (APK) — 2026-12-14 (طلب محمد عبر Main)
// الجدول app_builds هو مصدر الحقيقة للصفحة، مش قراءة الفولدر. الملفات في public/download/apk/<app_key>/ ومستثناة من جيت.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('./db');
// 2026-12-15: مولّد QR محلي (MIT) — الكود بيتولّد من نفس لينك التحميل، مفيش صورة من موقع تاني
const QRLIB = require('./vendor/qrcode');
const ORIGIN = 'https://dashboard.diziel.app';

const PUB = path.join(__dirname, 'public');
const ROOT = path.join(PUB, 'download', 'apk');
const APPS = [
  ['client', 'تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'],
  ['partner', 'تطبيق التشغيل (السواق والشريك)', 'تطبيق واحد للسواق والشريك: استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات، وتابع عربياتك ومستحقاتك.'],
  ['staff', 'تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'],
];   // 2026-12-15 (قرار محمد): مفيش تطبيق سواق منفصل — السواق جوه تطبيق الشريك/التشغيل
// 2026-12-28 (تحقق حي بأمر — الصفحات التلاتة رجّعت 200 و«Diziel Co.» مطوّرها):
// التلات تطبيقات منشورة للعامة على Google Play: العميل، الموظفين، ومؤدي الخدمة.
// الزرار بيتبع الحقيقة دي مش افتراض قديم — ولو اتشال تطبيق من المتجر، السطر ده بيتغيّر معاه.
const PLAY = {
  client: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.client' },
  staff: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.staff' },
  partner: { on: true, url: 'https://play.google.com/store/apps/details?id=app.diziel.partner' },
};
// نسخة منشورة على موقع الشركة، متحقق منها بأمر: 200 + content-type: application/vnd.android.package-archive
// بتتعرض بس لما مفيش سجل بناء على السيرفر — عشان مفيش زرار بيودّي لصفحة HTML.
const FALLBACK = {
  client: 'https://diziel.com/download/diziel-client.apk',
  partner: 'https://diziel.com/download/diziel-partner.apk',
  staff: 'https://diziel.com/download/diziel-staff.apk',
};
const ADMIN_ROLES = ['admin', 'executive'];
let ready = false;

function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS app_builds (id INTEGER PRIMARY KEY AUTOINCREMENT, app_key TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, build_number INTEGER, file_path TEXT NOT NULL, size_bytes INTEGER, sha256 TEXT, built_at TEXT, notes TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0)");
  D.db.exec('CREATE INDEX IF NOT EXISTS idx_app_builds_key ON app_builds(app_key, id DESC)');
  ready = true;
}
const all = (key) => { ensure(); return D.db.prepare('SELECT * FROM app_builds WHERE app_key=? AND CAST(COALESCE(is_test,0) AS REAL)=0 ORDER BY id DESC').all(String(key)); };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mb = (n, L) => (Number(n || 0) / 1048576).toFixed(1) + (L === 'ar' ? ' ميجا' : ' MB');
const day = (s) => { const t = String(s || '').slice(0, 10); return t || '—'; };
const fullOf = (rel) => path.join(PUB, String(rel || '').replace(/^\/+/, ''));

// ---------- QR: بيتولّد من نفس لينك التحميل، SVG جوّه الصفحة ----------
// فشل التوليد ما يكسرش الصفحة: بترجع فاضي والكارت بيتعرض بزرار التحميل بس.
function qrSvg(text, px) {
  try {
    const q = QRLIB(0, 'M');
    q.addData(String(text));
    q.make();
    const n = q.getModuleCount();
    const m = 4;
    const total = n + m * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
      }
    }
    const size = px || 124;
    return '<svg class="qr" viewBox="0 0 ' + total + ' ' + total + '" width="' + size + '" height="' + size + '" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="' + total + '" height="' + total + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  } catch (e) { return ''; }
}

// ---------- 2026-12-15 (قرار محمد): الملف على الديسك هو مصدر الحقيقة ----------
// مفيش زرار لملف مش موجود. الحجم والـSHA لازم يطابقوا الجدول، وإلا النسخة «مش متاحة حاليًا».
const _shaCache = new Map();
function sha256Of(full) {
  let st; try { st = fs.statSync(full); } catch (e) { return null; }
  const key = full + '|' + st.size + '|' + st.mtimeMs;
  if (_shaCache.has(key)) return _shaCache.get(key);
  let h = null;
  try {
    const hh = crypto.createHash('sha256'); const fd = fs.openSync(full, 'r'); const buf = Buffer.alloc(1 << 20);
    for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (!n) break; hh.update(buf.slice(0, n)); }
    fs.closeSync(fd); h = hh.digest('hex');
  } catch (e) { h = null; }
  if (h) { _shaCache.set(key, h); if (_shaCache.size > 40) _shaCache.clear(); }
  return h;
}
function diskState(r) {
  if (!r) return { ok: false, why: 'no_build' };
  let full = fullOf(r.file_path);
  if (!full.startsWith(PUB)) return { ok: false, why: 'bad_path' };
  // 2026-12-16: الملفات القديمة اسمها فيه '+' قبل رقم البيلد. السجل بقى بـ'-'، وده بيرجّع
  // الملف القديم يتحسب موجود (alias) بدل ما الصفحة تخفي زرار التحميل.
  if (!fs.existsSync(full)) { const alt = full.replace(/-(\d+)\.(apk|aab)$/, '+$1.$2'); if (alt !== full && fs.existsSync(alt)) full = alt; }
  if (!fs.existsSync(full)) return { ok: false, why: 'missing' };
  const st = fs.statSync(full);
  if (r.size_bytes && +r.size_bytes !== st.size) return { ok: false, why: 'size_mismatch', disk_size: st.size, want_size: +r.size_bytes };
  if (r.sha256) { const h = sha256Of(full); if (!h || h !== String(r.sha256).toLowerCase()) return { ok: false, why: 'sha_mismatch', disk_sha: h, want_sha: r.sha256 }; }
  return { ok: true, size: st.size, sha: (r.sha256 || '').toLowerCase() || null, url: '/' + String(r.file_path).replace(/^\/+/, '') };
}

// ---------- أيقونة التطبيق: بتتستخرج من الـAPK نفسه (أعلى كثافة) ----------
const { execFileSync } = require('node:child_process');
function extractIcon(apk, dest) {
  // 2026-12-15: موارد الأندرويد في البناء ده مشفّرة الأسماء (res/o-.png)، فمفيش ic_launcher بالاسم.
  // القاعدة: أكبر صورة مربعة ≥ ٩٦px جوه res/ (اللانشر في xxxhdpi = 192×192)، ونستبعد .9.png وأصول الحزم (flutter_assets).
  try {
    const list = execFileSync('unzip', ['-Z1', apk], { maxBuffer: 64 * 1024 * 1024 }).toString().split('\n').map(x => x.trim()).filter(Boolean);
    const cands = list.filter(x => /^res\/.+\.png$/i.test(x) && !/\.9\.png$/i.test(x));
    const sized = [];
    for (const name of cands) {
      let buf;
      try { buf = execFileSync('unzip', ['-p', apk, name], { maxBuffer: 8 * 1024 * 1024 }); } catch (e) { continue; }
      if (!buf || buf.length < 24) continue;
      if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) continue;
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      if (w !== h || w < 96) continue;
      sized.push({ name, w, bytes: buf.length, buf });
    }
    if (!sized.length) return false;
    sized.sort((a, b) => b.w - a.w || b.bytes - a.bytes);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, sized[0].buf, { mode: 0o644 });
    return true;
  } catch (e) { return false; }
}
function iconFor(key, r) {
  const dest = path.join(ROOT, key, 'icon.png');
  const rel = '/download/apk/' + key + '/icon.png';
  const full = r ? fullOf(r.file_path) : null;
  try {
    if (fs.existsSync(dest) && (!full || !fs.existsSync(full) || fs.statSync(dest).mtimeMs >= fs.statSync(full).mtimeMs)) return rel;
  } catch (e) {}
  if (full && fs.existsSync(full)) extractIcon(full, dest);
  return fs.existsSync(dest) ? rel : null;
}

function registry() {
  ensure();
  const out = APPS.map(([key, name, blurb]) => {
    const rows = all(key);
    const one = (r) => { const st = diskState(r); return { id: r.id, version: r.version, build_number: r.build_number, size_bytes: st.ok ? st.size : r.size_bytes, sha256: st.ok ? st.sha : null, built_at: r.built_at, notes: r.notes, url: st.ok ? st.url : null, available: !!st.ok, why: st.ok ? null : st.why, name: r.name }; };
    const latestRow = rows[0] || null;
    return { key, name, blurb, icon: iconFor(key, latestRow), latest: latestRow ? one(latestRow) : null, previous: rows.slice(1).map(one).filter(x => x.available), play: PLAY[key] || { on: false, url: '' }, fallback: FALLBACK[key] || null };
  });
  return { apps: out, count: out.reduce((n, a) => n + (a.latest && a.latest.available ? 1 : 0) + a.previous.length, 0) };
}

const TXT = {
  ar: { title: 'تحميل تطبيقات ديزل', desc: 'حمّل تطبيقات ديزل للعميل والسائق والشريك والموظفين — آخر نسخة APK مباشرة بدون تسجيل دخول.',
    h1: 'تحميل تطبيقات ديزل', lead: 'آخر نسخة من كل تطبيق، مباشرة بصيغة APK. التحميل مفتوح بدون تسجيل دخول.',
    latest: 'آخر نسخة', build: 'بناء', built: 'تاريخ البناء', size: 'الحجم', dl: 'تحميل APK', sha: 'بصمة الملف (SHA-256)',
    prev: 'النسخ السابقة', none: 'قريب', noneSub: 'التطبيق ده لسه مش منشور — مش هتلاقي زرار تحميل وهمي هنا.',
    gone: 'النسخة المرفوعة على الموقع مش متاحة حاليًا', goneSub: 'الملف مش مطابق للسجل على السيرفر، فمش بنعرض ملف بيودّي لصفحة مش موجودة. النسخة الرسمية على Google Play.',
    playOff: 'ليس على Google Play بعد — والتحميل من هنا مباشر.', playOn: 'متاح على Google Play', fallbackDl: 'تحميل النسخة المنشورة (APK)', fallbackNoteNoStore: 'التطبيق ده لسه مش على جوجل بلاي — النسخة المتاحة على الموقع هي 0.3.0 وهنحدّثها أول ما يتنشر.', fallbackNote: 'النسخة المرفوعة على الموقع هي 0.3.0 — أحدث نسخة بتيجي من جوجل بلاي أول ما تتنشر.', qrCap: 'صوّر الكود من تليفونك — ينزّل على طول',
    site: 'الموقع', toggle: 'English',
    footer: 'ملفات APK لأجهزة أندرويد فقط. وإن لم يفتح التطبيق فتأكد من السماح بالتثبيت من مصادر خارج المتجر.',
    apps: { client: ['تطبيق العميل', 'اطلب نقل، تابع الشحنة، واستلم إثبات التسليم من موبايلك.'], partner: ['تطبيق التشغيل (السواق والشريك)', 'تطبيق واحد للسواق والشريك: استلم النقلات، سجّل التحميل والتسليم، وارفع الإثبات، وتابع عربياتك ومستحقاتك.'], staff: ['تطبيق الموظفين', 'شاشات التشغيل والمراجعة والموافقات لفريق ديزل.'] } },
  en: { title: 'Download Diziel apps', desc: 'Download the latest Diziel apps for client, driver, partner and staff — direct APK, no sign-in needed.',
    h1: 'Download Diziel apps', lead: 'The latest build of each app, straight as an APK. No sign-in needed.',
    latest: 'Latest version', build: 'build', built: 'Built', size: 'Size', dl: 'Download APK', sha: 'File fingerprint (SHA-256)',
    prev: 'Previous versions', none: 'Coming soon', noneSub: 'This app is not published yet — no fake download button here.',
    gone: 'The build uploaded to the website is not available right now', goneSub: 'The file does not match the server record, so we do not show a file that leads nowhere. The official build is on Google Play.',
    playOff: 'Not on Google Play yet — direct download only.', playOn: 'Available on Google Play', fallbackDl: 'Download the published build (APK)', fallbackNoteNoStore: 'This app is not on Google Play yet — the build on the website is 0.3.0 and will be updated once it is published.', fallbackNote: 'The build on the website is 0.3.0 — newer builds come from Google Play once published.', qrCap: 'Scan with your phone to install',
    site: 'Website', toggle: 'العربية',
    footer: 'APK is for Android devices only. If the app will not open, make sure you allowed installing from sources other than the store.',
    apps: { client: ['Client app', 'Book a move, track the shipment, and get the delivery proof on your phone.'], partner: ['Operations app (driver & partner)', 'One app for drivers and partners: take trips, log loading and delivery, upload the proof, and follow your trucks and dues.'], staff: ['Staff app', 'Operations, review and approval screens for the Diziel team.'] } },
};

function page(lang, req) {
  const P = require('./pubs');
  const L = P.LANGS.includes(lang) ? lang : 'ar';
  const T = TXT[L];
  const R = registry();
  const card = (a) => {
    const nm = (T.apps[a.key] || [a.name, a.blurb])[0];
    const bl = (T.apps[a.key] || [a.name, a.blurb])[1];
    const v = a.latest;
    // 2026-12-18: الأيقونة بتتعرض بس لو الملف موجود فعلًا على الديسك — أيقونة مكسورة أسوأ من حرف بديل
    const iconOk = a.icon && fs.existsSync(fullOf(a.icon));
    const iconBox = iconOk ? '<img src="' + esc(a.icon) + '?v=' + encodeURIComponent(String(v && v.built_at || '')) + '" alt="" width="56" height="56" loading="lazy">' : '<div class="noicon">' + esc(String(nm).replace(/^تطبيق\s*/, '').slice(0, 2)) + '</div>';
    const qrs = v && v.available && v.url ? qrSvg(ORIGIN + v.url) : '';
    // 2026-12-18: المتجر أولًا لما يكون فيه، وبعده الملف المرفوع، وبعده النسخة المنشورة على موقع الشركة.
    // مفيش زرار بيظهر لملف مش موجود — عشان ما نودّيش الزائر لصفحة HTML بدل ملف.
    const storeBtn = (a.play && a.play.on && a.play.url) ? '<a class="btn" href="' + esc(a.play.url) + '" target="_blank" rel="noopener">' + T.playOn + '</a>' : '';
    const apkHref = v && v.available ? v.url : (a.fallback || '');
    const apkBtn = apkHref ? '<a class="btn' + (storeBtn ? ' ghost' : '') + '" href="' + esc(apkHref) + '" download>' + (v && v.available ? T.dl : T.fallbackDl) + '</a>' : '';
    let body;
    if (!v && !apkHref && !storeBtn) {
      body = '<p class="soon"><b>' + T.none + '</b> <span class="muted">' + esc(T.noneSub) + '</span></p>';
    } else if (!v) {
      body = '<p class="muted">' + esc((a.play && a.play.on) ? T.fallbackNote : T.fallbackNoteNoStore) + '</p><div class="dlrow"><div class="dlcol">' + storeBtn + (storeBtn && apkBtn ? ' ' : '') + apkBtn + '</div></div>';
    } else if (!v.available) {
      body = '<p class="soon"><b>' + T.gone + '</b> <span class="muted">' + esc(T.goneSub) + '</span></p>' +
        ((storeBtn || apkBtn) ? '<div class="dlrow"><div class="dlcol">' + storeBtn + (storeBtn && apkBtn ? ' ' : '') + apkBtn + '</div></div>' : '');
    } else {
      body = '<dl class="facts">' +
        '<div><dt>' + T.latest + '</dt><dd>' + esc(v.version) + (v.build_number ? ' <span class="muted">(' + T.build + ' ' + esc(v.build_number) + ')</span>' : '') + '</dd></div>' +
        '<div><dt>' + T.built + '</dt><dd>' + esc(day(v.built_at)) + '</dd></div>' +
        '<div><dt>' + T.size + '</dt><dd>' + esc(mb(v.size_bytes, L)) + '</dd></div></dl>' +
        '<div class="dlrow"><div class="dlcol">' + (storeBtn || apkBtn) + (storeBtn && apkBtn ? ' ' : '') + (storeBtn ? apkBtn : '') + (!storeBtn && !apkBtn ? '<p class="store">' + T.playOff + '</p>' : '') + '</div>' +
        (qrs ? '<div class="qrbox">' + qrs + '<p class="qrcap">' + esc(T.qrCap) + '</p></div>' : '') + '</div>' +
        (v.sha256 ? '<p class="sha"><span>' + T.sha + '</span> <code dir="ltr" title="' + esc(v.sha256) + '">' + esc(v.sha256.slice(0, 16)) + '…</code></p>' : '') +
        (a.previous.length ? '<details class="prev"><summary>' + T.prev + ' (' + a.previous.length + ')</summary><ul>' +
          a.previous.map((x) => '<li><a href="' + esc(x.url) + '" download>' + esc(x.version) + (x.build_number ? ' (' + T.build + ' ' + esc(x.build_number) + ')' : '') + '</a><span class="muted"> · ' + esc(day(x.built_at)) + ' · ' + esc(mb(x.size_bytes, L)) + '</span></li>').join('') +
          '</ul></details>' : '');
    }
    return '<section class="card"><div class="hd">' + iconBox + '<div><h2>' + esc(nm) + '</h2><p class="blurb">' + esc(bl) + '</p></div></div>' + body + '</section>';
  };
  return P.shell({
    lang: L, req: req || { url: '/download' }, title: T.title + ' | Diziel - ديزل', desc: T.desc,
    css: P.BASE_CSS + '.dlrow{display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:14px}.dlcol{min-width:0}.qrbox{display:flex;flex-direction:column;align-items:center;gap:6px;flex:none}.qr{display:block;border:1px solid var(--rule);border-radius:12px;padding:8px;background:#fff}.qrcap{margin:0;font-size:12.5px;color:var(--muted);max-width:150px;text-align:center;line-height:1.5}@media(max-width:560px){.dlrow{justify-content:center}.dlcol{text-align:center}}' + '.noicon{width:56px;height:56px;border-radius:14px;background:#123a4d;color:#fff;display:flex;align-items:center;justify-content:center;font:700 18px system-ui;flex:0 0 auto}.soon{margin:10px 0 0}.store{margin:8px 0 0;font-size:13px;color:#8a5a00}.sha{margin:8px 0 0;font-size:12px;color:#5b6b7c}.sha code{background:#f2f6fb;padding:2px 6px;border-radius:6px}',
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
  const fname = key + '-' + version.replace(/[^0-9A-Za-z._-]/g, '_') + (q.get('build') ? '-' + String(q.get('build')).replace(/[^0-9]/g, '') : '') + '.' + ext;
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
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs)) throw Object.assign(new Error('الملف غير موجود في مجلد التطبيقات'), { status: 400 });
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
