'use strict';
// فحص صحة حقيقي بدل { ok: true } الثابت: قاعدة البيانات + القرص + الذاكرة + خدمة الملفات + عمر آخر باك أب + عدد العمليات.
// كل بند يرجع حالته وحده ok / warn / down. والنتيجة الكلية: ok أو degraded أو down (down = 503).
// التفاصيل الحساسة (مسارات، رسائل أخطاء، أرقام داخلية) بتظهر للأدمن بس عبر /api/health?full=1 مع جلسة أدمن.
const fs = require('node:fs');
const path = require('node:path');

const CACHE_MS = 15000;   // الإندبوينت عام: النتيجة تُمسك 15 ثانية حتى لا يُغرق أحد السيرفر بنداءات
const TH = {
  disk_warn_pct: 20, disk_down_pct: 10,
  mem_warn_pct: 15, mem_down_pct: 8,
  backup_ok_days: 2, backup_warn_days: 7,
  procs_max: 3, db_warn_ms: 800
};
// 2026-01-01 (UJ-IT-7 · HEALTH-SHA-UNRELIABLE): المسار '../../../.deployed_sha' بيطلع برّه الشجرة
// (/home/.deployed_sha)، والملف الحقيقي اللي بيكتبه النشر هو hbuilds/.deployed_sha — فـliveSha
// كان بيرجع null أو قيمة من git في مجلد مش repo، و/api/health يقدر يقول sha غلط أو مفيش.
// الترتيب دلوقتي: مسار صريح من البيئة ← .deployed_sha في جذر الشجرة ← hbuilds/.deployed_sha ← المسار القديم.
// وأي قيمة مش sha ست عشري (٧–٤٠) بتترمي: مفيش رقم إصدار ولا نص يتقال عليه sha.
const SHA_RE = /^[0-9a-f]{7,40}$/i;
function shaCandidates(root) {
  const base = root || __dirname;
  return [
    process.env.DZ_DEPLOYED_SHA_FILE || '',
    path.join(base, '.deployed_sha'),
    path.join(base, 'hbuilds', '.deployed_sha'),
    path.resolve(base, '../../../.deployed_sha'),
  ].filter(Boolean);
}
function readShaFile(f) {
  try { const v = String(fs.readFileSync(f, 'utf8')).trim().split(/\s+/)[0]; return SHA_RE.test(v) ? v : null; } catch (e) { return null; }
}
function readSha(root) { for (const f of shaCandidates(root)) { const v = readShaFile(f); if (v) return v; } return null; }
function liveSha() {
  const fromFile = readSha(__dirname); if (fromFile) return fromFile;
  try { const v = String(require('node:child_process').execSync('git rev-parse HEAD', { cwd: __dirname, timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] })).trim(); return SHA_RE.test(v) ? v : null; } catch (e) { return null; }
}
const BUILD_SHA = liveSha();
const PUBLIC_KEYS = ['status', 'free_pct', 'free_gb', 'used_gb', 'quota_gb', 'measured_at', 'total_gb', 'sys_avail_pct', 'rss_mb', 'heap_pct', 'ms', 'age_days', 'count', 'db_mb', 'index_bytes', 'ops',
  // ٢٨ ديسمبر ٢٠٢٦ (أمر main): تفاصيل orphans كانت بتتشال في الرد المختصر، فالرقم اللي بيفرق في الفلوس
  // (`orphan_offer_clients`) مكانش بيظهر لحد — بيبان «5/6» وبس. التفاصيل التلاتة بقت جزء من الرد دايمًا.
  'orphan_party_codes', 'accounts', 'orphan_offer_clients', 'codes', 'err', 'error', 'env', 'note'];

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
// الحد الحقيقي ضرب يوم 2026-12-15 عند 102 جيجا والأرشيف فشل بـ"Disk quota exceeded" وهو لا يزال يقول 9.6 تيرا فارغة.
// الحساب بـdu في الخلفية، مرة كل ساعة كحد أقصى، وعمره لا يُحسب على مسار الطلب.
const QUOTA_GB = 102, QUOTA_WARN_GB = 80, QUOTA_DOWN_GB = 92;
// قرار main 2026-12-20: المؤشر مايقولش «تحت» من رقم قديم. القياس الحقيقي بياخد ~٧ ثواني (du على ٩٠ جيجا)،
// فبيتعاد في الخلفية كل ٥ دقايق كحد أقصى، وأي رقم أقدم من كده بيتقال عنه «بيتقاس» مش «تحت».
const QUOTA_REFRESH_MS = 5 * 60 * 1000;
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
    // قرار main 2026-12-20: du -sk بيعدّ بلوكات ٤ كيلو فبيقرا أعلى من الحقيقة (٩٣.٣٩ مقابل ٩١.١٤).
    // -sb بيرجّع مجموع البايتات الفعلية، فالمؤشر مايكذبش في الاتجاهين.
    // 2026-12-22 (أمر محمد 221884181 · بند ٣): مصدر واحد للرقم. القياس بقى من نفس دالة الحارس
    // (quotaguard.realBytes: كتلة حقيقية، بلا symlink، والهارد-لينك مرة) مش du -sb.
    // بنشغّله في عملية منفصلة عشان المشي على ٨٨ جيجا مايقفلش الـevent loop ٦ ثواني.
    const qgPath = path.join(__dirname, 'quotaguard');
    const script = 'const Q=require(process.argv[1]);process.stdout.write(String(Q.realBytes(process.argv[2])))';
    const p = spawn(process.execPath, ['-e', script, qgPath, home], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (b) => { out += b; });
    p.on('close', () => {
      const bytes = parseInt(String(out).trim(), 10);
      if (bytes > 0) {
        _q.used = bytes / 1073741824; _q.at = Date.now();
        // بنحافظ على أي مفاتيح تانية في الملف (زي reclaimable اللي بيكتبه الحارس)
        let prev = {}; try { prev = JSON.parse(fs.readFileSync(quotaStateFile(dataDir), 'utf8')) || {}; } catch (e) { prev = {}; }
        try { fs.writeFileSync(quotaStateFile(dataDir), JSON.stringify(Object.assign({}, prev, { used: _q.used, at: _q.at }))); } catch (e) {}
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
    if (!_q.used) return { status: 'checking', note: 'كوتا الحساب: أول قياس لا يزال جاريًا', quota_gb: QUOTA_GB };
    const used = r1(_q.used), free = r1(Math.max(0, QUOTA_GB - _q.used));
    const base = { used_gb: used, free_gb: free, quota_gb: QUOTA_GB, measured_at: new Date(_q.at).toISOString() };
    // رقم قديم = «بيتقاس» ومش «تحت» — القرار (down) من قياس عمره ٥ دقايق أو أقل بس
    if (age > QUOTA_REFRESH_MS) return Object.assign({ status: 'checking', note: 'كوتا الحساب: قياس جديد شغال دلوقتي (آخر رقم من ' + Math.round(age / 60000) + ' دقيقة)' }, base);
    //     2026-12-15 18:08 (main): القياس القديم معناه «لا أعرف» لا «هناك مشكلة» — unknown لا warn
    if (age > QUOTA_STALE_MS) return Object.assign({ status: 'unknown', note: 'كوتا الحساب: القياس واقف من ' + Math.round(age / 60000) + ' دقيقة — الحالة غير معروفة' }, base);
    return Object.assign({ status: lvl(used < QUOTA_WARN_GB, used < QUOTA_DOWN_GB) }, base);
  } catch (e) { return { status: 'warn', error: 'quota: ' + ((e && e.message) || e), quota_gb: QUOTA_GB }; }
}
// ٢٨ ديسمبر ٢٠٢٦ (أمر main): HEALTH-FALSE-DOWN — الخطوة كانت بتنادي C.testBypassCheck وهي مش موجودة،
// فبتطلع «down: is not a function» دايمًا. دلوقتي فحص حقيقي: بيقرا متغيرات الـbypass اللي الكود بيستخدمها فعلًا.
// فشل مغلق: بره بيئة التيست، أي متغير مفتوح = warn بسبب صريح. جوّه التيست = ok (متوقع).
const BYPASS_ENV = ['DIZIEL_TEST_FAST_LOGIN', 'DIZIEL_TEST_STEPUP', 'DIZIEL_BREAKGLASS', 'DIZIEL_ALLOW_WIPE', 'DIZIEL_EMERGENCY_CODE', 'FORCE_TEST_FILTER', 'OWNER_ASSIGN_ONLY'];
function testBypassCheck() {
  const isTest = String(process.env.DIZIEL_TEST || '') === '1' || String(process.env.NODE_ENV || '') === 'test';
  const on = BYPASS_ENV.filter((k) => {
    const v = process.env[k];
    if (v == null || String(v).trim() === '') return false;
    return !/^(0|false|off|no)$/i.test(String(v).trim());
  });
  if (!on.length) return { status: 'ok', note: 'مفيش مفتاح تجاوز مفتوح', env: [] };
  if (isTest) return { status: 'ok', note: 'مفاتيح تجاوز مفتوحة على بيئة تيست — متوقع', env: on };
  return { status: 'warn', note: 'مفتاح تجاوز مفتوح على بيئة مش تيست: ' + on.join(' · '), env: on, count: on.length };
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
  if (!last) return { status: 'warn', age_days: null, source: null, note: 'لا نسخة احتياطية ناجحة مسجلة' };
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
  return { status: n === 0 ? 'warn' : (n <= TH.procs_max ? 'ok' : 'warn'), count: n, dir: appDir, note: n === 0 ? 'لا عملية lsnode مطابقة لهذا المسار' : '' };
}

let _orphErrOnce = null;   // 2026-12-23: تسجيل استثناء orphans مرة واحدة لكل رسالة (من aeacdf3b)
function orphansCheck(D) {
  try {
    // 2026-12-23 (أمر main): الحالة الصح 'ok' مش 'up' — serve بيفلتر reasons بـ status !== 'ok'،
    // فـ'up' كانت بتخلي فحص سليم يطلع سبب دايمًا والحالة degraded على طول (فحص صحة ميت).
    // وكمان: وجود drivers و users.role بيتفحص قبل الاستعلام، بدل ما الاستعلام يرمي ويروح لنسخة
    // احتياطية بتعدّ حسابات السواق أرامل كاذبة (156 حساب على برود).
    const hasRole = !!D.db.prepare("SELECT count(*) n FROM pragma_table_info('users') WHERE name='role'").get().n;
    const hasDrivers = !!D.db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='drivers'").get().n;
    const roleCol = hasRole ? 'u.role' : "''";
    const driverGuard = (hasRole && hasDrivers) ? " AND NOT (u.role='driver' AND EXISTS (SELECT 1 FROM drivers d WHERE d.code=u.party))" : '';
    // 2026-12-31: الفحص ده كان بيعتمد على قراءة parties المفلترة (is_test=0)، فحساب طرفه اتوسم تيست
    //   كان يظهر «يتيم» وهو مش يتيم — طرف موجود بس مخفي بالفلتر. القراءة بقت بwithTest: كل الأطراف ظاهرة،
    //   واليتيم الحقيقي هو اللي مفيش له صف طرف خالص.
    const _all = (typeof D.withTest === "function") ? D.withTest : ((f) => f());
    const rows = _all(() => D.db.prepare("SELECT u.party AS code, " + roleCol + " AS role, COUNT(*) AS accounts FROM users u WHERE COALESCE(u.party,'')<>'' AND COALESCE(u.active,1)=1 AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code=u.party)" + driverGuard + " GROUP BY u.party, " + roleCol + " ORDER BY accounts DESC").all());
    const offers = D.db.prepare("SELECT COUNT(*) AS n FROM offers o WHERE COALESCE(o.client,'')<>'' AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code=o.client)").get().n;
    return { status: (rows.length || offers) ? 'warn' : 'ok', orphan_party_codes: rows.length, accounts: rows.reduce((z, r) => z + Number(r.accounts || 0), 0), orphan_offer_clients: offers, codes: rows };
  } catch (e) {
    // 2026-12-23 (aeacdf3b): الاستثناء كان بيتلبس على warn من غير أثر — بقى يتسجل مرة في api-errors.log
    // وبيتحط في السبب كـorphans:warn:err عشان يتفرّق عن أورفانز حقيقية من بره من غير ?full=1.
    const _m = String((e && e.message) || e);
    if (_orphErrOnce !== _m) { _orphErrOnce = _m; try { require('./procsafe').note('health_orphans_err', e, { where: 'orphansCheck' }); } catch (e2) {} }
    return { status: 'warn', err: true, error: 'orphans: ' + _m };
  }
}

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main، بعد تشخيص client-docs-gate): الوسم is_test ميتحطش على صف
// اتعمله فاعل حقيقي — بس ممكن يكون فيه صفوف قديمة متوسمة وعليها شغل حقيقي. العدّاد ده بيطلّعها
// للوجه: عميل متوسم test وله طلبات أو فواتير. > ٠ ⇒ warn (الحالة الكلية تبقى degraded والسبب ظاهر).
function partiesTestTaggedCheck(D) {
  try {
    const run = (fn) => (typeof D.withTest === 'function' ? D.withTest(fn) : fn());
    const has = (t) => !!D.db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name=?").get(t).n;
    if (!has('parties')) return { status: 'ok', parties_test_tagged_with_activity: 0 };
    const offers = has('offers') ? " OR EXISTS (SELECT 1 FROM offers o WHERE o.client=p.code)" : '';
    const invoices = has('invoices') ? " OR EXISTS (SELECT 1 FROM invoices i WHERE i.party_code=p.code)" : '';
    const n = run(() => D.db.prepare(
      'SELECT COUNT(*) AS n FROM parties p WHERE CAST(ifnull(p.is_test,0) AS INTEGER)=1' +
      ' AND (1=0' + offers + invoices + ')'
    ).get().n);
    const c = Number(n) || 0;
    return { status: c > 0 ? 'warn' : 'ok', parties_test_tagged_with_activity: c,
      note: c > 0 ? ('عملاء متوسمين test وعليهم نشاط حقيقي: ' + c + ' — الوسم بيخفيهم عن كل قراءة (فلتر is_test)') : '' };
  } catch (e) { return { status: 'warn', err: true, error: 'parties_test_tagged: ' + ((e && e.message) || e) }; }
}

// ٢٣ ديسمبر ٢٠٢٦ (قرار محمد عبر main): التنبيهات ميتة ومحدش عارف — البانر بيقولها من /api/health.
// الإعداد في env على السيرفر (مش في جدول settings: التوكن في القاعدة بيتسرّب في أي نسخة احتياطية).
// البند بيرجع warn لما البوت مش مضبوط، فالحالة الكلية تبقى degraded وسببها ظاهر في reasons.
function alertsCheck(env) {
  const e = env || process.env;
  let TG = null;
  try { TG = require('./monitor/tg'); } catch (err) { TG = null; }
  if (!TG || typeof TG.missing !== 'function') return { status: 'warn', note: 'تنبيهات التيليجرام: المرسل مش محمّل' };
  let miss = [];
  try { miss = TG.missing(e) || []; } catch (err) { return { status: 'warn', note: 'تنبيهات التيليجرام: فحص الإعداد فشل — ' + ((err && err.message) || err) }; }
  if (!miss.length) return { status: 'ok', note: 'تنبيهات التيليجرام: مضبوطة' };
  return { status: 'warn', missing: miss, note: 'تنبيهات التيليجرام: مش مضبوطة — ' + miss.join(' · ') + ' (مفيش تنبيه بيوصل لحد)' };
}


// TEST-DATA-DRIFT (١ يناير ٢٠٢٧، أمر main): قاعدة التيست فيها ٢٨٢ نقلة بتجاوز إداري ١٢٪ وبرود فيها ١.
//   أي رقم مالي متقاس على التيست مش مماثل لبرود — والفرق لازم يبان في الصحة، مش يتقال بالكلام في تقرير.
//   الفحص بيقارن تجاوزات op_split بالإعداد العام، مش بعدد صفوف برود (التيست مابيقراش قاعدة برود).
function testDriftCheck(D) {
  try {
    const S = (D.getSettings && D.getSettings()) || {};
    const raw = String(S.admin_fee_pct == null ? '' : S.admin_fee_pct).replace(/[^\d.]/g, '');
    const base = raw ? Number(raw) : null;
    const rows = D.db.prepare('SELECT admin_fee_pct AS p, COUNT(*) n FROM op_split WHERE admin_fee_pct IS NOT NULL GROUP BY admin_fee_pct').all();
    const off = rows.filter((r) => !(base != null && Math.abs(Number(r.p) - base) < 1e-9));
    const n = off.reduce((z, r) => z + Number(r.n || 0), 0);
    const detail = off.map((r) => Number(r.p) + '×' + r.n).join(' · ');
    let isTest = false; try { isTest = !!(D.isTestEnv && D.isTestEnv()); } catch (e) { isTest = false; }
    return { status: (isTest && n > 0) ? 'warn' : 'ok', overrides: n, setting_pct: base, values: detail || null,
      note: (n > 0 && isTest) ? ('انحراف بيانات تيست: ' + n + ' نقلة بتجاوز إداري مخالف للإعداد (' + (base == null ? '؟' : base) + ') — ' + detail + ' · أي رقم مالي متقاس هنا مش مماثل لبرود') : '' };
  } catch (e) { return { status: 'warn', err: true, error: 'test_data_drift: ' + ((e && e.message) || e) }; }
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
  run('parties_test_tagged', () => partiesTestTaggedCheck(ctx.D));
  run('test_data_drift', () => testDriftCheck(ctx.D));
  run('alerts', () => alertsCheck());
  return { at: Date.now(), checks };
}

let cache = { at: 0, data: null };

function serve(ctx) {
  const m = String((ctx.req && ctx.req.method) || 'GET').toUpperCase();
  if (m !== 'GET' && m !== 'HEAD') { ctx.send(ctx.res, 405, { error: 'GET فقط' }); return true; }
  const now = Date.now();
  // ?fresh=1 بيتخطى الكاش الداخلي (١٥ ثانية) — أي تحقق نشر لازم يقدر يقرأ الحالة الحقيقية
  const fresh = !!(ctx.url && /^(1|true|yes)$/i.test(String(ctx.url.searchParams.get('fresh') || '')));
  if (fresh || !cache.data || now - cache.at > CACHE_MS) cache = { at: now, data: collect(ctx) };
  const d = cache.data, st = Object.values(d.checks).map((c) => c.status);
  let status = st.indexOf('down') >= 0 ? 'down' : (st.indexOf('warn') >= 0 ? 'degraded' : 'ok');
  // قرار main 2026-12-25: تصادم اسم أرشيف اتنين في ٢٤ ساعة = كرون مكرر — تحذير ظاهر، مش صف في التدقيق وبس
  let _ac = null; try { _ac = require('./backuparchive').collisionAlert(); } catch (e) { _ac = null; }
  if (_ac && _ac.alert && status === 'ok') status = 'degraded';
  const full = !!(ctx.url && ctx.url.searchParams.get('full') === '1' && ctx.adminOf && ctx.adminOf());
  /* ٢٢ ديسمبر ٢٠٢٦: الحالة لازم تتقري من صحة مش من ذكرى — كاش ثانية واحدة، وسبب لكل degraded، ووقت الإقلاع. */
  const _up = Math.round(process.uptime());
  const out = { ok: status !== 'down', status, sha: (function () { const v = liveSha(); return v ? String(v).slice(0, 10) : null; })(), ts: new Date(d.at).toISOString(), cache_age_ms: Math.max(0, now - d.at),
    // CACHE-REBUILD-COUNTER: كام مرة اتبنى الكاش المحسوب من آخر تشغيل — الرقم اللي بيقولنا
    //   إن البصمة بتبطّله أكتر من اللازم (كل كتابة بتبطّل الكاش كله — مقبول دلوقتي، مقيس بعد شهر).
    cache_rebuilds: (() => { try { const st = require('./compute').cacheStats(); return { rebuilds: st.rebuilds, hits: st.hits }; } catch (e) { return null; } })(),
    started_at: new Date(Date.now() - _up * 1000).toISOString(), uptime_s: _up, checks: {}, archive_name_collisions: (_ac && _ac.alert) ? _ac : undefined };
  // 2026-12-23 (aeacdf3b): السبب بيبقى مقروء من بره — orphans:warn:<n>/<m> أو orphans:warn:err بدل 'warn' المبهمة.
  if (status !== 'ok') out.reasons = Object.entries(d.checks).filter(([, c]) => c && c.status && c.status !== 'ok').map(([k, c]) => k + ':' + c.status
    + (c && c.err ? ':err' : (k === 'orphans' && typeof c.orphan_party_codes === 'number' ? ':' + c.orphan_party_codes + '/' + c.accounts : '')));
  // 2026-12-23 (أمر main): إعداد اتخزن غلط والحارس استخدم الافتراضي بداله — لازم يبان، مش يفضل صامت.
  // المصدر setaudit (وكيل الفلوس): noteFallback بيسجّل، وkeys() بترجّع المفاتيح اللي وقعت.
  try {
    const _sa = require('./setaudit');
    const _keys = (typeof _sa.keys === 'function') ? (_sa.keys() || []) : [];
    out.settings_invalid = { count: _keys.length, keys: _keys.slice(0, 50),
      note: _keys.length ? 'إعداد مالي مش معروف القيمة — البوابة شغالة على الافتراضي، راجع الإعدادات' : '' };
    if (_keys.length > 0) { out.reasons = (out.reasons || []).concat('settings_invalid:' + _keys.length); if (out.status === 'ok') out.status = 'degraded'; }
  } catch (e) { out.settings_invalid = { count: 0, keys: [], error: String((e && e.message) || e).slice(0, 120) }; }

  // CLOSEGUARD-VISIBLE (٣١ ديسمبر ٢٠٢٦): حارس `closeguard.installed` كان مبني ومش موصول —
  // اللي بيقرا الكود يفتكر إن triggers الأرشفة مركّبة. الرقم بقى في /health.
  try {
    const _cg = require('./closeguard');
    const _db = (ctx && ctx.D && ctx.D.db) ? ctx.D.db : require('./db').db;
    const _n = (typeof _cg.installed === 'function') ? _cg.installed(_db) : null;
    out.audit_triggers = { installed: _n };
    if (_n === 0) out.reasons = (out.reasons || []).concat('audit_triggers:none');
  } catch (e) { out.audit_triggers = { error: String((e && e.message) || e).slice(0, 120) }; }

  // NOTIFY-FAIL-VISIBLE (٣١ ديسمبر ٢٠٢٦، أمر main): إشعار بيرمي جوه notify.safe كان بيتبلع صامت
  // (٣ حوادث: معاينة ?as= · إشعار الموافقة · إشعار التقييم السالب). الرقم بقى في /health.
  try {
    const _nf = require('./notifyfail');
    const _st = (typeof _nf.stats === 'function') ? _nf.stats() : { total: 0, last_24h: 0, by_module: [], last: null };
    const _mem = require('./notify');
    const _live = (typeof _mem.safeStats === 'function') ? _mem.safeStats() : null;
    out.notify_failures = { total: _st.total, last_24h: _st.last_24h, by_module: _st.by_module, last: _st.last, process: _live };
    if (_st.last_24h > 0) out.reasons = (out.reasons || []).concat('notify_failures_24h:' + _st.last_24h);
  } catch (e) { out.notify_failures = { total: 0, last_24h: 0, error: String((e && e.message) || e).slice(0, 120) }; }

  // 2026-12-23 (قرار main): سجل الإجراءات لو وقع، السطور بتتحول لملف fallback — لازم تبان في الحالة.
  try { const _af = require('./actionlog').fallbackCount();
    out.audit_fallback = { lines: _af.lines, bytes: _af.bytes, oldest_at: _af.oldest_at, oldest_age_h: _af.oldest_age_h };
    if (_af.lines > 0) { out.reasons = (out.reasons || []).concat('audit_fallback:' + _af.lines); if (out.status === 'ok') out.status = 'degraded'; }
    // 2026-12-23 (أمر main): سطور قاعدة أسبوع = صمت. أقدم سطر أقدم من ٢٤ ساعة ⇒ سبب صريح.
    if (_af.lines > 0 && _af.oldest_age_h > 24) { out.reasons = (out.reasons || []).concat('audit_backlog_stale:' + _af.oldest_age_h + 'h'); if (out.status === 'ok') out.status = 'degraded'; } } catch (e) {}
  // ARCHIVE-NAME-COLLISION (وكيل B): تحذير التصادم بيتضاف بعد بناء الـreasons  if (_ac && _ac.alert) (out.reasons = out.reasons || []).push('archive_name_collision:' + _ac.count);
  // بند ٤٧ (قرار ب): من غير جلسة موظف = الحالة بس
  if (!full && !(ctx.staffOf && ctx.staffOf())) delete out.checks;
  for (const [k, v] of Object.entries(out.checks ? d.checks : {})) {
    if (full) { out.checks[k] = v; continue; }
    const slim = {}; for (const kk of PUBLIC_KEYS) if (kk in v) slim[kk] = v[kk];
    out.checks[k] = slim;
  }
  /* ٢٨ ديسمبر ٢٠٢٦ (أمر main): تفاصيل orphans على مستوى الرد نفسه — مش جوّه checks.
     الرد المختصر بيمسح checks لغير الموظفين، فالرقم اللي بيفرق في الفلوس (`orphan_offer_clients`)
     كان بيختفي ويبقى «5/6» بس من غير ما حد يعرف فيه عروض بعميل مش موجود ولا لأ. */
  try {
    const _o = (d.checks && d.checks.orphans) || {};
    out.orphans = { status: _o.status || 'unknown', orphan_party_codes: Number(_o.orphan_party_codes || 0), accounts: Number(_o.accounts || 0), orphan_offer_clients: Number(_o.orphan_offer_clients || 0) };
  } catch (e) { out.orphans = { status: 'unknown', error: String((e && e.message) || e).slice(0, 120) }; }
  /* ٢٣ ديسمبر 2026 (أمر main): سطور دفتر يدوي بلا أب بتختفي من كل تقرير (gl.entries بيلف على gl_entries).
     الرقم يبان بدل ما يختفي. الحذف في قاعدة برود محتاج «موافق» من محمد — هنا كشف بس. */
  try {
    const _r = (require('./db').db.prepare("SELECT COUNT(*) n, ROUND(COALESCE(SUM(l.debit),0),2) debit, ROUND(COALESCE(SUM(l.credit),0),2) credit FROM gl_lines l LEFT JOIN gl_entries e ON e.id=l.entry_id WHERE e.id IS NULL").get()) || {};
    out.gl_orphan_lines = { count: Number(_r.n || 0), amount: Number(_r.debit || 0), debit: Number(_r.debit || 0), credit: Number(_r.credit || 0) };
    if (out.gl_orphan_lines.count > 0) { out.reasons = (out.reasons || []).concat('gl_orphans:' + out.gl_orphan_lines.count); if (out.status === 'ok') out.status = 'degraded'; }
  } catch (e) { out.gl_orphan_lines = { count: 0, amount: 0, error: String((e && e.message) || e).slice(0, 120) }; }

  ctx.send(ctx.res, status === 'down' ? 503 : 200, out, { 'Cache-Control': 'no-store' });
  return true;
}

module.exports = { serve, collect, TH, CACHE_MS, BUILD_SHA, liveSha, shaCandidates, readShaFile, readSha, _checks: { diskCheck, memCheck, dbCheck, filesCheck, backupCheck, procsCheck, orphansCheck, alertsCheck, quotaCheck, testBypassCheck, partiesTestTaggedCheck } };
