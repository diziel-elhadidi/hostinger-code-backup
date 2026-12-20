'use strict';
// test/ujmisc-mt03.test.js — UJ-MT-03: أمر صيانة (فتح → تنفيذ → اعتماد تكلفة → قفل).
//   node test/ujmisc-mt03.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-mt03');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const MO = require('../maintorders');
D.db.prepare("INSERT INTO trucks(code,status) VALUES(?,?)").run('TR-100', 'متاحة');
D.db.prepare("INSERT INTO trucks(code,status) VALUES(?,?)").run('TR-200', 'متاحة');

const ops = { username: 'ops1', name: 'أوبريشن', role: 'operations' };
const acc = { username: 'acc1', name: 'محاسب', role: 'accountant' };
const sales = { username: 'sl1', name: 'سيلز', role: 'sales' };

// صفوف التيست بتتعلّم is_test=0 عشان فلتر التيست في الكويري ما يستبعدهاش (TEST-FILTER)
for (const _t of ['operations','offers','parties','trucks','drivers','ledger','expenses','content_items','campaigns','signups','incidents','projects']) { try { D.db.prepare('UPDATE ' + _t + ' SET is_test=0 WHERE is_test IS NULL').run(); } catch (e) { } }

// ===== ١) التحقق عند الفتح =====
throws(() => MO.create({}, ops), /كود العربية/, 'من غير كود عربية → مرفوض');
throws(() => MO.create({ truck: 'TR-999' }, ops), /مش موجودة/, 'عربية مش في الأسطول → مرفوض');
throws(() => MO.create({ truck: 'TR-100' }, ops), /نوع الصيانة/, 'من غير نوع صيانة → مرفوض');
throws(() => MO.create({ truck: 'TR-100', kind: 'زيت وفلاتر', parts_cost: -5 }, ops), /غير صحيحة/, 'تكلفة سالبة → مرفوض');

// ===== ٢) الفتح =====
const a = MO.create({ truck: 'TR-100', kind: 'زيت وفلاتر', description: 'تغيير زيت', odometer_km: 120000 }, ops);
ok(a.code === 'MO-0001' && a.status === 'مفتوح', 'أمر صيانة اتفتح بكود MO-0001 وحالة مفتوح', { code: a.code, status: a.status });
ok(a.opened_by === 'ops1' && a.truck === 'TR-100', 'الأمر مسجل بمين فتحه والعربية');
ok(MO.events(a.code).length === 1 && MO.events(a.code)[0].to_status === 'مفتوح', 'سجل الأمر بدأ بحركة «فتح»');

// ===== ٣) التقديم للاعتماد لازم تكلفة =====
throws(() => MO.move(a.code, 'submit', {}, ops), /أكبر من صفر/, 'تقديم للاعتماد من غير تكلفة → مرفوض');
ok(MO.move(a.code, 'start', {}, ops).status === 'قيد التنفيذ', 'start → قيد التنفيذ');
const sub = MO.move(a.code, 'submit', { parts_cost: 1500, labor_cost: 500, other_cost: 0 }, ops);
ok(sub.status === 'بانتظار الاعتماد' && sub.total_cost === 2000, 'تقديم بالتكلفة → بانتظار الاعتماد والإجمالي ٢٠٠٠', { s: sub.status, t: sub.total_cost });

// ===== ٤) الاعتماد بشري وبصلاحية مالية ومش اللي فتح الأمر =====
throws(() => MO.move(a.code, 'approve', {}, ops), /اعتماد تكلفة الصيانة/, 'دور التشغيل مايعتمدش التكلفة → مرفوض');
throws(() => MO.move(a.code, 'approve', {}, sales), /اعتماد تكلفة الصيانة/, 'دور غير مالي مايعتمدش → مرفوض');
// نفس الشخص اللي فتح الأمر وله دور مالي: برضه مايعتمدش نفسه
const selfOpen = MO.create({ truck: 'TR-200', kind: 'فرامل', parts_cost: 300 }, acc);
MO.move(selfOpen.code, 'start', {}, acc); MO.move(selfOpen.code, 'submit', { parts_cost: 300 }, acc);
throws(() => MO.move(selfOpen.code, 'approve', {}, acc), /مايعتمدش/, 'اللي فتح الأمر مايعتمدش تكلفته بنفسه حتى لو دوره مالي');
MO.move(selfOpen.code, 'cancel', { reason: 'اختبار', note: '' }, acc);
const acc2 = { username: 'acc2', name: 'محاسب تاني', role: 'accountant' };
const done = MO.move(a.code, 'approve', {}, acc2);
ok(done.status === 'منتهي' && done.approved_by === 'acc2' && done.closed_at, 'اعتماد من دور مالي تاني → منتهي ومسجل مين اعتمد', { s: done.status, by: done.approved_by });

// ===== ٥) تاريخ الصيانة بالكيلومترات يتكتب في نفس المصدر =====
ok(done.maint_row && done.maint_row.truck === 'TR-100' && done.maint_row.next_km > 120000, 'القفل بيسجل صيانة بالكيلومترات في truckmaint (مصدر واحد)', done.maint_row);
const tmRows = D.db.prepare("SELECT COUNT(*) n FROM truck_maint WHERE truck='TR-100'").get().n;
ok(tmRows === 1, 'صف واحد في truck_maint (مش مكرر)');

// ===== ٦) مفيش إجراء مالي تلقائي =====
const expBefore = D.db.prepare('SELECT COUNT(*) n FROM expenses').get().n;
ok(expBefore === 0, 'مفيش مصروف اتسجل تلقائيًا');
ok(done.suggested_expense && done.suggested_expense.requires_human_post === true && done.suggested_expense.amount === 2000, 'المصروف المقترح راجع للمحاسب يسجله بنفسه (مسار بشري)', done.suggested_expense);

// ===== ٧) الأمر المقفول مايتحركش + الإلغاء =====
throws(() => MO.move(a.code, 'start', {}, ops), /مقفول/, 'أمر منتهي مايتحركش تاني');
const b = MO.create({ truck: 'TR-200', kind: 'فرامل' }, ops);
throws(() => MO.move(b.code, 'cancel', {}, ops), /سبب إلغاء/, 'إلغاء من غير سبب → مرفوض');
const c = MO.move(b.code, 'cancel', { reason: 'العربية خرجت من الخدمة' }, ops);
ok(c.status === 'ملغي' && c.cancel_reason, 'الإلغاء بسبب مسجل', { s: c.status });
ok(MO.get(b.code) !== null, 'الأمر الملغي بيفضل في السجل (مفيش حذف)');

// ===== ٨) التقرير =====
const rep = MO.report({});
ok(rep.orders === 3 && rep.closed === 1 && rep.open === 0, 'التقرير: أمرين، واحد مقفول', { o: rep.orders, c: rep.closed, op: rep.open });
ok(rep.cost_total === 2000, 'تكلفة الصيانة المقفولة = ٢٠٠٠', rep.cost_total);
ok(rep.by_truck[0].truck === 'TR-100' && rep.by_truck[0].cost === 2000, 'التكلفة متجمعة على العربية');
ok(rep.by_kind[0].kind === 'زيت وفلاتر' && rep.by_kind[0].n === 1, 'الأنواع متجمعة');
ok(rep.avg_hours_to_approve != null && rep.avg_hours_to_approve >= 0, 'متوسط زمن الاعتماد محسوب', rep.avg_hours_to_approve);

// ===== ٩) المسار =====
(async () => {
  let sent = null;
  const mk = (u, url, method) => ({ p: ['maint-orders'], method: method || 'GET', u, url: { searchParams: new URLSearchParams(url || '') }, res: {}, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => ({ truck: 'TR-100', kind: 'إطارات' }) });
  await MO.route(mk(acc, ''));
  ok(sent && sent.c === 200 && Array.isArray(sent.b.rows), 'GET /api/maint-orders قايمة');
  sent = null;
  await MO.route(mk(acc, 'status=منتهي'));
  ok(sent && sent.b.rows.length === 1, 'فلتر الحالة شغال');
  sent = null;
  await MO.route(mk(acc, '', 'POST'));
  ok(sent && sent.c === 200 && /^MO-\d{4}$/.test(sent.b.code), 'POST /api/maint-orders بيفتح أمر');
  let blocked = false;
  try { await MO.route(mk(sales, '')); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'دور مش من صلاحيته → 403');
  ok(await MO.route({ p: ['tenders'], method: 'GET' }) === false, 'المسار مش بتاعي بيرجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' mt03: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
