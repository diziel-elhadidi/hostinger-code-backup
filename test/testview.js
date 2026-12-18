'use strict';
// ============================================================================
// TEST-VIEW — اختبار فلتر is_test=1 (قرار محمد ١١ ديسمبر ٢٠٢٦)
//   تشغيل: node test/testview.js
//   ينشئ قاعدة مؤقتة من الصفر (لا أي لمس لبرود) ويشغّل السيرفر في نفس العملية
//   حتى يستطيع قياس إصدار القاعدة (computeAll cache) مباشرة.
//   الأقسام:
//     1) وحدة: scope.see() بترفض صف التيست حتى لمدير النظام والنائب (حارس ترتيب السطور)
//     2) كاش: حسابين على نفس النسخة المتكاشة — ترتيبين + طلبين متوازيين
//     3) مسارات: كل مسار GET في السجل بيتنادى، وأي كود تيست في أي رد = فشل
// ============================================================================
// 2026-12-19 (أمر main): التيست بيحمي الفلتر، فلازم يشغّل مفتاحه. الفلتر في db.js:752 شغال بـFORCE_TEST_FILTER=1 بس.
process.env.FORCE_TEST_FILTER = '1';
const path = require('path'), fs = require('fs'), os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tv-'));
process.env.DATA_DIR = DIR;
process.env.PORT = String(3800 + (process.pid % 150));
// 2026-12-19 (أمر main): مفيش أطلال — المجلد المؤقت بيتشال على أي مسار خروج (sync، جوه 'exit').
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } });
process.env.ADMIN_PASSWORD = 'Tv!pass1234';
process.env.FEATURE_2FA = '0';        // اختبار محلي: من غير تحقق بخطوتين
process.env.DIZIEL_BREAKGLASS = '1';   // اختبار محلي: الدخول دون كود إيميل (لا بريد في هذه البيئة)
const BASE = 'http://127.0.0.1:' + process.env.PORT;

// 2026-12-19 (أمر main): السكيما من المصدر القانوني (schemaboot = schema.sql + schema-cols.json) على قاعدة **فاضية قبل** require('../db').
// اليدوي كان بيسيب جدول/عمود ناقص كل مرة (deleted_rows → dev_plans → code).
const _boot = (() => {
  const { DatabaseSync } = require('node:sqlite');
  const db0 = new DatabaseSync(path.join(DIR, 'app.db'));
  try { return require('../schemaboot').applyOn(db0); } finally { try { db0.close(); } catch (e) { } }
})();
console.log('[schemaboot] createdTables=' + _boot.createdTables + ' createdOther=' + _boot.createdOther + ' colsAdded=' + _boot.colsAdded + ' failed=' + ((_boot.failed || []).length) + ((_boot.failed || []).length ? ' :: ' + JSON.stringify(_boot.failed.slice(0, 3)) : ''));

const D = require('../db');
// 2026-12-19: حارس — لو الفلتر مااتفعّلش، التيست يفشل بصوت عالي بدل ما يعدّي وهو مش بيفحص حاجة.
const _FILTER_ON = (typeof D.testFilterOn === 'function') ? D.testFilterOn() : null;
const T = { pass: 0, fail: [], notes: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra ? ' :: ' + extra : '')); } };
const codes = { test: [], real: [] };
const addCode = (kind, c) => { codes[kind].push(c); return c; };

// ---------- بيانات الاختبار ----------
function cols(t) { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } }
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length) return; D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); }
// 2026-12-19: سكيما المصدر فيها email_verified DEFAULT 0، وبوابة need_staff_email في server.js بتمنع أي دخول من غير إيميل متحقَّق منه.
function user(name, role, party) { const h = D.hashPw('pw-' + name); ins('users', { username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@gmail.com', email_verified: 1, party: party || null }); return name; }

function fixture() {
  try { require('../stages'); } catch (e) { console.error('stages load', e.message); }
  // 2026-12-19: جداول بتتعمل lazily في موديولاتها — لازم تتحمّل قبل أي راوت بيقراها (dev_plans في devplan.js).
  for (const m of ['../devplan', '../decismap']) { try { require(m); } catch (e) { console.error('lazy table load ' + m, e.message); } }   // ينشئ جدول op_stage_events الذي يقرأ منه computeAll
  // جداول غير موجودة في سكيما الكود لكن موجودة على برود (مقاسة ١١ ديسمبر): places.is_test و fx_rates
  try { D.db.exec('ALTER TABLE places ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  const today = new Date().toISOString().slice(0, 10);

  // أطراف: عميل حقيقي (للاختبار) وعميل تيست
  ins('parties', { code: addCode('real', 'RPT-01'), name: 'عميل حقيقي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  // 2026-12-19: نطاقين مختلفين للكاش — RPT-01 ملك sales1 (created_by)، وRPT-02 مش بتاعه
  ins('parties', { code: addCode('real', 'RPT-02'), name: 'عميل تاني مش بتاع السيلز', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  D.db.prepare("UPDATE parties SET created_by='sales1' WHERE code='RPT-01'").run();
  { const _own = D.db.prepare("SELECT created_by FROM parties WHERE code='RPT-01'").get();
    if (!_own || _own.created_by !== 'sales1') throw new Error('fixture: created_by مش اتحفظ على parties — فحص الكاش هيبقى أعمى'); }
  ins('parties', { code: addCode('test', 'TST-PT-01'), name: 'عميل تيست', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('trucks', { code: addCode('real', 'RTRK-01'), type: 'تريلا', supplier: 'RPT-01', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: addCode('test', 'TST-TRK-01'), type: 'تريلا', supplier: 'TST-PT-01', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('drivers', { code: addCode('real', 'RDRV-01'), name: 'سواق حقيقي', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: addCode('test', 'TST-DRV-01'), name: 'سواق تيست', status: 'نشط', approval: 'معتمد', is_test: 1 });
  ins('offers', { code: addCode('real', 'ROF-01'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: addCode('real', 'ROF-02'), client: 'RPT-02', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: addCode('test', 'TST-OF-01'), client: 'TST-PT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });
  //   عرض تيست لعميل حقيقي: هذا ما يختبر استثناء البوابة (الطرف الحقيقي لا يرى رحلة/عرض تيست)
  ins('offers', { code: addCode('test', 'TST-OF-02'), client: 'RPT-01', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'بضاعة', tons: 10, date: today, status: 'تم الاتفاق', approval: 'معتمد', is_test: 1 });

  const op = (code, offer, truck, driver, is_test) => ins('operations', { code: addCode(is_test ? 'test' : 'real', code), offer, truck, driver, status: 'جاري التنفيذ', start_date: today, tons: 10, c_rate: 100, s_rate: 90, approval: 'معتمد', is_test });
  op('ROP-01', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('ROP-02', 'ROF-01', 'RTRK-01', 'RDRV-01', 0);
  op('ROP-03', 'ROF-02', 'RTRK-01', 'RDRV-01', 0);   // عميل مش بتاع sales1: المدير يشوفها والسيلز لأ
  op('TST-OP-01', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-02', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-03', 'TST-OF-01', 'TST-TRK-01', 'TST-DRV-01', 1);
  op('TST-OP-04', 'TST-OF-02', 'RTRK-01', 'RDRV-01', 1);   // تيست على عميل وسواق حقيقيين
  ins('ledger', { code: addCode('real', 'RTX-01'), date: today, type: 'تحصيل من عميل', party: 'RPT-01', operation: 'ROP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 0 });
  ins('ledger', { code: addCode('test', 'TST-TX-01'), date: today, type: 'تحصيل من عميل', party: 'TST-PT-01', operation: 'TST-OP-01', amount: 100, payment: 100, currency: 'EGP', is_test: 1 });
  ins('custody', { code: addCode('real', 'RCU-01'), party: 'RPT-01', operation: 'ROP-01', amount: 50, review: 'معتمدة', is_test: 0 });
  ins('custody', { code: addCode('test', 'TST-CU-01'), party: 'TST-PT-01', operation: 'TST-OP-01', amount: 50, review: 'معتمدة', is_test: 1 });
  // 2026-12-19: سكيما المصدر فيها NOT NULL على seal_no/verify_code/issued_by/issued_at — الفيكستشر لازم يملّيها.
  ins('bols', { bol_no: addCode('real', 'RBOL-01'), seal_no: 'S-R01', verify_code: 'VRFY-R01', op_code: 'ROP-01', version: 1, status: 'valid', snapshot: '{}', issued_by: 'admin', issued_at: new Date().toISOString(), is_test: 0 });
  ins('bols', { bol_no: addCode('test', 'TST-BOL-01'), seal_no: 'S-T01', verify_code: 'VRFY-T01', op_code: 'TST-OP-01', version: 1, status: 'valid', snapshot: '{}', issued_by: 'admin', issued_at: new Date().toISOString(), is_test: 1 });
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
  ok('unit:env ليس تيست', D.isTestEnv() === false, 'isTestEnv=' + D.isTestEnv());
  ok('unit:صف تيست مخفي عن الأوبريشن', SC.see('operations', rowT, ops) === false);
  ok('unit:صف تيست مخفي عن مدير النظام', SC.see('operations', rowT, admin) === false);          // ← لو القاعدة اتنقلت تحت سطر top() الاختبار ده يفشل
  ok('unit:صف تيست مخفي عن النائب', SC.see('operations', rowT, exec) === false);
  ok('unit:صف حقيقي ظاهر', SC.see('operations', rowR, ops) === true);
  ok('unit:show_test لمدير النظام', D.reqCtx.run({ show_test: true }, () => SC.see('operations', rowT, admin)) === true);
  ok('unit:show_test للنائب ممنوع', D.reqCtx.run({ show_test: true }, () => SC.see('operations', rowT, exec)) === false);
  ok('unit:TEST_FLAG بيقبل true و1', K.TEST_FLAG({ is_test: 1 }) === true && K.TEST_FLAG({ is_test: true }) === true && K.TEST_FLAG({ is_test: 0 }) === false);
  //   scopedR أيضًا يجب أن تزيل التيست
  const c = K.computeAll();
  const scoped = SC.scopedR(ops, c).operations.map(r => r.code);
  ok('unit:scopedR شالت التيست', scoped.includes('ROP-01') && !scoped.some(x => x.startsWith('TST-OP')), scoped.join(','));
  // 2026-12-19: الفخ اللي main طلبه — reqCtx.show_test بتحكم ظهور الصف للمدير بس، ومابتتخطاش فلتر SQL.
  // أي راوت جديد يعتمد عليها لوحده هيعرض صفر وهو فاكر نفسه شغال. الحارس ده يثبت الفرق.
  const _ctxShow = D.reqCtx.run({ show_test: true }, () => D.showTest());
  ok('unit:reqCtx.show_test مش مفتاح تخطي للفلتر', _ctxShow === false, 'showTest=' + _ctxShow);
  const _withShow = D.withTest(() => D.showTest());
  ok('unit:D.withTest هو المفتاح الوحيد للتخطي', _withShow === true, 'showTest=' + _withShow);
}

// ---------- 2) الكاش ----------
// 2026-12-19 (قرار main): `/api/operations` **مش** من الراوتس اللي بتدعم ?show_test=1.
//   اللي بيدعمه: payfields.js:147 (invoices) · journal.js (الدفتر) · statements.js:87,88 (trial-balance/income)
//   · app.js gl/entries · ولوحة التحكم server.js:990 — كلها مالية/لوحة. والفلتر نفسه في db.js:751
//   بيتخطّى بـD.withTest() بس (AsyncLocalStorage)، ومفيش راوت عمليات بينده عليها، وrewriteTestFilter
//   (db.js:795) مش بيقرأ show_test خالص. يعني على الراوت ده صفوف التيست مخفية عن الكل — وده الصح،
//   لأنه راوت غير مالي. الفحص هنا بقى على الحالة اللي بتهم:
//     (أ) التيست مخفي عن الكل على الراوت ده، (ب) الكاش المتكاش لا بيتسرب بين نطاق السيلز ونطاق المدير.
const LIST = '/api/operations';
const OP_SALES = 'ROP-01';        // عميل sales1 → السيلز والمدير يشوفوها
const OP_ADMIN_ONLY = 'ROP-03';   // عميل مش بتاع sales1 → المدير بس
async function cache() {
  const v0 = D.getVersion();
  const noTest = (b) => leaks(b).length === 0;
  // ترتيب أ: سيلز الأول (بيسخّن الكاش) وبعده مدير النظام
  let r = await get(LIST, 'sales1'); ok('cache:A سيلز نضيف', noTest(r.body), leaks(r.body).join(','));
  ok('cache:A سيلز يشوف عميله', r.body.includes(OP_SALES), 'status ' + r.status);
  ok('cache:A سيلز مايشوفش عميل غيره', !r.body.includes(OP_ADMIN_ONLY), 'status ' + r.status);
  r = await get(LIST, 'admin');
  ok('cache:A مدير يشوف الكل رغم كاش السيلز', r.body.includes(OP_SALES) && r.body.includes(OP_ADMIN_ONLY), 'status ' + r.status);
  ok('cache:A مدير مايشوفش التيست (بلا show_test)', !r.body.includes('TST-OP-01'), 'status ' + r.status);
  // ?show_test=1 على راوت غير مالي: لا يفتح التيست — سلوك مقصود، مش عيب (شوف التعليق فوق)
  r = await get(LIST, 'admin', '?show_test=1'); ok('cache:show_test لا يفتح التيست على راوت غير مالي', !r.body.includes('TST-OP-01'), 'status ' + r.status);
  // ترتيب ب: العكس — مدير الأول وبعده سيلز
  r = await get(LIST, 'admin'); ok('cache:B مدير يشوف الكل', r.body.includes(OP_ADMIN_ONLY));
  r = await get(LIST, 'sales1'); ok('cache:B سيلز نضيف بعد كاش المدير', noTest(r.body), leaks(r.body).join(','));
  ok('cache:B كاش المدير مايتسربش للسيلز', !r.body.includes(OP_ADMIN_ONLY), 'status ' + r.status);
  // ج: طلبين متوازيين على نفس النسخة
  for (let i = 0; i < 5; i++) {
    const [a, b] = await Promise.all([get(LIST, 'sales1'), get(LIST, 'admin')]);
    ok('cache:C متوازي سيلز #' + i, noTest(a.body) && !a.body.includes(OP_ADMIN_ONLY), leaks(a.body).join(','));
    ok('cache:C متوازي مدير #' + i, b.body.includes(OP_ADMIN_ONLY) && !b.body.includes('TST-OP-01'));
  }
  // الكاش لم يُبنَ من جديد بين النداءات (لا كتابة) — لو تغير الرقم فالاختبار ليس على الكاش
  ok('cache:نفس إصدار القاعدة (الكاش لم يُبنَ من جديد)', D.getVersion() === v0, v0 + ' -> ' + D.getVersion());
  //   كتابة بعد ذلك: نسخة جديدة، والنطاقين يفضلوا صح
  D.bump();
  r = await get(LIST, 'sales1'); ok('cache:بعد كتابة السيلز نضيف', noTest(r.body) && !r.body.includes(OP_ADMIN_ONLY), leaks(r.body).join(','));
  r = await get(LIST, 'admin'); ok('cache:بعد كتابة المدير يشوف الكل', r.body.includes(OP_ADMIN_ONLY) && !r.body.includes('TST-OP-01'));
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
  const roles = ['sales1', 'ops1', 'acc1', 'data1', 'exec', 'admin', 'portal1', 'drv1'];
  // قرار محمد ١٤ ديسمبر (demoPrefFor في server.js:976): مدير النظام بيشوف بيانات العرض افتراضيًا.
  // الراوتات دي مش في TEST_FILTER_TABLES (db.js:745: operations/places/trucks/drivers/offers/parties)،
  // فصفوف التيست بتوصل للأدمن عليها **بالتصميم**: custody و ledger جدولين مستقلين، و/api/search بيقرأ ledger.
  // ده مش تسريب — التسريب هو أي دور تاني يشوفها، أو الأدمن يشوفها لما demo_pref متسجّل on_=0.
  // dec-log و info-map كمان: قايمة القرارات/خريطة المعلومات بتقرأ جداولها الخاصة (sys_decisions, dec_proofs)
  // اللي مش في TEST_FILTER_TABLES، وبترجّع أكواد أطراف/دفتر كنصوص جوه صفوفها. والراوت نفسه للمالك/الأدمن بس
  // (server.js:2143 — غيرهم 403)، فالأدمن هو الوحيد اللي بيشوفها، وده قرار ١٤ ديسمبر.
  const DEMO_VISIBLE = ['/api/custody', '/api/ledger', '/api/search', '/api/dec-log', '/api/info-map'];
  const demoOkAdmin = (p) => DEMO_VISIBLE.some((x) => p === x || p.indexOf(x + '?') === 0);
  for (const p of ROUTES) {
    for (const who of roles) {
      const r = await get(p, who);
      const l = leaks(r.body);
      if (r.status >= 500) T.notes.push('5xx ' + who + ' ' + p);
      if (who === 'admin' && demoOkAdmin(p)) {
        ok('routes:admin عرض ' + p + ' (قرار ١٤ ديسمبر)', l.length > 0, 'status ' + r.status + ' — الأدمن لازم يشوف بيانات العرض على الراوت ده');
      } else {
        ok('routes:' + who + ' ' + p, l.length === 0, 'status ' + r.status + ' leaks=' + l.join(','));
      }
    }
    const anon = await get(p, null);
    ok('routes:anon ' + p, leaks(anon.body).length === 0, 'status ' + anon.status);
  }
  // /api/operations تحت الفلتر القسري في الـCI (FORCE_TEST_FILTER=1، db.js:753) فصفوف التيست مش بتوصله
  // حتى للأدمن — الفحص ده بيحمي **الفلتر**، ومش بيوصف برود: على الاستضافة الفلتر مقفول افتراضيًا
  // (المفتاح صريح)، فالأدمن على برود بيشوف الـ٩ عمليات كلها is_test=1 (EX-132b/c).
  const a = await get('/api/operations', 'admin', '?show_test=1');
  ok('routes:الفلتر القسري بيخفي التيست عن الأدمن على /api/operations', !a.body.includes('TST-OP-01'), 'status ' + a.status);
  const d = await get('/api/operations/TST-OP-01', 'admin', '?show_test=1');
  ok('routes:تفاصيل صف تيست مقفولة على /api/operations', !d.body.includes('TST-OP-01'), 'status ' + d.status);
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
      if (l.length && !(who === 'admin' && demoOkAdmin(p))) { wideLeaks++; T.fail.push('wide:' + who + ' ' + p + ' :: ' + l.join(',')); }
      if (r.status >= 500) T.notes.push('5xx ' + who + ' ' + p);
    }
  }
  ok('routes:تغطية واسعة (' + wide.length + ' مسار من الكود)', wideLeaks === 0, 'تسريبات=' + wideLeaks);
  // فحص إضافي: أي رد في أي مسار فيه is_test:1 لمستخدم عادي
  for (const who of ['sales1', 'ops1', 'acc1', 'data1', 'portal1', 'drv1']) {
    for (const p of ['/api/operations', '/api/dashboard', '/api/refs?keys=operations,offers']) {
      const r = await get(p, who);
      ok('routes:is_test لا يتسرّب ' + who + ' ' + p, !/"is_test"\s*:\s*1/.test(r.body), 'status ' + r.status);
    }
  }
  // ---- حارس demo_pref (قرار محمد ١٤ ديسمبر): الافتراضي مفتوح للأدمن، والقيمة المحفوظة بتغلبه ----
  // لو الإعداد اتقلب غلط، ده اللي بيمسك إن أدمن بقى يشوف بيانات عرض كأنها حقيقية أو العكس.
  D.db.exec('CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT)');
  D.db.prepare("INSERT INTO demo_pref (username,on_,at) VALUES ('admin',0,?) ON CONFLICT(username) DO UPDATE SET on_=0").run(new Date().toISOString());
  let g = await get('/api/custody', 'admin');
  ok('demo_pref: on_=0 → الأدمن مايشوفش بيانات العرض', leaks(g.body).length === 0, 'status ' + g.status + ' leaks=' + leaks(g.body).join(','));
  g = await get('/api/ledger', 'admin');
  ok('demo_pref: on_=0 → الـledger نضيف للأدمن', leaks(g.body).length === 0, 'status ' + g.status + ' leaks=' + leaks(g.body).join(','));
  D.db.prepare("UPDATE demo_pref SET on_=1 WHERE username='admin'").run();
  g = await get('/api/custody', 'admin');
  ok('demo_pref: on_=1 → الأدمن يشوف بيانات العرض تاني', leaks(g.body).length > 0, 'status ' + g.status);
}

// ---------- تشغيل ----------
(async () => {
  fixture();
  const { server } = require('../server');               // server.listen جوّه require.main، فبنسمع هنا
  server.listen(process.env.PORT);
  await new Promise(r => setTimeout(r, 3200));           // نسيب مهام التشغيل (bol-auto وغيره) تخلص قبل قياس إصدار القاعدة
  for (const u of ['admin', 'exec', 'sales1', 'ops1', 'acc1', 'data1', 'portal1', 'drv1']) await login(u);
  ok('مفتاح الفلتر FORCE_TEST_FILTER فعّل الفلتر', _FILTER_ON === true, 'testFilterOn=' + _FILTER_ON);
  unit();
  await cache();
  await routes();
  // 2026-12-19: البوابة بقت **إثبات سلوكي** بدل عدّاد الإحصاءات. السبب: db.js فيه ٣ تعيينات لـdb.prepare
  // (716/825/940) وmarksfilter.js:125 بيلف فوقهم بتعيين رابع — الفعّال آخر واحد، والعدّاد _tfStats بتاع لفّة
  // مش الفعّالة، فبيفضل صفر حتى وهو بيفلتر صح. العدّاد اتسجل في الملاحظات كتشخيص، مش كبوابة.
  try {
    const _codes = D.db.prepare('SELECT code FROM operations WHERE code IN (?,?)').all('ROP-01', 'TST-OP-01').map((r) => r.code);
    ok('الفلتر بيخفي صف التيست فعلًا (إثبات سلوكي)', _codes.includes('ROP-01') && !_codes.includes('TST-OP-01'), JSON.stringify(_codes));
  } catch (e) { ok('الفلتر بيخفي صف التيست فعلًا (إثبات سلوكي)', false, e.message); }
  try { const st = D.testFilterStats ? D.testFilterStats() : null; T.notes.push('filterStats (تشخيص) ' + JSON.stringify(st)); } catch (e) { T.notes.push('filterStats فشل ' + e.message); }
  console.log('\nPASS: ' + T.pass + '   FAIL: ' + T.fail.length);
  if (T.notes.length) { console.log('--- ملاحظات (ليست فشلًا) ---'); [...new Set(T.notes)].slice(0, 12).forEach(n => console.log('  ! ' + n)); }
  if (T.fail.length) {
    console.log('✗ FAILS(' + T.fail.length + '): ' + T.fail.join(' | ').slice(0, 340));
    console.log('--- failures ---'); T.fail.forEach(f => console.log('  ✗ ' + f));
  }
  else console.log('كل الاختبارات نجحت');
  process.exit(T.fail.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
