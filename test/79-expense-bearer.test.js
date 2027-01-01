'use strict';
// ============================================================================
// بند ٧٩ · UJ-EXP-07 — «مين يتحمل المصروف»
//   المطلوب: مسؤول افتراضي لكل نوع مصروف · تحويل المسؤولية لطرف تاني بموافقة ·
//   سجل مين حوّل لمين وامتى · والمصروف يتحسب في حساب مين واضح في الشاشة والـAPI.
//   القاعدة: الوحدة هي الرحلة — كل الفحوصات على مستوى النقلة.
// التشغيل: node test/79-expense-bearer.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, label) => { try { fn(); ok(false, label, 'ما رفضش'); } catch (e) { ok(re ? re.test(String(e.message)) : true, label, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-79');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const ROOT = path.join(__dirname, '..');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const EB = require('../expbearer');
const RE = require('../roadexp');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');

const OPS = { username: 'ops1', role: 'operations' };
const OPS2 = { username: 'ops2', role: 'ops_mgr' };
const ACC = { username: 'acc1', role: 'accountant' };
const ACC2 = { username: 'acc2', role: 'acc_mgr' };
const SALES = { username: 'sal1', role: 'sales' };

// ---- تهيئة: نقلة + مصاريف ----
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-079','شركة النور','عميل مباشر')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-079','ط ب س 1234','متاحة')").run();
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DR-079','سيد علي','نشط')").run();
D.db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,status,date) VALUES('OF-079','CD-079','القاهرة','الإسكندرية','حديد','تم الاتفاق','2026-12-19')").run();
D.db.prepare("INSERT INTO operations(code,offer,start_date,status,truck,driver,cargo,tons,delivery_date) VALUES('OP-79-1','OF-079','2026-12-19','تم التسليم','TR-079','DR-079','حديد',28,'2026-12-20')").run();
D.db.prepare("INSERT INTO expenses(code,date,category,amount,bearer,details,status,requested_by,operation) VALUES('EXP-79-1','2026-12-20','بوابات',150,'','بوابة الدخول','بانتظار الاعتماد','ops1','OP-79-1')").run();
D.db.prepare("INSERT INTO expenses(code,date,category,amount,bearer,details,status,requested_by,operation) VALUES('EXP-79-2','2026-12-20','نثريات',80,'','شاي للسواق','بانتظار الاعتماد','ops1','OP-79-1')").run();
D.db.prepare("INSERT INTO expenses(code,date,category,amount,bearer,details,status,requested_by,operation) VALUES('EXP-79-3','2026-12-20','بوابات',200,'','بوابة الخروج','معتمد','ops1','OP-79-1')").run();

// ===== ١) المسؤول الافتراضي لكل نوع مصروف =====
ok(EB.defaultFor('كارتة الطريق') === 'على العميل', 'كارتة الطريق افتراضيًا على العميل', EB.defaultFor('كارتة الطريق'));
ok(EB.defaultFor('بوابات') === 'على العميل', 'بوابات افتراضيًا على العميل', EB.defaultFor('بوابات'));
ok(EB.defaultFor('نثريات') === 'على الشركة', 'نثريات افتراضيًا على الشركة', EB.defaultFor('نثريات'));
ok(EB.defaultFor('نوع جديد تمامًا') === 'على الشركة', 'نوع مش معروف → على الشركة', EB.defaultFor('نوع جديد تمامًا'));
ok(EB.BEARERS.length === 3 && EB.BEARERS.join('|') === RE.BEARERS.join('|'), 'قايمة «مين يتحمل» من مصدر واحد (roadexp.BEARERS)');
ok(EB.defaults().some((r) => r.category === 'بوابات' && r.bearer === 'على العميل' && r.source === 'افتراضي'), 'defaults() بتعرض افتراضي بوابات');

// ===== ٢) تعديل الافتراضي =====
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): التيست بيدوّر على النص الظاهر، والنص ده اتحوّل من العامية للفصحى في دفعات التحويل. اتحدّث المطلوب هنا للنص الجديد؛ مفيش منطق اتغيّر.
throws(() => EB.setDefault(ACC, 'بوابات', 'على الشريك'), /يجب أن يكون المسؤول/, 'قيمة مسؤول غير معروفة مرفوضة');
throws(() => EB.setDefault(ACC, '', 'على الشركة'), /اكتب نوع المصروف/, 'نوع مصروف فاضي مرفوض');
const sd = EB.setDefault(ACC, 'بوابات', 'على الشركة');
ok(sd.bearer === 'على الشركة' && sd.previous === 'على العميل', 'تعديل الافتراضي بيرجّع القديم والجديد', sd);
ok(EB.defaultFor('بوابات') === 'على الشركة', 'الافتراضي الجديد بيتقرا فورًا');
ok(EB.defaults().some((r) => r.category === 'بوابات' && r.source === 'مخصص'), 'defaults() بتميّز المخصص من الافتراضي');
EB.setDefault(ACC, 'بوابات', 'على العميل');

// ===== ٣) طلب تحويل المسؤولية =====
throws(() => EB.request(OPS, 'EXP-79-1', 'على المورد', 'قصير'), /١٠ أحرف/, 'سبب قصير مرفوض');
throws(() => EB.request(OPS, 'EXP-79-1', 'على العميل', 'العميل هو اللي طلب البوابة دي'), /متحمل بالفعل/, 'تحويل لنفس الطرف مرفوض');
const v1 = EB.request(OPS, 'EXP-79-1', 'على المورد', 'المورد هو اللي اتأخر في التحميل فالوقفة عليه');
ok(v1.pending === 1 && v1.transfers[0].status === 'بانتظار الموافقة', 'الطلب بيتسجل «بانتظار الموافقة»');
ok(v1.transfers[0].requested_by === 'ops1' && !!v1.transfers[0].requested_at, 'الطلب مسجّل مين طلبه وامتى');
throws(() => EB.request(OPS2, 'EXP-79-1', 'على الشركة', 'طلب تاني قبل ما الأول يتحسم'), /مفتوح/, 'طلب تاني قبل الحسم مرفوض');
ok(v1.bearer === 'على العميل', 'المصروف لسه على العميل لحد الموافقة');

// ===== ٤) الموافقة: دور مالي ومش اللي طلب =====
const trId = v1.transfers[0].id;
throws(() => EB.decide(SALES, trId, 'approve'), /دور مالي/, 'دور مش مالي مايعتمدش');
throws(() => EB.decide(ACC, trId, 'approve', '', false), /إقرار الطرف/, 'تحويل على المورد من غير إقراره مرفوض');
const done = EB.decide(ACC, trId, 'approve', 'المورد وافق على التحصيل', true, 'واتساب ٢٠٢٦-١٢-٢٠ ١٤:١٠');
ok(done.bearer === 'على المورد', 'بعد الموافقة المصروف اتحوّل على المورد', done.bearer);
ok(done.moved === true && done.transfers[0].status === 'مقبول', 'التحويل بقى «مقبول» و moved=true');
ok(done.transfers[0].decided_by === 'acc1' && !!done.transfers[0].decided_at && done.transfers[0].party_ok === true, 'السجل فيه مين وافق وامتى وإقرار الطرف');
ok(/واتساب/.test(done.transfers[0].party_ref), 'مرجع إقرار الطرف بيتسجل مع الموافقة', done.transfers[0].party_ref);
const rowAfter = D.db.prepare("SELECT bearer FROM expenses WHERE code='EXP-79-1'").get();
ok(rowAfter.bearer === 'على المورد', 'القيمة اتثبتت على صف المصروف نفسه (مش حساب لحظي)');
throws(() => EB.decide(ACC2, trId, 'approve'), /مفيش قرار تاني/, 'نفس الطلب مايتحسمش مرتين');

// ===== ٥) الرفض =====
const v2 = EB.request(ACC, 'EXP-79-3', 'على الشركة', 'الشركة هي اللي طلبت البوابة دي فعلًا');
throws(() => EB.decide(ACC2, v2.transfers[0].id, 'reject', ''), /سببًا مكتوبًا/, 'رفض من غير سبب مرفوض');
const rej = EB.decide(ACC2, v2.transfers[0].id, 'reject', 'البوابة على العميل حسب الاتفاق');
ok(rej.transfers[0].status === 'مرفوض' && rej.bearer === 'على العميل', 'الرفض مايغيّرش المسؤول', rej.bearer);

// ===== ٦) ملخص النقلة: مين يتحمل إيه =====
const b = EB.burden('OP-79-1');
ok(b.operation === 'OP-79-1' && b.rows.length === 3, 'ملخص النقلة بيجمع مصاريفها كلها', b.rows.length);
ok(b.totals['على المورد'].total === 150, 'إجمالي المورد = المصروف المحوّل عليه', b.totals['على المورد']);
ok(b.totals['على العميل'].total === 200, 'إجمالي العميل = البوابة المعتمدة', b.totals['على العميل']);
ok(b.totals['على الشركة'].total === 80, 'إجمالي الشركة = النثريات', b.totals['على الشركة']);
ok(b.totals['على العميل'].approved === 200 && b.totals['على الشركة'].pending === 80, 'الملخص بيفرّق المعتمد من المعلّق', b.totals);
ok(b.rows.find((r) => r.expense === 'EXP-79-1').moved === true && b.rows.find((r) => r.expense === 'EXP-79-1').moved_by === 'acc1', 'الصف بيوضّح مين حوّله');
ok(b.rows.find((r) => r.expense === 'EXP-79-2').default_bearer === 'على الشركة', 'الصف بيوضّح المسؤول الافتراضي لنوعه');
ok(b.client_name === 'شركة النور', 'ملخص النقلة فيه اسم العميل (محسوب من العرض)', b.client_name);

// ===== ٦ب) اللي طلب مايعتمدش طلبه — حتى لو دوره مالي =====
const v3 = EB.request(ACC, 'EXP-79-2', 'على العميل', 'العميل وافق إن النثريات تتحسب عليه في النقلة دي');
throws(() => EB.decide(ACC, v3.transfers[0].id, 'approve', '', true), /مايعتمدوش بنفسه/, 'اللي طلب مايعتمدش طلبه حتى لو محاسب');
const done2 = EB.decide(ACC2, v3.transfers[0].id, 'approve', 'العميل وافق على التحويل', true);
ok(done2.bearer === 'على العميل' && done2.transfers[0].decided_by === 'acc2', 'محاسب تاني (مدير حسابات) يعتمد التحويل', done2.bearer);
const b2 = EB.burden('OP-79-1');
ok(b2.totals['على العميل'].total === 280, 'بعد التحويل التاني إجمالي العميل ٢٨٠', b2.totals['على العميل']);

// ===== ٧) كشف مصاريف النقلة بيقرا المسؤول المحسوب =====
const trip = RE.tripExpenses('OP-79-1');
ok(trip.by_bearer['على المورد'].total === 150 && trip.by_bearer['على العميل'].total === 280, 'كشف النقلة بيجمّع على المسؤول الصحيح بعد التحويلين', trip.by_bearer);
ok(trip.expenses.every((r) => r.bearer), 'مفيش مصروف في الكشف من غير «مين يتحمل»');
D.db.prepare("INSERT INTO expenses(code,date,category,amount,bearer,details,status,requested_by,operation) VALUES('EXP-79-4','2026-12-20','بوابات',60,'','بوابة من غير مسؤول','بانتظار الاعتماد','ops1','OP-79-1')").run();
const trip2 = RE.tripExpenses('OP-79-1');
ok(trip2.expenses.find((r) => r.code === 'EXP-79-4').bearer === 'على العميل', 'مصروف قديم من غير مسؤول بياخد افتراضي نوعه');

// ===== ٨) الوصل في السيرفر والـmeta =====
ok(/require\('\.\/expbearer'\)\.route\(/.test(SERVER), 'server.js بيوصل موديول expbearer');
ok(/require\('\.\/expbearer'\)\.defaultFor\(out\.category\)/.test(SERVER), 'إنشاء مصروف من غير مسؤول بياخد الافتراضي وقت التسجيل');
ok(/opts:'expense_bearers',def:''/.test(META), 'حقل «مين يتحمل» مابقاش بيثبت «على الشركة» لكل مصروف جديد');

// ===== ٩) المسارات =====
const mk = (p, method, u, body) => { let out = null; const ctx = { p, method, u, url: new URL('http://x/'), req: {}, res: {}, send: (r, s, o) => { out = { status: s, body: o }; }, readBody: async () => body || {} }; return { ctx, got: () => out }; };
(async () => {
  let t = mk(['expense-bearer-defaults'], 'GET', OPS); await EB.route(t.ctx); ok(t.got().body.bearers.length === 3, 'GET /api/expense-bearer-defaults بيرجّع القوايم');
  t = mk(['expense-bearer-defaults'], 'POST', OPS, { category: 'بوابات', bearer: 'على الشركة' });
  let denied = false; try { await EB.route(t.ctx); } catch (e) { denied = /دور مالي/.test(e.message); }
  ok(denied, 'غير المالي مايعدّلش الافتراضي');
  t = mk(['operations', 'OP-79-1', 'burden'], 'GET', OPS); await EB.route(t.ctx); ok(t.got().body.totals['على المورد'].total === 150, 'GET /api/operations/:code/burden شغال');
  t = mk(['expenses', 'EXP-79-2', 'bearer'], 'GET', OPS); await EB.route(t.ctx); ok(t.got().body.default_bearer === 'على الشركة', 'GET /api/expenses/:code/bearer شغال');
  t = mk(['expense-transfers'], 'GET', OPS); await EB.route(t.ctx); ok(t.got().body.rows.length >= 2, 'GET /api/expense-transfers بيرجّع السجل');

  console.log('\n79: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
