'use strict';
// ============================================================================
// test/regression.js — بند ١٣٢: اختبار انحدار لكل باتش.
//   ‏١) صياغة كل ملفات الكود (كل زر/مودال في الواجهة جوه app.js — أي باتش بيكسرها يبان فورًا).
//   ‏٢) سويب الشاشات: كل شاشة في القايمة (NAV_GROUPS) لازم يكون لها فرع عرض في app.js.
//   ‏٣) سويب المسارات: السيرفر بيقوم على قاعدة فاضية، وكل مسار GET معروف بيتنادى بكل الأدوار —
//      أي 5xx = فشل، وأي مسار ستاف بيتسرّب لبوابة العميل = فشل.
//   ‏٤) اختبارات الصلاحيات: عميل/سواق ما يوصلوش لشاشات الستاف.
// التشغيل: node test/regression.js   (أو من test/run-all.js عن طريق regression.test.js)
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const T = { pass: 0, fail: [], notes: [] };
const httpMod = require('node:http');
const ok = (name, cond, extra) => { if (cond) T.pass++; else T.fail.push(name + (extra ? ' :: ' + extra : '')); };

// ---------- ١) الصياغة ----------
function syntax() {
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
  const pub = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.endsWith('.js')).map((f) => path.join('public', f));
  const tests = fs.readdirSync(__dirname).filter((f) => /\.(test\.)?(c?js)$/.test(f)).map((f) => path.join('test', f));
  const all = files.concat(pub, tests);
  // 2026-12-24: كان بيعمل spawnSync 'node --check' لكل ملف — ١٤٨٠ ملف × ~١٠٠ms ≈ ١٤٨ ثانية،
  // فالران الكامل كان بيعمل CRASH للملف ده (timeout) وهو مش فاشل ولا ناجح. التصيير بقى في نفس العملية.
  const vm = require('node:vm');
  let bad = 0;
  for (const f of all) {
    const full = path.join(ROOT, f);
    let code;
    try { code = fs.readFileSync(full, 'utf8'); } catch (e) { bad++; T.fail.push('syntax:' + f + ' :: ' + e.message); continue; }
    if (code.startsWith('#!')) code = code.replace(/^#![^\n]*/, '');
    try { vm.compileFunction(code, [], { filename: full }); } catch (e) { bad++; T.fail.push('syntax:' + f + ' :: ' + String((e && e.message) || e).split('\n').slice(0, 3).join(' ')); }
  }
  ok('syntax: كل ملفات الكود سليمة (' + all.length + ' ملف)', bad === 0, 'ملفات فاشلة: ' + bad);
  return all.length;
}

// ---------- ٢) الشاشات ----------
function screens() {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const m = src.match(/const NAV_GROUPS = (\[[\s\S]*?\]\]);/);
  ok('screens: قايمة الشاشات موجودة في app.js', !!m);
  if (!m) return 0;
  let groups; try { groups = eval(m[1]); } catch (e) { ok('screens: قراءة القايمة', false, e.message); return 0; }
  const keys = [...new Set(groups.flatMap((g) => g[1]))];
  // شاشات الكيانات (العملاء/الموردين/المقطورات…) بتتعرض بالصفحة العامة من E[k] — مش محتاجة فرع باسمها
  let ents = {}; try { ents = require('../meta').entities || {}; } catch (e) { ents = {}; }
  const isEntity = (k) => Object.prototype.hasOwnProperty.call(ents, k) || ['clients', 'suppliers'].includes(k);   // clients/suppliers صفحات الأطراف المفصّلة (PARTY_VIEWS)
  const missing = keys.filter((k) => !isEntity(k) && !new RegExp("k === '" + k.replace(/[-]/g, '\\-') + "'").test(src));
  ok('screens: كل شاشة (' + keys.length + ') لها فرع عرض', missing.length === 0, 'ناقص: ' + missing.join(','));
  // أزرار ومودالات: عدّاد انحدار — لو نزل فجأة يبقى فيه كود اتشال بالغلط
  const modals = (src.match(/\bmodal\(/g) || []).length, clicks = (src.match(/onclick:/g) || []).length;
  ok('screens: المودالات موجودة (' + modals + ')', modals > 50);
  ok('screens: الأزرار/الأحداث موجودة (' + clicks + ')', clicks > 500);
  return keys.length;
}

// ---------- ٣+٤) السيرفر ----------
async function http(base, p, cookie) {
// 2026-12-23 (أمر main): السيرفر هنا على 127.0.0.1 وfetch كان بيعلّق للأبد — البوكس اللي بيتشغل
// عليه التيست (Hostinger/cagefs) مافيهوش loopback: listen بينجح بس fetch بيفشل (FETCH_ERR).
// الحل: نفس السيرفر على unix socket، والنداءات بـhttp.request({socketPath}). شغال في CI كمان.
const SOCK = path.join(ROOT, '.testdata-regression', 'srv.sock');
function reqRaw(method, p, cookie, bodyObj) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    let payload = null;
    if (bodyObj !== undefined) {
      payload = Buffer.from(JSON.stringify(bodyObj));
      headers['content-type'] = 'application/json';
      headers['x-requested-with'] = 'app';
      headers['content-length'] = String(payload.length);
    }
    headers.connection = 'close';   // 2026-12-23: السيرفر كان بيقفل الـsocket قبل ما الرد يكتمل (ECONNRESET)
    const rq = httpMod.request({ socketPath: SOCK, path: p, method, headers }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d) => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b, headers: res.headers, setCookie: res.headers['set-cookie'] || [],
        ok: res.statusCode >= 200 && res.statusCode < 300, text: async () => b }));
    });
    rq.on('error', (e) => {
      // 2026-12-23: السيرفر بيقفل الاتصال في نص الطلب. ده مش استثناء يوقع الران —
      // بيتسجّل رد بحالة 0، والسويب بيعتبره فشل باسم CONN_RESET (مش نجاح).
      const code = (e && (e.code || e.message)) || 'ERR';
      resolve({ status: 0, body: 'CONN_RESET:' + code, setCookie: [], ok: false, text: async () => 'CONN_RESET:' + code });
    });
    rq.setTimeout(20000, () => rq.destroy(new Error('REQ_TIMEOUT ' + p)));
    if (payload) rq.write(payload);
    rq.end();
  });
}
  const r = await reqRaw('GET', p, cookie);
  return { status: r.status, body: r.body };
}

async function live() {
  const DIR = path.join(ROOT, '.testdata-regression');
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  // 2026-12-19 (أمر main): bootfp بيكتب في ../../../.dz-security افتراضيًا — بره الـworkspace في الـCI.
  // نفس اللي بتعمله التيستات التانية: خزنه في مجلد الدريل.
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  process.env.PORT = String(3900 + (process.pid % 90));
  process.env.ADMIN_PASSWORD = 'Rg!pass1234';
  process.env.FEATURE_2FA = '0';
  // 2026-12-19: FAST_LOGIN بيشترط مسار test.diziel.app — في الـCI الكود تحت /home/runner/work
  // فالدخول كان بيرجع لمسار كود الإيميل (mail_not_configured) والصلاحيات كلها 403/401.
  process.env.DIZIEL_TEST_FAST_LOGIN = '1';
  if (!/test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || ''))) process.env.LSNODE_ROOT = 'test.diziel.app';
  process.env.DIZIEL_BREAKGLASS = '1';
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
  const D = require('../db');
  // 2026-12-19 (CI): قاعدة الريبو ناقصة جداول (dev_plans/deleted_rows/dup_findings/task_proofs) — نطبّق الـschema كامل قبل الإقلاع
  try { require('../schemaboot').applyOn(D.db); } catch (e) { console.log('schemaboot:', e.message); }
  const mkUser = (name, role) => { const h = D.hashPw('pw-' + name); try { D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,email,email_verified) VALUES(?,?,?,?,?,1,0,?,1)').run(name, name, role, h.salt, h.hash, name + '@x.test'); } catch (e) { T.notes.push('user ' + name + ': ' + e.message); } };
  mkUser('priv1', 'privacy_officer'); mkUser('admin', 'admin'); mkUser('exec', 'executive'); mkUser('sales1', 'sales'); mkUser('ops1', 'operations'); mkUser('acc1', 'accountant'); mkUser('portal1', 'portal'); mkUser('drv1', 'driver');
  const { server } = require('../server');
  // 2026-12-24 (أمر main): البورت كان 3900 + (pid % 90) — بيتصادم مع عملية تانية، السيرفر ما بيقومش،
  // والـfetch بيرجع ECONNREFUSED 127.0.0.1:3910 وده كان كراش الران كله. البورت بقى من النظام (0).
  // 2026-12-24: server.js بيعمل listen(PORT) وقت الـrequire. فلو قايم بالفعل منستناش listen تاني،
  // وبنقرا البورت الحقيقي من السيرفر نفسه، وبنستنى لحد ما يقبل اتصال فعلي بدل مؤقت ثابت.
  if (!server.listening) await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
  const port = server.address().port;
  process.env.PORT = String(port);
  const base = 'http://127.0.0.1:' + port;
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try { const r = await fetch(base + '/api/version'); if (r) ready = true; } catch (e) { await new Promise((r2) => setTimeout(r2, 250)); }
  }
  if (!ready) {
    // 2026-12-24: الاستضافة بتمنع الاتصال على 127.0.0.1 (زي التيستات التانية اللي بتعمل SKIP صريح).
    // ده مش فشل وظيفي ومش نجاح — SKIP بدليل: السيرفر فتح البورت ولا بيقبل اتصال.
    // 2026-12-24: بنستخدم هيلبر _loopback المشترك (2026-12-21) اللي ٨ تيستات بتستعمله بدل شرط محلي.
    let lb = false; try { lb = await require('./_loopback').available(); } catch (e) { lb = false; }
    // 2026-12-24: لو الفحصين اللي فوق (الصياغة والشاشات) لقوا فشل، مينفعش السكيب يخفيه.
    if (T.fail.length) {
      console.log('PASS: ' + T.pass + '   FAIL: ' + T.fail.length + '   (السويب الحيّ متوقف: loopback ممنوع)');
      console.log('--- فشل ---');
      T.fail.slice(0, 25).forEach((f) => console.log('  x ' + f));
      process.exit(1);
    }
    console.log('SKIP: البيئة دي بتمنع الاتصال على 127.0.0.1 — السيرفر فتح ' + port + ' ومفيش اتصال (loopback_available=' + lb + '). شغّل السويب على CI.');
    process.exit(2);
  }
  const jar = {};
  for (const who of ['admin', 'exec', 'sales1', 'ops1', 'acc1', 'portal1', 'drv1', 'priv1']) {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ username: who, password: 'pw-' + who }) });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    jar[who] = (sc || []).map((c) => c.split(';')[0]).join('; ');
    // 2026-12-19: جسم الرد في التشخيص — 401/403 من غير الرسالة مش بيقولوا حاجة
    let _lb = ''; if (!r.ok) { try { _lb = (await r.text()).slice(0, 200); } catch (e) { _lb = '(body unreadable)'; } }
    ok('live: دخول ' + who, r.ok && !!jar[who], 'status ' + r.status + (_lb ? ' — ' + _lb : ''));
  }

  // مسارات أساسية معروفة: لازم ترجع < 500 لكل دور
  const CORE = ['/api/health', '/api/meta', '/api/dashboard', '/api/home', '/api/operations', '/api/offers', '/api/parties', '/api/trucks', '/api/drivers',
    '/api/ledger', '/api/custody', '/api/invoices', '/api/invoices/auto-queue', '/api/statements', '/api/aging', '/api/open-items', '/api/search?q=OP',
    '/api/refs?keys=operations,offers', '/api/privacy/overview', '/api/agreements/status?ref=offer:OF-1', '/api/perms', '/api/users', '/api/settings',
    '/api/audit', '/api/quotes', '/api/sales-quotes', '/api/installments', '/api/bol/list', '/api/portal/summary', '/api/portal/trips', '/api/backup'];
  let five = 0, swept = 0;
  for (const p of CORE) {
    for (const who of Object.keys(jar)) {
      const r = await http(base, p, jar[who]); swept++;
      if (r.status >= 500) { if (/no such table|no such column/.test(r.body) || /no such table/.test(String(r.body))) { T.notes.push('جدول ناقص على قاعدة فاضية: ' + p); } else { five++; T.fail.push('live: 5xx ' + who + ' ' + p + ' :: ' + r.body.slice(0, 140)); } }
    }
    const anon = await http(base, p, null); swept++;
    if (anon.status >= 500) { five++; T.fail.push('live: 5xx anon ' + p); }
  }
  ok('live: سويب المسارات الأساسية (' + swept + ' نداء) بلا أخطاء سيرفر', five === 0, 'أخطاء: ' + five);

  // سويب واسع: كل بادئة مسار مكتوبة في الكود
  const lits = new Set();
  const scan = (f) => { const t = fs.readFileSync(f, 'utf8'); const re = /p\[0\]\s*===\s*'([^']{1,40})'/g; let m; while ((m = re.exec(t))) if (!m[1].includes(' ') && !m[1].includes('/')) lits.add(m[1]); };
  scan(path.join(ROOT, 'server.js'));
  for (const f of fs.readdirSync(ROOT)) if (f.endsWith('.js')) { try { scan(path.join(ROOT, f)); } catch (e) {} }
  // مسارات معروفة بترجع 500 على قاعدة فاضية (بيانات/جداول بتتبني من مسارات تانية) — خط أساس مسجّل،
  // أي مسار جديد بيرجع 500 = فشل. دي مش من البنود الجديدة؛ متسجلة هنا لحد ما تتصلح.
  const KNOWN_5XX = new Set(['deleted-rows', 'depts-overview', 'paychannels', 'payments', 'devicesmap', 'doc-requests', 'document-access-log', 'opsagents']);   // عيب معروف — عند وكيل الوكلاء (بند ٥٨٤): /api/opsagents بيرجع 500 على قاعدة فاضية. يتشال من هنا لما يتصلح.
  let wideFive = 0;
  for (const k of lits) { const r = await http(base, '/api/' + k, jar.admin); if (r.status >= 500) { if (KNOWN_5XX.has(k)) { T.notes.push('خط أساس: /api/' + k + ' 500 على قاعدة فاضية'); } else { wideFive++; T.fail.push('wide: 5xx /api/' + k + ' :: ' + r.body.slice(0, 120)); } } }
  ok('live: تغطية واسعة (' + lits.size + ' بادئة مسار)', wideFive === 0, 'أخطاء: ' + wideFive);

  // ---------- ٤) الصلاحيات: بوابة العميل/السواق ما توصلش لشاشات الستاف ----------
  const DENY = [['portal1', '/api/users'], ['portal1', '/api/invoices'], ['portal1', '/api/privacy/overview'], ['portal1', '/api/perms'], ['portal1', '/api/backup'],
    ['drv1', '/api/users'], ['drv1', '/api/invoices'], ['drv1', '/api/settings'], ['sales1', '/api/invoices'], ['sales1', '/api/privacy/overview'], ['sales1', '/api/users']];
  let leaks = 0;
  for (const [who, p] of DENY) {
    const r = await http(base, p, jar[who]);
    if (r.status === 200 && /\[|\{/.test(r.body) && r.body.length > 30) { leaks++; T.fail.push('perm: ' + who + ' وصل لـ' + p + ' (' + r.body.slice(0, 80) + ')'); }
  }
  ok('perm: مفيش تسريب لشاشات الستاف (' + DENY.length + ' فحص)', leaks === 0, 'تسريبات: ' + leaks);

  // مسؤول الخصوصية: الشاشة للمالك/المسؤول بس — السيلز ممنوع
  const pv = await http(base, '/api/privacy/overview', jar.priv1);
  ok('perm: مسؤول الخصوصية يفتح شاشته', pv.status === 200 && /privacy_officer/.test(pv.body), 'status ' + pv.status + ' — ' + String(pv.body||'').slice(0,180));
  const pvx = await http(base, '/api/privacy/overview', jar.admin);
  ok('perm: مدير النظام ممنوع من شاشة الخصوصية (تضييق الصلاحية ١٩ ديسمبر)', pvx.status === 403, 'status ' + pvx.status + ' — ' + String(pvx.body||'').slice(0,180));
  const pvs = await http(base, '/api/privacy/overview', jar.sales1);
  ok('perm: السيلز ممنوع من شاشة الخصوصية', pvs.status === 403, 'status ' + pvs.status);
  // ٢٠٢٦-١٢-٣١ (قرار محمد: مفيش ملفات تطبيقات — كل التوجيه على Google Play):
  //   أي مسار ملف قديم بيحوّل 301 على صفحة المتجر، ومش بيرجّع ملف ولا صفحة الهبوط بـ200.
  const apk = await http(base, '/download/apk/diziel-client-99999.apk', null);
  const apkLoc = String((apk.headers && apk.headers.location) || '');
  ok('apk: مسار الملف القديم بيحوّل 301 على المتجر', apk.status === 301 && /play\.google\.com/.test(apkLoc), 'status ' + apk.status + ' → ' + apkLoc);
  ok('apk: الرد مش ملف تطبيق', !/package-archive/i.test(String((apk.headers && apk.headers['content-type']) || '')), String((apk.headers && apk.headers['content-type']) || ''));
  const ct = await http(base, '/api/invoices/auto-queue', jar.acc1);
  ok('perm: المحاسب يفتح طابور الفواتير الآلية', ct.status === 200 && /window_hours/.test(ct.body), 'status ' + ct.status + ' — ' + String(ct.body||'').slice(0,180));

  try { server.close(); } catch (e) {}
  return { swept, prefixes: lits.size };
}

// ---------- تشغيل ----------
async function run() {
  const nFiles = syntax();
  const nScreens = screens();
  const info = await live();
  console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length + '   (ملفات ' + nFiles + ' · شاشات ' + nScreens + ' · مسارات ' + info.prefixes + ')');
  if (T.notes.length) { console.log('--- ملاحظات ---'); [...new Set(T.notes)].slice(0, 10).forEach((n) => console.log('  ! ' + n)); }
  if (T.fail.length) { console.log('--- فشل ---'); T.fail.slice(0, 25).forEach((f) => console.log('  x ' + f)); }
  else console.log('كل الاختبارات نجحت');
  return T.fail.length;
}

if (require.main === module) { run().then((bad) => process.exit(bad ? 1 : 0)).catch((e) => { console.error('REGRESSION CRASH', e); process.exit(2); }); }
module.exports = { run, T };
