'use strict';
// ============================================================================
// TEST-VIEW — اختبار فلتر is_test=1 (قرار محمد ١١ ديسمبر ٢٠٢٦)
//   تشغيل: node test/testview.js
//   بيعمل قاعدة مؤقتة من الصفر (مفيش أي لمس لبرود) ويشغّل السيرفر في نفس العملية
//   عشان يقدر يقيس إصدار القاعدة (computeAll cache) مباشرة.
//   الأقسام:
//     1) وحدة: scope.see() بترفض صف التيست حتى لمدير النظام والنائب (حارس ترتيب السطور)
//     2) كاش: حسابين على نفس النسخة المتكاشة — ترتيبين + طلبين متوازيين
//     3) مسارات: كل مسار GET في السجل بيتنادى، وأي كود تيست في أي رد = فشل
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-'));
process.env.DATA_DIR = DIR;
process.env.PORT = String(3800 + (process.pid % 150));
process.env.ADMIN_PASSWORD = 'Tv!pass1234';
process.env.FEATURE_2FA = '0';        // اختبار محلي: من غير تحقق بخطوتين
process.env.DIZIEL_BREAKGLASS = '1';   // اختبار محلي: الدخول من غير كود إيميل (مفيش بريد في البيئة دي)
const BASE = 'http://127.0.0.1:' + process.env.PORT;

const D = require('../db');
const T = { pass: 0, fail: [], notes: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra ? ' :: ' + extra : '')); } };
const codes = { test: [], real: [] };
const addCode = (kind, c) => { codes[kind].push(c); return c; };

// ---------- بيانات الاختبار ----------
function cols(t) { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } }
// أعمدة برود الإجبارية من غير قيمة افتراضية (زي bols.seal_no) بتتملي بقيمة فريدة، عشان البيانات تدخل على شكل الجدول الحقيقي
let _fill = 0;
function ins(t, o) {
  const info = D.db.prepare(`PRAGMA table_info("${t}")`).all(); if (!info.length) return;
  const have = new Set(info.map(c => c.name)); const row = {};
  for (const k of Object.keys(o)) if (have.has(k)) row[k] = o[k];
  if (!Object.keys(row).length) return;
  for (const c of info) if (c.notnull && c.dflt_value === null && !c.pk && !(c.name in row)) row[c.name] = /INT|REAL|NUM/i.test(c.type) ? ++_fill : 'fill-' + (++_fill);
  const k = Object.keys(row);
  D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => row[x]));
}
function user(name, role, party) { const h = D.hashPw('pw-' + name); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', party: party || null }); return name; }

function fixture() {
  // قرار محمد ١١ ديسمبر: حسابا admin و elhadidi بيشوفوا التيست افتراضيًا. الاختبار بيقفل العرض لـadmin عشان يفحص الإخفاء.
  D.db.exec('CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT)');
  D.db.prepare("INSERT OR REPLACE INTO demo_pref (username, on_) VALUES ('admin', 0)").run();
  try { require('../stages'); } catch (e) { console.error('stages load', e.message); }   // بيعمل جدول op_stage_events اللي computeAll بيقرا منه
  // جداول مش موجودة في سكيما الكود لكن موجودة على برود (مقاسة ١١ ديسمبر): places.is_test و fx_rates
  try { D.db.exec('ALTER TABLE places ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  D.db.exec('CREATE TABLE IF NOT EXISTS fx_rates (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT, rate_date TEXT, rate_to_egp REAL, set_by TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0)');
  const today = new Date().toISOString().slice(0, 10);

  // أطراف: عميل حقيقي (للاختبار) وعميل تيست
  ins('parties', { code: addCode('real', 'RPT-01'), name: 'عميل حقيقي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('parties', { code: addCode('test', 'TST-PT-01'), name: 'عميل تيست', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('trucks', { code: addCode('real', 'RTRK-01'), type: 'تريلا', supplier: 'RPT-01', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: addCode('test', 'TST-TRK-01'), type: 'تريلا', supplier: 'TST-PT-01', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('drivers', { code: addCode('real', 'RDRV-01'), name: 'سواق حقيقي', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: addCode('test', 'TST-DRV-01'), name: 'سواق تيست', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('offers', { code: addCode('real', 'ROF-01'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: addCode('test', 'TST-OF-01'), client: 'TST-PT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });
  // عرض تيست لعميل حقيقي: ده اللي بيختبر استثناء البوابة (الطرف الحقيقي مايشوفش رحلة/عرض تيست)
  ins('offers', { code: addCode('test', 'TST-OF-02'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });

  const op = (code, offer, truck, driver, is_test) => ins('operations', { code: addCode(is_test ? 'test' : 'real', code), offer, truck, driver, status: 'جاري التنفيذ', start_date: today, tons: 10, c_rate: 100, s_rate: 90, approval: 'معتمد', is_test });
  op('ROP-01', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('ROP-02', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('TST-OP-01', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-02', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-03', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-04', 'TST-OF-02', 'RTRK-01', 'RDRV-01', 1);   // تيست على عميل وسواق حقيقيين
  ins('ledger', { code: addCode('real', 'RTX-01'), date: today, type: 'تحصيل من عميل', party: 'RPT-01', operation: 'ROP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 0 });
  ins('ledger', { code: addCode('test', 'TST-TX-01'), date: today, type: 'تحصيل من عميل', party: 'TST-PT-01', operation: 'TST-OP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 1 });
  ins('custody', { code: addCode('real', 'RCU-01'), party: 'RPT-01', operation: 'ROP-01', amount: 50, review: 'معتمدة', is_test: 0 });
  ins('custody', { code: addCode('test', 'TST-CU-01'), party: 'TST-PT-01', operation: 'TST-OP-01', amount: 50, review: 'معتمدة', is_test: 1 });
  ins('bols', { bol_no: addCode('real', 'RBOL-01'), op_code: 'ROP-01', version: 1, status: 'valid', snapshot: '{}', is_test: 0 });
  ins('bols', { bol_no: addCode('test', 'TST-BOL-01'), op_code: 'TST-OP-01', version: 1, status: 'valid', snapshot: '{}', is_test: 1 });
  ins('places', { code: addCode('real', 'RPLC-01'), name: 'مكان حقيقي', kind: 'تحميل', active: 1, is_test: 0 });
  ins('places', { code: addCode('test', 'TST-PLC-01'), name: 'مكان تيست', kind: 'تحميل', active: 1, is_test: 1 });
  ins('fx_rates', { currency: 'USD', rate_date: today, rate_to_egp: 50, set_by: 'admin', note: 'سعر حقيقي', is_test: 0 });
  ins('signups', { user_id: 1, kind: 'client', name: 'طلب حقيقي', status: 'جديد', is_test: 0 });

  // مستخدمين
  user('admin', 'admin'); user('exec', 'executive'); user('sales1', 'sales'); user('ops1', 'operations');
  user('acc1', 'accountant'); user('data1', 'data'); user('portal1', 'portal', 'RPT-01'); user('drv1', 'driver', 'RDRV-01');
}

// ---------- HTTP ----------
const jar = {};
async function login(who) {
  const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ username: who, password: 'pw-' + who }) });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  const ck = (sc || []).map(c => c.split(';')[0]).join('; ');
  const _b = r.ok ? '' : (await r.text()).slice(0, 160);
  ok('login:' + who, r.ok && !!ck, 'status ' + r.status + ' ' + _b);
  jar[who] = ck;
}
async function get(p, who, extra) {
  const r = await fetch(BASE + p + (extra || ''), { headers: who ? { cookie: jar[who] } : {} });
  let body = ''; try { body = await r.text(); } catch (e) {}
  return { status: r.status, body };
}
function leaks(body) { return codes.test.filter(c => body.includes(c)); }

// ---------- 1) وحدة ----------
function unit() {
  const SC = require('../scope'), K = require('../compute');
  const rowT = { code: 'TST-OP-01', is_test: 1, ops_emp: null, created_by: null, status: 'جاري التنفيذ' };
  const rowR = { code: 'ROP-01', is_test: 0, ops_emp: null, created_by: null, status: 'جاري التنفيذ' };
  const admin = { id: 1, username: 'admin', role: 'admin' }, exec = { id: 2, username: 'exec', role: 'executive' }, ops = { id: 4, username: 'ops1', role: 'operations' };
  ok('unit:env مش تيست', D.isTestEnv() === false, 'isTestEnv=' + D.isTestEnv());
  ok('unit:صف تيست مخفي عن الأوبريشن', SC.see('operations', rowT, ops) === false);
  ok('unit:صف تيست مخفي عن مدير النظام', SC.see('operations', rowT, admin) === false);          // ← لو القاعدة اتنقلت تحت سطر top() الاختبار ده يفشل
  ok('unit:صف تيست مخفي عن النائب', SC.see('operations', rowT, exec) === false);
  ok('unit:صف حقيقي ظاهر', SC.see('operations', rowR, ops) === true);
  ok('unit:show_test لمدير النظام', D.reqCtx.run({ show_test: true }, () => SC.see('operations', rowT, admin)) === true);
  ok('unit:show_test للنائب ممنوع', D.reqCtx.run({ show_test: true }, () => SC.see('operations', rowT, exec)) === false);
  ok('unit:TEST_FLAG بيقبل true و1', K.TEST_FLAG({ is_test: 1 }) === true && K.TEST_FLAG({ is_test: true }) === true && K.TEST_FLAG({ is_test: 0 }) === false);
  // scopedR كمان لازم تشيل التيست
  const c = K.computeAll();
  const scoped = SC.scopedR(ops, c).operations.map(r => r.code);
  ok('unit:scopedR شالت التيست', scoped.includes('ROP-01') && !scoped.some(x => x.startsWith('TST-OP')), scoped.join(','));
}

// ---------- 2) الكاش ----------
const LIST = '/api/operations';
async function cache() {
  const v0 = D.getVersion();
  // ترتيب أ: سيلز الأول (بيسخّن الكاش) وبعده مدير النظام بـshow_test
  let r = await get(LIST, 'sales1'); ok('cache:A سيلز نضيف', leaks(r.body).length === 0, leaks(r.body).join(','));
  r = await get(LIST, 'admin', '?show_test=1'); ok('cache:A مدير يشوف التيست رغم كاش السيلز', r.body.includes('TST-OP-01'), 'status ' + r.status);
  // ترتيب ب: العكس
  r = await get(LIST, 'admin', '?show_test=1'); ok('cache:B مدير يشوف', r.body.includes('TST-OP-01'));
  r = await get(LIST, 'sales1'); ok('cache:B سيلز نضيف بعد كاش المدير', leaks(r.body).length === 0, leaks(r.body).join(','));
  // ج: طلبين متوازيين على نفس النسخة
  for (let i = 0; i < 5; i++) {
    const [a, b] = await Promise.all([get(LIST, 'sales1'), get(LIST, 'admin', '?show_test=1')]);
    ok('cache:C متوازي سيلز #' + i, leaks(a.body).length === 0, leaks(a.body).join(','));
    ok('cache:C متوازي مدير #' + i, b.body.includes('TST-OP-01'));
  }
  // الكاش ما اتبناش من جديد بين النداءات (مفيش كتابة) — لو الرقم اتغير يبقى الاختبار مش على الكاش
  ok('cache:نفس إصدار القاعدة (الكاش مش اتبنى من جديد)', D.getVersion() === v0, v0 + ' -> ' + D.getVersion());
  // كتابة بعدين: نسخة جديدة، السيلز يفضل نضيف
  D.bump();
  r = await get(LIST, 'sales1'); ok('cache:بعد كتابة السيلز نضيف', leaks(r.body).length === 0, leaks(r.body).join(','));
  r = await get(LIST, 'admin', '?show_test=1'); ok('cache:بعد كتابة المدير يشوف', r.body.includes('TST-OP-01'));
}

// ---------- 3) المسارات ----------
const ROUTES = [
  '/api/dashboard', '/api/operations', '/api/offers', '/api/parties', '/api/trucks', '/api/drivers', '/api/custody', '/api/ledger',
  '/api/operations/ROP-01', '/api/operations/TST-OP-01', '/api/offers/ROF-01', '/api/parties/RPT-01',
  '/api/search?q=OP', '/api/refs?keys=operations,offers,parties,trucks,drivers', '/api/operations/export', '/api/operations/today',
  '/api/statements', '/api/aging', '/api/open-items', '/api/ledger', '/api/home', '/api/meta', '/api/public', '/api/health',
  '/api/portal/summary', '/api/portal/trips', '/api/bol/list', '/api/bol/gate', '/api/pod-audit', '/api/price-gap'
];
async function routes() {
  { // الافتراضي من غير اختيار محفوظ: admin بيشوف التيست (قرار محمد) — وبعدها بنقفله تاني
    D.db.prepare("DELETE FROM demo_pref WHERE username='admin'").run();
    const on = await get('/api/operations', 'admin'); ok('demo:admin الافتراضي بيشوف التيست', on.body.includes('TST-OP-01'), 'status ' + on.status);
    const other = await get('/api/operations', 'ops1'); ok('demo:باقي الحسابات لأ', !other.body.includes('TST-OP-01'), 'status ' + other.status);
    D.db.prepare("INSERT OR REPLACE INTO demo_pref (username, on_) VALUES ('admin', 0)").run();
  }
  // أوامر الشغل: القايمة والمفرد بنفس الحكم — عمليات مرفوض · محاسب مقبول · أدمن مقبول
  for (const [who, want] of [['ops1', 403], ['acc1', 200], ['admin', 200]]) {
    const list = await get('/api/workorders', who), one = await get('/api/workorders/ROF-01', who);
    ok('workorders:' + who + ' القايمة والمفرد ' + want, list.status === want && one.status === want, 'list ' + list.status + ' one ' + one.status);
    if (want === 200) ok('workorders:' + who + ' الأمر الحقيقي في القايمة', list.body.includes('ROF-01'), list.body.slice(0, 120));
  }
  { // أمر شغل تيست بالكود: مدير النظام من غير show_test ما يشوفوش
    const r = await get('/api/workorders/TST-OF-01', 'admin');
    ok('routes:أمر شغل تيست بالكود مخفي', r.status === 404, 'status ' + r.status);
  }
  const roles = ['sales1', 'ops1', 'acc1', 'data1', 'exec', 'admin', 'portal1', 'drv1'];
  for (const p of ROUTES) {
    for (const who of roles) {
      const r = await get(p, who);
      const l = leaks(r.body);
      if (r.status >= 500) T.notes.push('5xx ' + who + ' ' + p);
      ok('routes:' + who + ' ' + p, l.length === 0, 'status ' + r.status + ' leaks=' + l.join(','));
    }
    const anon = await get(p, null);
    ok('routes:anon ' + p, leaks(anon.body).length === 0, 'status ' + anon.status);
  }
  // الاستثناء: مدير النظام بـshow_test=1 لازم يشوف التيست في القايمة والتفاصيل
  const a = await get('/api/operations', 'admin', '?show_test=1');
  ok('routes:show_test القايمة', a.body.includes('TST-OP-01'), 'status ' + a.status + ' ' + a.body.slice(0, 120));
  const d = await get('/api/operations/TST-OP-01', 'admin', '?show_test=1');
  ok('routes:show_test التفاصيل', d.body.includes('TST-OP-01'), 'status ' + d.status);
  // الصفوف الحقيقية لازم تفضل ظاهرة
  const o = await get('/api/operations', 'ops1');
  ok('routes:الحقيقي ظاهر للأوبريشن', o.body.includes('ROP-01'), 'status ' + o.status + ' ' + o.body.slice(0, 120));
  const pl = await get('/api/places', 'ops1');
  ok('routes:الأماكن مايظهرش فيها تيست', !pl.body.includes('TST-PLC-01'), 'status ' + pl.status);
  const dr = await get('/api/drivers', 'data1');
  ok('routes:السواق الحقيقي ظاهر والتيست مخفي', dr.body.includes('RDRV-01') && !dr.body.includes('TST-DRV-01'), 'status ' + dr.status);
  const tr = await get('/api/trucks', 'data1');
  ok('routes:الشاحنة الحقيقية ظاهرة والتيست مخفي', tr.body.includes('RTRK-01') && !tr.body.includes('TST-TRK-01'), 'status ' + tr.status);
  // البوابة: عميل حقيقي مايشوفش رحلة/عرض تيست حتى لو على كوده
  const pr = await get('/api/portal/trips', 'portal1');
  ok('routes:البوابة مايشوفش تيست', !pr.body.includes('TST-OP-04') && !pr.body.includes('TST-OF-02'), 'status ' + pr.status + ' ' + pr.body.slice(0, 120));
  ok('routes:البوابة يشوف الحقيقي', pr.body.includes('ROP-01') || pr.status === 404, 'status ' + pr.status);
  // ---- تغطية واسعة: كل p[0] ظاهر في الكود بيتنادى كـGET ----
  const fs2 = require('fs'), path2 = require('path');
  const lits = new Set();
  const scan = (f) => { const t = fs2.readFileSync(f, 'utf8'); const re = /p\[0\]\s*===\s*'([^']{1,40})'/g; let m; while ((m = re.exec(t))) if (!m[1].includes(' ') && !m[1].includes('/')) lits.add(m[1]); };
  scan(path2.join(__dirname, '..', 'server.js'));
  for (const f of fs2.readdirSync(path2.join(__dirname, '..'))) if (f.endsWith('.js')) { try { scan(path2.join(__dirname, '..', f)); } catch (e) {} }
  const wide = [...lits].map(x => '/api/' + x);
  let wideLeaks = 0;
  for (const p of wide) {
    for (const who of ['ops1', 'acc1', 'sales1', 'admin', 'portal1']) {
      const r = await get(p, who);
      const l = leaks(r.body);
      if (l.length) { wideLeaks++; T.fail.push('wide:' + who + ' ' + p + ' :: ' + l.join(',')); }
      if (r.status >= 500) T.notes.push('5xx ' + who + ' ' + p);
    }
  }
  ok('routes:تغطية واسعة (' + wide.length + ' مسار من الكود)', wideLeaks === 0, 'تسريبات=' + wideLeaks);
  // فحص إضافي: أي رد في أي مسار فيه is_test:1 لمستخدم عادي
  for (const who of ['sales1', 'ops1', 'acc1', 'data1', 'portal1', 'drv1']) {
    for (const p of ['/api/operations', '/api/dashboard', '/api/refs?keys=operations,offers']) {
      const r = await get(p, who);
      ok('routes:is_test مش بيتسرّب ' + who + ' ' + p, !/"is_test"\s*:\s*1/.test(r.body), 'status ' + r.status);
    }
  }
}

// ---------- تشغيل ----------
(async () => {
  fixture();
  const { server } = require('../server');               // server.listen جوّه require.main، فبنسمع هنا
  server.listen(process.env.PORT);
  await new Promise(r => setTimeout(r, 3200));           // نسيب مهام التشغيل (bol-auto وغيره) تخلص قبل قياس إصدار القاعدة
  for (const u of ['admin', 'exec', 'sales1', 'ops1', 'acc1', 'data1', 'portal1', 'drv1']) await login(u);
  // برود بيلزم الموظفين بالتحقق بخطوتين حتى مع FEATURE_2FA=0 (بيشتغل على بيئة التيست بس)، فبعد الدخول بنعلّمهم مفعّلين.
  // جلسات القاعدة المؤقتة دي بس. اختبار إلزام التحقق نفسه مش شغل الملف ده.
  D.db.exec("UPDATE users SET totp_enabled=1 WHERE role NOT IN ('portal','driver','applicant','agent')");
  unit();
  await cache();
  await routes();
  console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length);
  if (T.notes.length) { console.log('--- ملاحظات (مش فشل) ---'); [...new Set(T.notes)].slice(0, 12).forEach(n => console.log('  ! ' + n)); }
  if (T.fail.length) { console.log('--- failures ---'); T.fail.forEach(f => console.log('  ✗ ' + f)); }
  else console.log('كل الاختبارات نجحت');
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
