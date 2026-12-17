'use strict';
// فحص صحة حقيقي بدل { ok: true } الثابت: قاعدة البيانات + القرص + الذاكرة + خدمة الملفات + عمر آخر باك أب + عدد العمليات.
// كل بند بيرجع حالته لوحده ok / warn / down. النتيجة الكلية: ok أو degraded أو down (down = 503).
// التفاصيل الحساسة (مسارات، رسائل أخطاء، أرقام داخلية) بتظهر للأدمن بس عبر /api/health?full=1 مع جلسة أدمن.
const fs = require('node:fs');
const path = require('node:path');

const CACHE_MS = 15000;   // الإندبوينت عام: النتيجة بتتمسك 15 ثانية عشان حد ما يغرقش السيرفر بنداءات
const TH = {
  disk_warn_pct: 20, disk_down_pct: 10,
  mem_warn_pct: 15, mem_down_pct: 8,
  backup_ok_days: 2, backup_warn_days: 7,
  procs_max: 3, db_warn_ms: 800
};
const PUBLIC_KEYS = ['status', 'free_pct', 'free_gb', 'used_gb', 'quota_gb', 'measured_at', 'total_gb', 'sys_avail_pct', 'rss_mb', 'heap_pct', 'ms', 'age_days', 'count', 'db_mb', 'index_bytes', 'ops'];

function lvl(ok, warn) { return ok ? 'ok' : (warn ? 'warn' : 'down'); }
const r1 = (x) => Math.round(x * 10) / 10;

function diskCheck(dir) {
  try {
    const s = fs.statfsSync(dir);
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    const pct = total > 0 ? (free / total) * 100 : 0;
    return { status: lvl(pct >= TH.disk_warn_pct, pct >= TH.disk_down_pct), free_pct: r1(pct), free_gb: r1(free / 1e9), total_gb: r1(total / 1e9), path: dir };
  } catch (e) { return { status: 'down', error: 'statfs: ' + ((e && e.message) || e), path: dir }; }
}

const { spawn } = require('node:child_process');
// كوتا الحساب: statfs بيشوف الفاييل سيستم (21 تيرا) ومش شايف حد الحساب على Hostinger.
// الحد الحقيقي ضرب يوم 2026-12-15 عند 102 جيجا والأرشيف فشل بـ"Disk quota exceeded" وهو لسه بيقول 9.6 تيرا فاضية.
// الحساب بـdu في الخلفية، مرة كل ساعة كحد أقصى، وعمره ما بيتحسب على مسار الطلب.
const QUOTA_GB = 102, QUOTA_WARN_GB = 80, QUOTA_DOWN_GB = 92;
// إعادة قياس كل ساعة في الخلفية
const QUOTA_REFRESH_MS = 60 * 60 * 1000;
// 2026-12-15 18:08 (main): حد التقادم لازم يبقى أكبر من دورة إعادة القياس،
// وإلا نص كل ساعة الصفحة تقول degraded والاستخدام ٢٠٪. ٧٥ دقيقة = ساعة + ربع ساعة سماحية.
const QUOTA_STALE_MS = 75 * 60 * 1000;
let _q = { used: null, at: 0, busy: false, loaded: false };
const quotaStateFile = (dataDir) => path.join(dataDir || __dirname, 'quota-state.json');
// آخر قيمة محفوظة: restart مايخلّيش الحالة تنزل لتحذير
function quotaLoad(dataDir) {
  if (_q.loaded) return; _q.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(quotaStateFile(dataDir), 'utf8'));
    if (j && typeof j.used === 'number' && j.used > 0) { _q.used = j.used; _q.at = Number(j.at) || 0; }
  } catch (e) { /* أول مرة: مفيش ملف */ }
}
function quotaRefresh(home, dataDir) {
  if (_q.busy) return; _q.busy = true;
  try {
    // 2026-12-15 18:08 (main): مجلدات الحفر المؤقتة مستبعدة — وجودها وقت القياس بيدي رقم كاذب
    const p = spawn('du', ['-sk', '--max-depth=0', '--exclude=restore-drill-*', home], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (b) => { out += b; });
    p.on('close', () => {
      const kb = parseInt(String(out).trim().split(/\s+/)[0], 10);
      if (kb > 0) {
        _q.used = kb / 1048576; _q.at = Date.now();
        try { fs.writeFileSync(quotaStateFile(dataDir), JSON.stringify({ used: _q.used, at: _q.at })); } catch (e) {}
      }
      _q.busy = false;
    });
    p.on('error', () => { _q.busy = false; });
  } catch (e) { _q.busy = false; }
}
const acctHome = (h) => String(h || '').replace(/\/domains\/[^\/]+$/, '') || String(h || '');
function quotaCheck(home, dataDir) {
  try {
    quotaLoad(dataDir);
    const age = _q.at ? Date.now() - _q.at : Infinity;
    if (age > QUOTA_REFRESH_MS) quotaRefresh(acctHome(home), dataDir);
    if (!_q.used) return { status: 'checking', note: 'كوتا الحساب: أول قياس لسه بيدور', quota_gb: QUOTA_GB };
    const used = r1(_q.used), free = r1(Math.max(0, QUOTA_GB - _q.used));
    const base = { used_gb: used, free_gb: free, quota_gb: QUOTA_GB, measured_at: new Date(_q.at).toISOString() };
    // 2026-12-15 18:08 (main): القياس القديم معناه «مش عارف» مش «فيه مشكلة» — unknown مش warn
    if (age > QUOTA_STALE_MS) return Object.assign({ status: 'unknown', note: 'كوتا الحساب: القياس واقف من ' + Math.round(age / 60000) + ' دقيقة — الحالة مش معروفة' }, base);
    return Object.assign({ status: lvl(used < QUOTA_WARN_GB, used < QUOTA_DOWN_GB) }, base);
  } catch (e) { return { status: 'warn', error: 'quota: ' + ((e && e.message) || e), quota_gb: QUOTA_GB }; }
}
function memCheck() {
  const mu = process.memoryUsage();
  let total = null, avail = null;
  try {
    const mi = fs.readFileSync('/proc/meminfo', 'utf8');
    const num = (k) => { const m = mi.match(new RegExp('^' + k + ':\\s+(\\d+)', 'm')); return m ? Number(m[1]) * 1024 : null; };
    total = num('MemTotal'); avail = num('MemAvailable');
  } catch (e) { /* مفيش /proc: نعتمد على ذاكرة العملية بس */ }
  const pct = (total && avail != null) ? (avail / total) * 100 : null;
  const heapPct = mu.heapTotal > 0 ? (mu.heapUsed / mu.heapTotal) * 100 : 0;
  return { status: pct == null ? 'ok' : lvl(pct >= TH.mem_warn_pct, pct >= TH.mem_down_pct), sys_avail_pct: pct == null ? null : r1(pct), rss_mb: Math.round(mu.rss / 1048576), heap_used_mb: Math.round(mu.heapUsed / 1048576), heap_pct: Math.round(heapPct) };
}

function dbCheck(D) {
  const t0 = Date.now();
  const file = path.join(D.DATA_DIR, 'app.db');
  try {
    const one = D.db.prepare('SELECT 1 AS x').get();
    const ms = Date.now() - t0;
    let ops = null, bytes = null;
    try { const r = D.db.prepare('SELECT COUNT(*) AS n FROM operations WHERE 1=1' + require('./db').noTest('operations')).get(); ops = r ? r.n : null; } catch (e) { /* جدول مش موجود مش معناه القاعدة واقعة */ }
    try { bytes = fs.statSync(file).size; } catch (e) {}
    return { status: (one && one.x === 1) ? lvl(ms <= TH.db_warn_ms, true) : 'down', ms, ops, db_mb: bytes == null ? null : r1(bytes / 1048576), path: file };
  } catch (e) { return { status: 'down', ms: Date.now() - t0, error: 'db: ' + ((e && e.message) || e), path: file }; }
}

function filesCheck(PUB) {
  const idx = path.join(PUB, 'index.html');
  try {
    const s = fs.statSync(idx);
    const fd = fs.openSync(idx, 'r');
    let n = 0;
    try { const b = Buffer.alloc(64); n = fs.readSync(fd, b, 0, 64, 0); } finally { fs.closeSync(fd); }
    const ok = s.size > 0 && n > 0;
    return { status: lvl(ok, true), index_bytes: s.size, head_bytes: n, path: idx };
  } catch (e) { return { status: 'down', error: 'files: ' + ((e && e.message) || e), path: idx }; }
}

function backupCheck(D) {
  let last = null, source = null;
  try {
    const r = D.db.prepare('SELECT ts FROM backup_log WHERE ok=1 ORDER BY id DESC LIMIT 1').get();
    if (r && r.ts) { last = r.ts; source = 'backup_log'; }
  } catch (e) {}
  try {
    const N = require('./nightly').info();
    if (N && N.last_ok && N.last_at && (!last || Date.parse(N.last_at) > Date.parse(last))) { last = N.last_at; source = 'nightly'; }
  } catch (e) {}
  if (!last) return { status: 'warn', age_days: null, source: null, note: 'مفيش نسخة احتياطية ناجحة مسجلة' };
  const days = Math.floor((Date.now() - Date.parse(last)) / 86400000);
  return { status: lvl(days <= TH.backup_ok_days, days <= TH.backup_warn_days), age_days: days, last, source };
}

function procsCheck(appDir) {
  let real = appDir; try { real = fs.realpathSync(appDir); } catch (e) {}
  let n = 0;
  try {
    for (const d of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(d)) continue;
      try { const c = fs.readFileSync('/proc/' + d + '/cmdline', 'utf8'); if (!/^lsnode:/.test(c)) continue; let cwd = ''; try { cwd = fs.readlinkSync('/proc/' + d + '/cwd'); } catch (e0) {} if (c.indexOf(appDir) >= 0 || c.indexOf(real) >= 0 || (cwd && cwd === real)) n++; } catch (e) { /* عملية مش متاحة */ }
    }
  } catch (e) { return { status: 'warn', count: null, error: 'proc: ' + ((e && e.message) || e), dir: appDir }; }
  return { status: n === 0 ? 'warn' : (n <= TH.procs_max ? 'ok' : 'warn'), count: n, dir: appDir, note: n === 0 ? 'مفيش عملية lsnode مطابقة للمسار ده' : '' };
}

function orphansCheck(D) {
  try {
    // 2026-12-15: حساب السواق بيحمل كود السواق في users.party (driver.js: myDriver = u.party)، والكود ده مكانه جدول drivers مش parties.
    let rows;
    try {
      rows = D.db.prepare("SELECT u.party AS code, u.role AS role, COUNT(*) AS accounts FROM users u WHERE COALESCE(u.party,'')<>'' AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code=u.party) AND NOT (u.role='driver' AND EXISTS (SELECT 1 FROM drivers d WHERE d.code=u.party)) GROUP BY u.party, u.role ORDER BY accounts DESC").all();
    } catch (e) {
      rows = D.db.prepare("SELECT u.party AS code, COUNT(*) AS accounts FROM users u WHERE COALESCE(u.party,'')<>'' AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code=u.party) GROUP BY u.party ORDER BY accounts DESC").all();
    }
    const offers = D.db.prepare("SELECT COUNT(*) AS n FROM offers o WHERE COALESCE(o.client,'')<>'' AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code=o.client)").get().n;
    return { status: (rows.length || offers) ? 'warn' : 'up', orphan_party_codes: rows.length, accounts: rows.reduce((z, r) => z + Number(r.accounts || 0), 0), orphan_offer_clients: offers, codes: rows };
  } catch (e) { return { status: 'warn', error: 'orphans: ' + (e && e.message) }; }
}

// M19 (خطة الإصلاحات): متغيرات الاختبار اللي بتخفف إعادة كلمة المرور للإجراءات الحساسة ماينفعش تبقى موجودة خارج بيئة التيست.
// server.js بيتجاهلها أصلًا خارج مضيف التيست (FAST_LOGIN)، بس وجودها في بيئة غير تيست علامة غلط إعداد — بنبلّغ بيها بدل ما نسكت.
function testBypassCheck(env) {
  env = env || process.env;
  const present = ['DIZIEL_TEST_FAST_LOGIN', 'DIZIEL_TEST_STEPUP'].filter((k) => env[k] !== undefined && env[k] !== '');
  const isTestHost = /test\.diziel\.app/i.test(String(env.LSNODE_ROOT || '') + ' ' + String(env.DATA_DIR || ''));
  if (present.length && !isTestHost) return { status: 'warn', note: 'متغير اختبار موجود خارج بيئة التيست: ' + present.join(' · ') + ' — شيله من إعدادات السيرفر', vars: present };
  return { status: 'ok' };
}

function collect(ctx) {
  const checks = {};
  const run = (k, fn) => { try { checks[k] = fn(); } catch (e) { checks[k] = { status: 'down', error: k + ': ' + ((e && e.message) || e) }; } };
  run('db', () => dbCheck(ctx.D));
  run('disk', () => diskCheck(ctx.D.DATA_DIR));
  run('quota', () => quotaCheck(process.env.HOME || ctx.appDir, ctx.D && ctx.D.DATA_DIR));
  run('memory', () => memCheck());
  run('files', () => filesCheck(ctx.PUB));
  run('backup', () => backupCheck(ctx.D));
  run('procs', () => procsCheck(ctx.appDir));
  run('orphans', () => orphansCheck(ctx.D));
  run('test_bypass_env', () => testBypassCheck());
  return { at: Date.now(), checks };
}

// بند الصحة: كل فحص ليه اسم ونتيجة وسبب مقروء، ومن غير مسارات أو رسائل داخلية في الرد العام.
const CHECK_NAMES = ['db', 'disk', 'quota', 'memory', 'files', 'backup', 'procs', 'orphans', 'test_bypass_env'];
const HEALTH_BUDGET_MS = 5000;   // سقف الفحص الواحد: اللي ما يردّش في الوقت ده يتسجل «معلّق»
const REASON_OK = 'سليم';
function describe(name, v) {
  const st = String((v && v.status) || 'unknown');
  if (st === 'timeout') return 'معلّق: مافيش ردّ خلال ' + Math.round(HEALTH_BUDGET_MS / 1000) + ' ثواني';
  if (st === 'ok' || st === 'up') return REASON_OK;
  if (st === 'checking') return 'أول قياس لسه بيدور';
  if (st === 'down') return 'فشل';
  const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
  if (name === 'quota') { const u = num(v && v.used_gb), q = num(v && v.quota_gb); return u != null && q != null ? 'المساحة المستخدمة ' + u + ' من ' + q + ' جيجا' : 'قياس المساحة مش متاح'; }
  if (name === 'disk') { const f = num(v && v.free_pct); return f != null ? 'المساحة الحرة ' + f + '%' : 'قياس القرص مش متاح'; }
  if (name === 'memory') { const m = num(v && v.sys_avail_pct); return m != null ? 'الذاكرة المتاحة ' + m + '%' : 'قياس الذاكرة مش متاح'; }
  if (name === 'db') { const ms = num(v && v.ms); return ms != null ? 'الاستعلام ' + ms + ' مللي' : 'استعلام القاعدة مش متاح'; }
  if (name === 'files') return 'ملفات الواجهة مقروءة';
  if (name === 'backup') { const d = num(v && v.age_days); return d == null ? 'مفيش نسخة ناجحة مسجلة' : 'آخر نسخة عمرها ' + d + ' يوم'; }
  if (name === 'procs') { const c = num(v && v.count); return c == null ? 'عدد العمليات مش معروف' : 'عمليات التشغيل ' + c; }
  if (name === 'orphans') { const p = num(v && v.orphan_party_codes), o = num(v && v.orphan_offer_clients); return 'روابط ناقصة: أطراف ' + (p == null ? '؟' : p) + '، عملاء ' + (o == null ? '؟' : o); }
  if (name === 'test_bypass_env') return 'متغيرات اختبار على السيرفر';
  return st === 'warn' ? 'تحذير' : 'حالة ' + st;
}
// الفحص نفسه ما يعلّقش الرد: بنشغّله في عملية منفصلة بسقف ٥ ثواني، واللي ما يردّش بيتسجل معلّق.
function collectBounded(opts) {
  opts = opts || {};
  const budget = opts.budgetMs || HEALTH_BUDGET_MS;
  const script = opts.script || process.env.DZ_HEALTH_SCRIPT || path.join(__dirname, 'health-collect.js');
  let r;
  try { r = require('node:child_process').spawnSync(opts.nodePath || process.execPath, [script], { timeout: budget, encoding: 'utf8', env: process.env, cwd: __dirname, maxBuffer: 4 * 1024 * 1024 }); }
  catch (e) { return null; }
  const checks = {}; let seen = 0;
  for (const line of String((r && r.stdout) || '').split('\n')) {
    const t = line.trim(); if (!t) continue;
    let o = null; try { o = JSON.parse(t); } catch (e) { continue; }
    if (o && o.k && o.v && typeof o.v === 'object') { checks[o.k] = o.v; seen++; }
  }
  if (!seen) return null;
  for (const k of CHECK_NAMES) if (!checks[k]) checks[k] = { status: 'timeout' };
  return { at: Date.now(), checks, timed_out: CHECK_NAMES.filter((k) => checks[k] && checks[k].status === 'timeout') };
}

let cache = { at: 0, data: null };

function serve(ctx) {
  const m = String((ctx.req && ctx.req.method) || 'GET').toUpperCase();
  if (m !== 'GET' && m !== 'HEAD') { ctx.send(ctx.res, 405, { error: 'GET فقط' }); return true; }
  const now = Date.now();
  if (!cache.data || now - cache.at > CACHE_MS) cache = { at: now, data: collectBounded() || collect(ctx) };   // عامل منفصل بسقف ٥ ثواني، ولو فشل نرجع للقياس في نفس العملية
  const d = cache.data, st = Object.values(d.checks).map((c) => c.status);
  const status = st.indexOf('down') >= 0 ? 'down' : (st.indexOf('warn') >= 0 ? 'degraded' : 'ok');
  const full = !!(ctx.url && ctx.url.searchParams.get('full') === '1' && ctx.adminOf && ctx.adminOf());
  const out = { ok: status !== 'down', status, ts: new Date(d.at).toISOString(), checks: {}, timed_out: Array.isArray(d.timed_out) ? d.timed_out : [] };
  // بند ٤٧ (قرار ب): التفاصيل للموظف بس. وكل النداءات بتاخد summary بأسماء الفحوص ونتيجتها وسببها من غير أي مسارات.
  const staff = !!(ctx.staffOf && ctx.staffOf());
  out.summary = {};
  for (const [k, v] of Object.entries(d.checks || {})) out.summary[k] = { status: v.status, reason: describe(k, v) };
  for (const [k, v] of Object.entries(d.checks || {})) {
    if (full) { out.checks[k] = v; continue; }
    const slim = { status: v.status, reason: describe(k, v) };
    if (staff) { for (const kk of PUBLIC_KEYS) if (kk in v) slim[kk] = v[kk]; }
    out.checks[k] = slim;
  }
  if (!full && !(ctx.staffOf && ctx.staffOf())) delete out.checks;
  ctx.send(ctx.res, status === 'down' ? 503 : 200, out, { 'Cache-Control': 'no-store' });
  return true;
}

function _clearCache() { cache = { at: 0, data: null }; }
module.exports = { serve, collect, collectBounded, describe, _clearCache, HEALTH_BUDGET_MS, TH, CACHE_MS, _checks: { diskCheck, memCheck, dbCheck, filesCheck, backupCheck, procsCheck, orphansCheck, testBypassCheck, quotaCheck } };
