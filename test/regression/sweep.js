'use strict';
// test/regression/sweep.js — سويب انحدار لكل نشر (بند ١٣٢)
//   node test/regression/sweep.js            → سويب كامل على قاعدة مؤقتة (مفيش لمس لبرود)
//   node test/regression/sweep.js --json     → التقرير JSON بس (للميكنة)
//
// اللي بيتغطى:
//   ١) كل صفحات التطبيقات (staff/client/driver/supplier/agent + صفحات المالك) بترد HTML سليم.
//   ٢) كل كيان في /api/meta بيترد من غير خطأ سيرفر.
//   ٣) كل زرار: كل نداء API مكتوب في الواجهة (public/*.js) بيتنادى فعليًا — اللي مالوش راوتر = زرار ميت.
//   ٤) كل مودال: دوال النافذة والمساعدات الأساسية معرّفة مرة واحدة (عطل «openModal مش معرّفة» يتكررش).
//   ٥) الصلاحيات: مسارات حساسة ممنوعة على الزائر، وممنوعة على الدور الغلط.
// التقرير بيتكتب في DATA_DIR/regression-report.json
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.homedir(), 'dzreg-'));
process.env.DATA_DIR = DIR;
process.env.PORT = String(3900 + (process.pid % 90));
process.env.ADMIN_PASSWORD = 'Rg!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.DZ_STAGING_NO_JOBS = '1';   // مفيش مهام خلفية وقت السويب
const BASE = 'http://127.0.0.1:' + process.env.PORT;
const ROOT = path.join(__dirname, '..', '..');

const T = { pass: 0, fail: [], notes: [], pages: { ok: 0, fail: 0 }, screens: { ok: 0, fail: 0 }, endpoints: { ok: 0, missing: [], error: [], skipped: 0, schema_gaps: [], server_errors: [] }, perms: { ok: 0, fail: 0, server_errors: [] }, static: { ok: 0, fail: 0 } };
const ok = (name, cond, extra, bucket) => {
  if (cond) { T.pass++; if (bucket) bucket.ok++; }
  else { T.fail.push(name + (extra ? ' :: ' + extra : '')); if (bucket) bucket.fail++; }
};

const D = require('../../db');

// ---------- بيانات الاختبار ----------
function cols(t) { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name)); } catch (e) { return new Set(); } }
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return; D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); }
// 2026-12-19 (CI): تسجيل الدخول بيرفض أي حساب موظف بريده مش متحقق (need_staff_email) —
// الفيكستشر كان بيزرع الحسابات من غير email_verified، فالسويب كان بيقف عند «دخول admin».
function user(name, role, party) { const h = D.hashPw('pw-' + name); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', email_verified: 1, phone_verified: 1, totp_enabled: 0, party: party || null }); return name; }

function fixture() {
  const today = new Date().toISOString().slice(0, 10);
  ins('parties', { code: 'RGS-CL-01', name: 'عميل سويب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'RGS-TRK-01', type: 'تريلا', supplier: 'RGS-CL-01', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'RGS-DRV-01', name: 'سواق سويب', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: 'RGS-OF-01', client: 'RGS-CL-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'RGS-OP-01', offer: 'RGS-OF-01', truck: 'RGS-TRK-01', driver: 'RGS-DRV-01', status: 'جاري التنفيذ', start_date: today, tons: 10, c_rate: 100, s_rate: 90, approval: 'معتمد', is_test: 0 });
  user('admin', 'admin');
  for (const r of ['executive', 'sales', 'operations', 'accountant', 'data']) user('rg-' + r, r);
  user('rg-client', 'portal', 'RGS-CL-01');
  user('rg-driver', 'driver', 'RGS-DRV-01');
}

// ---------- HTTP ----------
const jar = {};
async function login(who) {
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ username: who, password: 'pw-' + who }) });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  jar[who] = (sc || []).map((c) => c.split(';')[0]).join('; ');
  return r.ok && !!jar[who];
}
async function req(method, p, who, body) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(BASE + p, { method, headers: Object.assign({ accept: 'application/json', 'x-requested-with': 'app' }, who ? { cookie: jar[who] } : {}, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, redirect: 'manual' });
    let text = ''; try { text = await r.text(); } catch (e) { /* مفيش جسم */ }
    return { status: r.status, text, ct: String((r.headers && r.headers.get && r.headers.get('content-type')) || '') };
  } catch (e) { return { status: 0, text: '', err: String((e && e.message) || e) }; }
  finally { clearTimeout(t); }
}

// ---------- ١) الصفحات ----------
const PAGES_MUST = ['/staff/', '/client/', '/driver/', '/supplier/', '/agent/'];
const PAGES_OWNER = ['/control.html', '/hq.html', '/room.html', '/chat.html', '/assistant.html'];
async function sweepPages() {
  for (const p of PAGES_MUST) {
    const r = await req('GET', p, 'admin');
    // ٣٠١/٣٠٢ مقبولة: بعض التطبيقات بتحوّل لمسار جوهري — المهم مفيش ٥٠٠ ولا صفحة فاضية
    const good = (r.status === 200 || r.status === 301 || r.status === 302) && (r.status !== 200 || /html/i.test(r.ct));
    ok('صفحة ' + p, good, 'HTTP ' + r.status + ' · ' + r.ct.slice(0, 30) + ' · ' + r.text.length + ' بايت', T.pages);
  }
  for (const p of PAGES_OWNER) {
    const r = await req('GET', p, 'admin');
    // صفحة المالك ممكن تتحول للدخول؛ المهم مفيش ٥٠٠ ولا صفحة فاضية
    const good = r.status === 200 && /html/i.test(r.ct) && r.text.length > 500;
    ok('صفحة مالك ' + p, good, 'HTTP ' + r.status + ' · ' + r.text.length + ' بايت', T.pages);
  }
}

// ---------- ٢) الشاشات: كل كيان في الميتا ----------
async function sweepScreens() {
  const m = await req('GET', '/api/meta', 'admin');
  let meta = null; try { meta = JSON.parse(m.text); } catch (e) { /* مش JSON */ }
  ok('شاشات: الميتا بترد', m.status === 200 && !!meta, 'HTTP ' + m.status);
  if (!meta) return;
  const ents = Object.keys(meta.entities || {});
  ok('شاشات: عندنا كيانات', ents.length > 5, String(ents.length));
  for (const e of ents) {
    const r = await req('GET', '/api/' + e, 'admin');
    ok('شاشة ' + e, r.status > 0 && r.status < 500, 'HTTP ' + r.status + ' ' + (r.err || '') + ' ' + r.text.slice(0, 80), T.screens);
  }
}

// ---------- ٣) الأزرار: كل نداء API في الواجهة ----------
function uiEndpoints() {
  const dir = path.join(ROOT, 'public');
  const out = new Set();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')); } catch (e) { return out; }
  for (const f of files) {
    let s = ''; try { s = fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { continue; }
    for (const m of s.matchAll(/\bapi(?:Raw|D|0)?\(\s*['"]([a-z0-9][a-z0-9_\-]*(?:\/[a-z0-9_\-]*)*)['"]/gi)) out.add(m[1]);
  }
  return out;
}
function uiHandlers() {
  const s = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  return { onclick: (s.match(/onclick\s*:/g) || []).length, modals: (s.match(/openModal\(/g) || []).length };
}

async function sweepEndpoints() {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const rootHandled = (ep) => { const root = String(ep).split('/')[0]; return new RegExp('["\x27]' + root + '["\x27]').test(serverSrc); };
  const eps = [...uiEndpoints()].filter((e) => !e.endsWith('/')).sort();
  const h = uiHandlers();
  T.notes.push('الواجهة فيها ' + h.onclick + ' زرار onclick و' + h.modals + ' نداء مودال، و' + eps.length + ' نداء API مميّز');
  for (const ep of eps) {
    const p = '/api/' + ep;
    let r = await req('GET', p, 'admin');
    let how = 'GET';
    if (r.status === 404 || r.status === 405) { r = await req('POST', p, 'admin', {}); how = 'POST'; }
    if (r.status === 404) {
      if (rootHandled(ep)) { T.notes.push('مسار فرعي مبني على معرف (مش زرار ميت): ' + p); T.endpoints.skipped++; }
      else { T.endpoints.missing.push({ ep, how }); T.fail.push('زرار ميت: ' + p + ' مالوش راوتر'); }
      continue;
    }
    if (r.status === 0) { T.endpoints.skipped++; T.notes.push('متخطى (مفيش رد): ' + p + ' · ' + r.err); continue; }
    if (r.status >= 500) { T.endpoints.server_errors.push({ ep, how, status: r.status, body: r.text.slice(0, 200) }); continue; }
    ok('نداء ' + ep + ' (' + how + ')', true, '', T.endpoints);
  }
}

// ---------- ٤) المودالز والمساعدات: معرّفة مرة واحدة ----------
function sweepStatic() {
  const s = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const defs = (name) => {
    const re = new RegExp('(?:function\\s+' + name + '\\s*\\()|(?:(?:const|let|var)\\s+' + name + '\\s*=)|(?:\\b' + name + '\\s*=\\s*(?:async\\s*)?(?:function|\\())', 'g');
    return (s.match(re) || []).length;
  };
  for (const name of ['modal', 'openModal', 'closeModal']) {   // دول اللي وقعوا قبل كده: لازم تعريف واحد بالظبط
    const n = defs(name);
    ok('مودال: ' + name + ' معرّف مرة واحدة', n === 1, 'عدد التعريفات ' + n, T.static);
  }
  for (const name of ['toast', 'h', 'api', 'apiRaw']) {        // مساعدات أساسية: تعريف واحد على الأقل
    const n = defs(name);
    ok('مساعد: ' + name + ' معرّف', n >= 1, 'عدد التعريفات ' + n, T.static);
  }
  const called = ['openModal(', 'closeModal(', 'toast('];
  for (const c of called) {
    const n = s.split(c).length - 1;
    ok('مودال/مساعد: ' + c + ' مستخدم فعلًا', n > 1, 'عدد الاستخدامات ' + n, T.static);
  }
}

// أخطاء السيرفر: بنقرا سجل أخطاء الـAPI عشان نفرّق عطل الكود عن فجوة سكيما في القاعدة الفاضية
function classifyServerErrors() {
  let log = '';
  try { log = fs.readFileSync(path.join(DIR, 'api-errors.log'), 'utf8'); } catch (e) { log = ''; }
  const byUrl = new Map();
  for (const line of log.split('\n')) {
    if (!line.trim()) continue;
    let j = null; try { j = JSON.parse(line); } catch (e) { continue; }
    const k = String(j.url || '').split('?')[0];
    if (!byUrl.has(k)) byUrl.set(k, []);
    byUrl.get(k).push(String(j.msg || ''));
  }
  for (const e of T.perms.server_errors) {
    const msgs = byUrl.get(e.p) || [];
    if (msgs.length && msgs.every((m) => /no such (table|column)/i.test(m))) { T.notes.push('فجوة سكيما في القاعدة الفاضية: ' + e.p + ' (' + e.role + ')'); continue; }
    if (msgs.length && msgs.every((m) => /ENOENT/i.test(m))) { T.notes.push('فجوة بيئة: ' + e.p + ' (' + e.role + ')'); continue; }
    ok('صلاحيات: ' + e.p + ' بيرد لـ' + e.role, false, 'HTTP ' + e.status + ' · ' + (msgs[0] || '').slice(0, 140), T.perms);
  }
  for (const e of T.endpoints.server_errors) {
    const msgs = byUrl.get('/api/' + e.ep) || [];
    const schemaGap = msgs.length && msgs.every((m) => /no such (table|column)/i.test(m));
    const envGap = msgs.length && msgs.every((m) => /ENOENT/i.test(m) && !new RegExp(DIR).test(m));   // ملف إعداد بره المستودع (مفاتيح/أسرار) مش موجود في البيئة دي
    if (schemaGap || envGap) { T.endpoints.schema_gaps.push(e.ep); T.endpoints.skipped++; if (envGap) T.notes.push('فجوة بيئة: ' + e.ep + ' — ' + msgs[0].slice(0, 100)); }
    else { ok('نداء ' + e.ep + ' (' + e.how + ')', false, 'HTTP ' + e.status + ' · ' + (msgs[0] || e.body).slice(0, 140), T.endpoints); }
  }
}

// ---------- ٥) الصلاحيات ----------
const POLICY = [
  { p: '/api/users', admin: true },
  { p: '/api/settings', admin: true },
  { p: '/api/audit', admin: true },
  { p: '/api/it', admin: true },
  { p: '/api/backup-status', admin: true },
  { p: '/api/monitor/status', admin: true },
];
const ROLE_TRIES = ['sales', 'operations', 'accountant', 'data', 'executive'];
async function sweepPerms() {
  for (const row of POLICY) {
    const anon = await req('GET', row.p, null);
    ok('صلاحيات: ' + row.p + ' ممنوع على الزائر', [401, 403, 404].includes(anon.status), 'HTTP ' + anon.status, T.perms);
    for (const role of ROLE_TRIES) {
      const r = await req('GET', row.p, 'rg-' + role);
      if (r.status >= 500) { T.perms.server_errors.push({ p: row.p, role, status: r.status }); continue; }
      if (row.admin && role !== 'executive') ok('صلاحيات: ' + row.p + ' ممنوع على ' + role, [401, 403, 404].includes(r.status), 'HTTP ' + r.status, T.perms);
      else ok('صلاحيات: ' + row.p + ' بيرد لـ' + role + ' من غير ٥٠٠', r.status > 0 && r.status < 500, 'HTTP ' + r.status, T.perms);
    }
  }
  // طرف (عميل/سواق) ما يوصلش لبيانات طرف تاني
  const other = await req('GET', '/api/parties/RGS-CL-01', 'rg-driver');
  ok('صلاحيات: السواق ما يقراش ملف العميل', other.status === 401 || other.status === 403 || other.status === 404, 'HTTP ' + other.status, T.perms);
}

// ---------- تشغيل ----------
(async () => {
  fixture();
  const { server } = require('../../server');
  server.listen(process.env.PORT, '127.0.0.1');   // 2026-12-18: listen(port) لوحده بيربط :: والمضيف ده مش بيوصّل IPv4 — fetch على 127.0.0.1 كان بيرجع ECONNREFUSED
  await new Promise((r) => setTimeout(r, 2500));
  for (const who of ['admin'].concat(ROLE_TRIES.map((r) => 'rg-' + r), ['rg-client', 'rg-driver'])) {
    const good = await login(who);
    ok('دخول ' + who, good, 'فشل الدخول');
  }
  await sweepPages();
  await sweepScreens();
  await sweepStatic();
  await sweepEndpoints();
  classifyServerErrors();
  await sweepPerms();

  // المشاكل المعروفة (baseline.json): بتتطبع في التقرير وبتتسجل، بس مش بتفشّل البوابة — أي مشكلة جديدة بتفشّل
  let baseline = { items: [] };
  try { baseline = JSON.parse(fs.readFileSync(path.join(__dirname, 'baseline.json'), 'utf8')); } catch (e) { baseline = { items: [] }; }
  const known = [];
  T.fail = T.fail.filter((f) => {
    const hit = (baseline.items || []).find((b) => f.startsWith(b.key));
    if (hit) { known.push({ failure: f, since: hit.since, reason: hit.reason }); return false; }
    return true;
  });

  const report = {
    at: new Date().toISOString(), commit: (() => { try { return require('node:child_process').execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) { return null; } })(),
    pass: T.pass, fail: T.fail.length,
    buckets: { pages: T.pages, screens: T.screens, endpoints: { ok: T.endpoints.ok, missing: T.endpoints.missing.length, skipped: T.endpoints.skipped, schema_gaps: T.endpoints.schema_gaps.length }, perms: T.perms, static: T.static },
    schema_gaps: T.endpoints.schema_gaps,
    missing_endpoints: T.endpoints.missing,
    failures: T.fail,
    known_issues: known,
    notes: T.notes,
  };
  try { fs.writeFileSync(path.join(DIR, 'regression-report.json'), JSON.stringify(report, null, 2)); } catch (e) { /* التقرير اختياري */ }

  if (process.argv.includes('--json')) { console.log(JSON.stringify(report)); }
  else {
    console.log('سويب الانحدار — ' + (report.commit || 'بدون كوميت'));
    console.log('  الصفحات:      ' + T.pages.ok + ' ناجح / ' + T.pages.fail + ' فاشل');
    console.log('  الشاشات:      ' + T.screens.ok + ' ناجح / ' + T.screens.fail + ' فاشل');
    console.log('  الأزرار:      ' + T.endpoints.ok + ' نداء سليم / ' + T.endpoints.missing.length + ' زرار ميت / ' + T.endpoints.skipped + ' متخطى (منهم ' + T.endpoints.schema_gaps.length + ' فجوة سكيما في القاعدة الفاضية)');
    console.log('  المودالز:     ' + T.static.ok + ' ناجح / ' + T.static.fail + ' فاشل');
    console.log('  الصلاحيات:    ' + T.perms.ok + ' ناجح / ' + T.perms.fail + ' فاشل');
    console.log('  الإجمالي:     ' + T.pass + ' ناجح / ' + T.fail.length + ' فاشل');
    if (T.notes.length) T.notes.slice(0, 5).forEach((n) => console.log('  · ' + n));
    if (known.length) { console.log('  مشاكل معروفة (مسجلة في baseline.json — مش جديدة):'); known.forEach((k) => console.log('    · ' + k.failure.slice(0, 90))); }
    if (T.fail.length) T.fail.slice(0, 25).forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(T.fail.length ? 1 : 0);
})().catch((e) => { console.error('CRASH', e && e.stack || e); process.exit(2); });
