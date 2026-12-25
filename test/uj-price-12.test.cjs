'use strict';
// ============================================================================
// UJ-PRICE-12 — «متابعة الردود بلا اتصالات» (البند ٢٩٦)
//   كل طلب سعر بيتبعت لمورد بيفتح بند في شاشة المتابعات بحالة «مستني رد»،
//   وبيتقفل لوحده لما المورد يرد أو يعتذر، وبيبقى «متعطل» لو فات الميعاد.
//   من غير أي مكالمات: الشاشة هي اللي بتفكّر.
//   node test/uj-price-12.test.cjs
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-price12-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const FU = require('../followups');
const ROOT = path.join(__dirname, '..');

// نفس تعريف الجدول اللي بيعمله schemafix.js — الشاشة بتقفل لو الجدول مش موجود
D.db.exec("CREATE TABLE IF NOT EXISTS followups (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, party TEXT, owner TEXT, last_action TEXT, last_action_at TEXT, next_step TEXT, due_date TEXT, status TEXT NOT NULL DEFAULT 'مفتوح', evidence TEXT, created_at TEXT, updated_at TEXT)");

const iso = (h) => new Date(Date.now() + h * 3600000).toISOString();
const ins = (code, offer, supplier, status, deadline, reqH, repH) => D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,deadline,requested_by,requested_name,requested_at,replied_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(code, offer, supplier, status, deadline, 'sales1', 'أحمد المبيعات', iso(reqH), repH == null ? null : iso(repH), iso(reqH));

ins('SPQ-8101', 'OP-810', 'SP-1', 'بانتظار الرد', iso(20), -2, null);   // لسه في الميعاد
ins('SPQ-8102', 'OP-810', 'SP-2', 'تم الرد', iso(20), -5, -1);            // رد
ins('SPQ-8103', 'OP-811', 'SP-3', 'بانتظار الرد', iso(-3), -30, null);   // فات الميعاد

let sync = FU.syncQuotes();
ok(sync.ok && sync.rows === 3, 'المزامنة شافت ٣ طلبات سعر', JSON.stringify(sync));
ok(sync.open === 2 && sync.closed === 1, 'بندين مفتوحين وواحد مقفول', JSON.stringify(sync));

const row = (code) => D.db.prepare('SELECT * FROM followups WHERE evidence=?').get('supplier_quote:' + code);
const r1 = row('SPQ-8101');
ok(!!r1, 'طلب السعر بقى بند متابعة تلقائي');
ok(r1 && r1.status === 'مستني رد', 'حالة البند «مستني رد» لحد ما المورد يرد', r1 && r1.status);
ok(r1 && r1.party === 'SP-1', 'البند مربوط بالمورد نفسه', r1 && r1.party);
ok(r1 && r1.owner === 'أحمد المبيعات', 'المسؤول هو اللي بعت الطلب', r1 && r1.owner);
ok(r1 && r1.evidence === 'supplier_quote:SPQ-8101', 'البند شايل رقم طلب السعر كإثبات', r1 && r1.evidence);
ok(r1 && r1.due_date && /^\d{4}-\d{2}-\d{2}$/.test(r1.due_date), 'تاريخ الاستحقاق = ميعاد رد المورد', r1 && r1.due_date);
ok(r1 && /بدون مكالمات|من غير مكالمات|من غير مكالمات/.test(r1.next_step + r1.last_action), 'الخطوة الجاية متابعة من النظام من غير مكالمات', r1 && r1.next_step);

const r2 = row('SPQ-8102');
ok(r2 && r2.status === 'مقفول', 'المورد اللي رد — البند بيتقفل لوحده', r2 && r2.status);
ok(r2 && r2.last_action && r2.last_action.length > 5, 'وقت الرد متسجل في البند', r2 && r2.last_action);

const r3 = row('SPQ-8103');
ok(r3 && r3.status === 'متعطل', 'الطلب اللي فات ميعاده — البند «متعطل»', r3 && r3.status);

// التكرار مايعملش صفوف مكررة
const before = D.db.prepare('SELECT COUNT(*) n FROM followups').get().n;
sync = FU.syncQuotes();
const after = D.db.prepare('SELECT COUNT(*) n FROM followups').get().n;
ok(before === after, 'المزامنة التانية مابتكررش الصفوف', before + ' → ' + after);
ok(sync.changed === 0, 'ولا حالة اتغيرت من غير سبب', sync.changed);

// الرد اليدوي بيقفل البند
FU.closeQuote('SPQ-8101', 'رد المورد بسعر 4500');
ok(row('SPQ-8101').status === 'مقفول', 'تسجيل الرد بيقفل بند المتابعة');
ok(FU.closeQuote('SPQ-9999', 'مفيش') === null, 'إغلاق بند مش موجود مابيعملش حاجة');

// الشاشة نفسها بترجّع البنود + نتيجة المزامنة
const call = async (p, method, user) => {
  let out = null, code2 = 0;
  const send = (res, c2, o) => { code2 = c2; out = o; };
  const bad2 = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
  let handled = false; let err = null;
  try { handled = await FU.route({ req: { url: '/api/followups', headers: { 'x-requested-with': 'app' } }, res: {}, p, method, u: user, send, readBody: async () => ({}), bad: bad2, forbid }); } catch (e) { err = e; code2 = e.status || 500; }
  return { handled, code: code2, out, err };
};
(async () => {
  const r = await call(['followups'], 'GET', { username: 'ops1', role: 'operations' });
  ok(r.handled && r.out && Array.isArray(r.out.rows), 'شاشة المتابعات بترجع صفوف');
  ok(r.out && r.out.rows.some((x) => /طلب سعر OP-810/.test(x.title)), 'بنود ردود الموردين ظاهرة في الشاشة');
  ok(r.out && r.out.quotes_sync && r.out.quotes_sync.ok, 'الشاشة بتزامن ردود الموردين قبل العرض', JSON.stringify(r.out && r.out.quotes_sync));
  const denied = await call(['followups'], 'GET', { username: 'c1', role: 'client' });
  ok(denied.code === 403, 'حساب عميل مايشوفش الشاشة');

  // الوصل في مسار الكتابة: إنشاء الطلب بيربط، والرد بيقفل
  const qsrc = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
  ok(/FU\.upsertQuoteFollowup\(\{ code: x\.code/.test(qsrc), 'طلب عرض السعر بيفتح بند متابعة وقت الإنشاء (quotes.js requestFrom)');
  ok(qsrc.indexOf('FU.upsertQuoteFollowup({ code: x.code') < qsrc.indexOf('return { created, skipped };'), 'الربط جوه requestFrom قبل الرجوع — مش كود ميت');
  ok(/closeQuote\(q\.code, 'رد المورد/.test(qsrc), 'رد المورد أو اعتذاره بيقفل البند (quotes.js applyReply)');
  ok(qsrc.indexOf("closeQuote(q.code, 'رد المورد: اعتذار عن الطلب')") < qsrc.indexOf('return { ok: true, status: ST.declined };'), 'إغلاق بند الاعتذار قبل رجوع الدالة — مش كود ميت');
  ok(/closeQuote\(q\.code, 'الطلب اتقفل'\)/.test(qsrc), 'إغلاق الطلب بيقفل بنود متابعته');
  ok(/syncQuotes\(\)/.test(qsrc), 'المزامنة شغالة على مؤقّت عروض الأسعار');

  console.log(fail ? '\nFAILED UJ-PRICE-12 — ' + fail + '/' + (pass + fail) : '\nOK UJ-PRICE-12 — ' + pass + '/' + pass + ' فحص: ردود الموردين بتتابع نفسها في الشاشة');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
