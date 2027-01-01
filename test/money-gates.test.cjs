'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/money-gates.test.cjs — بنود ١..٥ (بوابة نزول الفلوس). بيشتغل على قاعدة فاضية في /tmp، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert');

const DIR = process.env.MONEYTEST_DIR || require('node:path').join(__dirname, '..', '.testdata');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة (envguard) بيرفض أي مجلد بيانات بره test/prod — وده صح. الاختبار ده بيشتغل على قاعدة
// فاضية في .testdata جوّه الشجرة المستنسخة، فبندي للحارس بديل (test double) قبل تحميل db.js.
// مفيش أي لمس لقاعدة test ولا prod: القاعدة اللي بيتعامل معاها هي .testdata/app.db اللي بتتعمل من الصفر هنا.
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const inv = require('../invoices');
const gl = require('../gl');
require('../actionlog').ensure();   // سجل الحركة لازم يكون موجود قبل أي إجراء فلوس بيعتمد عليه
const moneydocs = require('../moneydocs');

const U = {
  ops: { username: 'ops1', role: 'operations', name: 'موظف تشغيل' },
  acc: { username: 'acc1', role: 'accountant', name: 'محاسب' },
  mgr: { username: 'accmgr1', role: 'acc_mgr', name: 'مدير حسابات' },
  admin: { username: 'admin1', role: 'admin', name: 'أدمن' },
  admin2: { username: 'admin2', role: 'admin', name: 'ادمن تاني' },
};

async function callRoute(mod, p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  const req = { url: '/api/' + p.join('/'), method, headers: {} };
  try {
    const handled = await mod.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mk(400, 'bad'), nf: mk(404, 'nf'), forbid: mk(403, 'forbid') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) {
    return { handled: true, status: e.status || e.httpStatus || 500, payload: null, error: e.message };
  }
}

function mkInvoice(no, total) {
  const vals = { invoice_no: no, party_code: 'P-TEST', issue_date: '2026-12-17', currency: 'جنيه', total: total, subtotal: total, vat_rate: 0, vat_amount: 0, status: 'صادرة', created_at: new Date().toISOString(), created_by: 'test-harness' };
  const cols = D.db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name).filter((n) => vals[n] !== undefined);
  D.db.prepare('INSERT INTO invoices(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => vals[k]));
}

const results = [];
const HAS_ADJ = /invoice_adjustments/.test(fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8'));   // الشجرة دي فيها مسار تعديلات الفواتير؟
function ok(name, cond, extra) { results.push({ name, pass: !!cond, extra: extra || '' }); if (!cond) console.log('  ✗ ' + name + '  ' + (extra || '')); else console.log('  ✓ ' + name); }
function skip(name, why) { results.push({ name, pass: true, skip: true, extra: why }); console.log('  ~ ' + name + '  (غير منطبق: ' + why + ')'); }

(async () => {
  console.log('== بنية الاختبار ==');
  ok('moneydocs فيها pay و adjust', !!moneydocs.DEFAULT.invoices.pay && !!moneydocs.DEFAULT.invoices.adjust);
  ok('operations ليس في pay', (moneydocs.DEFAULT.invoices.pay || []).indexOf('operations') < 0);
  ok('operations ليس في adjust', (moneydocs.DEFAULT.invoices.adjust || []).indexOf('operations') < 0);

  // ===== بند ١: الدفع والتعديل بالدور مش بالعرض =====
  console.log('== بند ١: بوابات الدفع والتعديل ==');
  mkInvoice('INV-T1', 10000);
  let r = await callRoute(inv, ['invoices', 'INV-T1', 'payments'], 'POST', U.ops, { amount: 5000 });
  ok('operations عنده عرض ومش بيسجل دفعة (403)', r.status === 403, 'status=' + r.status + ' ' + (r.error || ''));
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments'], 'POST', U.acc, { amount: 5000 });
  ok('المحاسب بيسجل دفعة (200)', r.status === 200 && r.payload && r.payload.payment_id > 0, JSON.stringify(r.payload || r.error));
  const pay1 = r.payload && r.payload.payment_id;
  if (HAS_ADJ) {
  r = await callRoute(inv, ['invoices', 'INV-T1', 'adjustments'], 'POST', U.ops, { kind: 'خصم', amount: 100, reason: 'سبب تجريبي طويل' });
  ok('operations بيقدّم طلب خصم', r.status === 200 && r.payload && r.payload.ok === true, JSON.stringify(r.payload || r.error));
  const opsAdj = r.payload && r.payload.id;
  ok('طلب operations معلق ومش متنفذ', r.payload && r.payload.status === 'معلق' && r.payload.needs_approval === true && !r.payload.applied, JSON.stringify(r.payload || {}));
  r = await callRoute(inv, ['invoices', 'INV-T1', 'adjustments', String(opsAdj), 'decide'], 'POST', U.ops, { action: 'اعتماد' });
  ok('operations ميعتمدش طلبه (403)', r.status === 403, 'status=' + r.status);
  r = await callRoute(inv, ['invoices', 'INV-T1', 'adjustments', String(opsAdj), 'decide'], 'POST', U.acc, { action: 'اعتماد' });
  ok('المالية بتعتمد طلب التشغيل', r.status === 200 && r.payload && r.payload.status === 'معتمد', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-T1', 'adjustments'], 'POST', U.acc, { kind: 'خصم', amount: 100, reason: 'سبب تجريبي طويل' });
  ok('المحاسب بيعمل خصم', r.status === 200 && r.payload && r.payload.ok, JSON.stringify(r.payload || r.error));  } else {
    skip('operations بيقدّم طلب خصم', 'هذه الشجرة ليس فيها مسار تعديلات الفواتير');
    skip('طلب operations معلق ومش متنفذ', 'هذه الشجرة ليس فيها مسار تعديلات الفواتير');
    skip('operations ميعتمدش طلبه (403)', 'هذه الشجرة ليس فيها مسار تعديلات الفواتير');
    skip('المالية بتعتمد طلب التشغيل', 'هذه الشجرة ليس فيها مسار تعديلات الفواتير');
    skip('المحاسب بيعمل خصم', 'هذه الشجرة ليس فيها مسار تعديلات الفواتير');
  }

  // ===== بند ٥: منع التكرار =====
  console.log('== بند ٥: مفتاح منع التكرار ==');
  const before = D.db.prepare('SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no=?').get('INV-T1').c;
  const b1 = await callRoute(inv, ['invoices', 'INV-T1', 'payments'], 'POST', U.acc, { amount: 1000, idempotency_key: 'K-1' });
  const b2 = await callRoute(inv, ['invoices', 'INV-T1', 'payments'], 'POST', U.acc, { amount: 1000, idempotency_key: 'K-1' });
  const after = D.db.prepare('SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no=?').get('INV-T1').c;
  ok('نفس المفتاح مرتين = دفعة واحدة', after === before + 1, 'before=' + before + ' after=' + after);
  ok('النداء التاني رجع duplicate', b2.payload && b2.payload.duplicate === true, JSON.stringify(b2.payload || b2.error));
  ok('نفس payment_id', b1.payload && b2.payload && b1.payload.payment_id === b2.payload.payment_id);

  // ===== بند ٥ (تكملة): الفحص جوّه المعاملة =====
  console.log('== بند ٥: الدفع الزايد مرفوض من جوّه المعاملة ==');
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments'], 'POST', U.acc, { amount: 999999 });
  // 2026-12-18: محمد قرر ان الزيادة تتحول رصيد دائن — الاختبار القديم كان بيطلب رفضها.
  ok('OVERPAY يتحول رصيد دائن رد مطلوب', r.payload && r.payload.credit && r.payload.credit.state === 'رد مطلوب' && Number(r.payload.credit.amount) > 0, JSON.stringify(r.payload || r.error));
  ok('OVERPAY ما بيرميش رفض', !(r.status === 400 && r.payload && r.payload.code === 'OVERPAY'), 'status=' + r.status);

  // ===== بند ٣: التراجع بيغطي كتابة الفلوس =====
  console.log('== بند ٣: كل كتابة على نفس الاتصال جوّه نفس المعاملة ==');
  const n0 = D.db.prepare('SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no=?').get('INV-T1').c;
  try { D.tx(() => { D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,received_by) VALUES('INV-T1','2026-12-17T00:00:00Z',77,'جنيه','rollback-test')").run(); throw new Error('boom'); }, 'immediate'); } catch (e) {}
  const n1 = D.db.prepare('SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no=?').get('INV-T1').c;
  ok('صف اتكتب جوّه D.tx ورجع بالتراجع', n1 === n0, 'n0=' + n0 + ' n1=' + n1);
  // ضبط سلبي: نفس الحركة على اتصال تاني — الصف بيفضل (ده العيب القديم)
  const { DatabaseSync } = require('node:sqlite');
  const db2 = new DatabaseSync(path.join(DIR, 'app.db'));
  db2.exec('PRAGMA busy_timeout=5000');
  let persisted = null;
  try { D.tx(() => { db2.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,received_by) VALUES('INV-T1','2026-12-17T00:00:00Z',88,'جنيه','second-conn')").run(); throw new Error('boom'); }); } catch (e) {}
  persisted = D.db.prepare("SELECT COUNT(*) c FROM invoice_payments WHERE received_by='second-conn'").get().c;
  ok('الضبط السلبي: اتصال تاني بيسيب الصف (العيب القديم)', persisted === 1, 'persisted=' + persisted);
  db2.prepare("DELETE FROM invoice_payments WHERE received_by='second-conn'").run();
  db2.close();

  // ===== بند ٤: إلغاء الدفعة باعتماد مزدوج =====
  console.log('== بند ٤: void باعتماد مزدوج + action_log ==');
  const paidBefore = D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no='INV-T1' AND COALESCE(voided_at,'')=''").get().s;
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments', String(pay1), 'void'], 'POST', U.ops, { reason: 'سبب إلغاء تجريبي طويل' });
  ok('operations لا يطلب إلغاء (403)', r.status === 403, 'status=' + r.status);
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments', String(pay1), 'void'], 'POST', U.acc, { reason: 'سبب إلغاء تجريبي طويل' });
  ok('المحاسب طلب الإلغاء (معلق)', r.status === 200 && r.payload && r.payload.status === 'معلق', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments', String(pay1), 'void', 'decide'], 'POST', U.acc, { action: 'اعتماد' });
  ok('من طلب لا يعتمد (الأربع عيون)', r.status === 403, 'status=' + r.status + ' ' + (r.error || ''));
  r = await callRoute(inv, ['invoices', 'INV-T1', 'payments', String(pay1), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  ok('مستخدم تاني اعتمد الإلغاء', r.status === 200 && r.payload && r.payload.status === 'معتمد', JSON.stringify(r.payload || r.error));
  const row = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay1);
  ok('الدفعة موجودة (لا حذف) ومعلّمة ملغية', !!row && !!row.voided_at && row.voided_by === U.mgr.username);
  const paidAfter = D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no='INV-T1' AND COALESCE(voided_at,'')=''").get().s;
  ok('الرصيد نزل بمقدار الدفعة الملغية', Math.abs((paidBefore - paidAfter) - row.amount) < 0.01, 'before=' + paidBefore + ' after=' + paidAfter);
  const alog = D.db.prepare("SELECT COUNT(*) c FROM action_log WHERE action='invoice_payment_void' AND item_code='INV-T1'").get().c;
  ok('سطر action_log اتكتب بسبب الإلغاء', alog === 1, 'rows=' + alog);

  // ===== بند ٢: سقف اعتماد القيود =====
  console.log('== بند ٢: سقف اعتماد القيود اليدوية ==');
  gl.ensure();
  D.db.prepare("DELETE FROM settings WHERE k='gl_approve_limit'").run();
  const mkEntry = (amt, u) => gl.create({ entry_date: '2026-12-17', memo: 'اختبار ' + amt, lines: [{ account_code: '1000', debit: amt }, { account_code: '3000', credit: amt }] }, u);
  const e1 = mkEntry(6000, U.acc);
  r = await callRoute(gl, ['gl', 'entry', String(e1.id), 'post'], 'POST', U.acc);
  ok('لا سقف مضبوط = لا ترحيل (400)', r.status === 400 && /gl_approve_limit/.test(String(r.error || '')), 'status=' + r.status + ' ' + (r.error || ''));
  D.setSetting('gl_approve_limit', 5000);
  r = await callRoute(gl, ['gl', 'entry', String(e1.id), 'post'], 'POST', U.acc);
  ok('فوق السقف → بانتظار اعتماد', r.status === 200 && r.payload && r.payload.status === 'pending', JSON.stringify((r.payload || {}).status || r.error));
  r = await callRoute(gl, ['gl', 'entry', String(e1.id), 'post'], 'POST', U.acc);
  ok('من عمل القيد لا يعتمده', r.status === 403, 'status=' + r.status + ' ' + (r.error || ''));
  r = await callRoute(gl, ['gl', 'entry', String(e1.id), 'post'], 'POST', U.admin);
  ok('أدمن تاني بيعتمد', r.status === 200 && r.payload && r.payload.status === 'posted', JSON.stringify((r.payload || {}).status || r.error));
  const e2 = mkEntry(1000, U.acc);
  r = await callRoute(gl, ['gl', 'entry', String(e2.id), 'post'], 'POST', U.acc);
  ok('تحت السقف يترحّل مباشرة', r.status === 200 && r.payload && r.payload.status === 'posted', JSON.stringify((r.payload || {}).status || r.error));
  const e3 = mkEntry(9000, U.admin);
  r = await callRoute(gl, ['gl', 'entry', String(e3.id), 'post'], 'POST', U.admin);
  ok('الأدمن فوق السقف: يقدم للاعتماد ولا يرحّل', r.status === 200 && r.payload && r.payload.status === 'pending', JSON.stringify((r.payload || {}).status || r.error));
  r = await callRoute(gl, ['gl', 'entry', String(e3.id), 'post'], 'POST', U.admin);
  ok('حتى الأدمن ميعتمدش قيده بنفسه (403)', r.status === 403, 'status=' + r.status + ' ' + (r.error || ''));
  r = await callRoute(gl, ['gl', 'entry', String(e3.id), 'post'], 'POST', U.acc);
  // 2026-12-18 (قرار محمد): اعتماد القيود المعلقة لمسؤول المال وحده.
  ok('محاسب تاني مايعتمدش قيد الأدمن', r.status === 403 || r.status === 400, 'status=' + r.status + ' ' + String(r.error || ''));
  ok('ورسالة الرفض بتقول مسؤول المال', /مسؤول المال/.test(String(r.error || '')), String(r.error || ''));
  r = await callRoute(gl, ['gl', 'entry', String(e3.id), 'post'], 'POST', U.admin2);
  ok('مسؤول المال بيعتمد القيد', r.status === 200 && r.payload && r.payload.status === 'posted', JSON.stringify((r.payload || {}).status || r.error));

  // ===== بند ٣ (إثبات حقيقي عبر المسار): لو سطر سجل الحركة فشل، كتابة الفلوس بترجع =====
  console.log('== بند ٣: كتابة الفلوس بترجع لو سجل الحركة فشل ==');
  mkInvoice('INV-T3', 5000);
  const pv = await callRoute(inv, ['invoices', 'INV-T3', 'payments'], 'POST', U.acc, { amount: 1000 });
  const pid3 = pv.payload && pv.payload.payment_id;
  const vq = await callRoute(inv, ['invoices', 'INV-T3', 'payments', String(pid3), 'void'], 'POST', U.acc, { reason: 'سبب إلغاء تجريبي طويل' });
  ok('طلب الإلغاء اتسجل', vq.status === 200 && vq.payload && vq.payload.status === 'معلق', JSON.stringify(vq.payload || vq.error));
  D.db.exec('DROP TABLE action_log');   // بنكسر سجل الحركة عمدًا
  const vd = await callRoute(inv, ['invoices', 'INV-T3', 'payments', String(pid3), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  const still = D.db.prepare('SELECT voided_at FROM invoice_payments WHERE id=?').get(pid3);
  ok('الاعتماد فشل لأن السجل غير موجود', vd.status >= 400, 'status=' + vd.status + ' ' + (vd.error || ''));
  ok('الدفعة ما اتلغتش — التراجع رجّع الكتابة', !still.voided_at, 'voided_at=' + still.voided_at);
  const vs = D.db.prepare('SELECT status FROM invoice_payment_voids WHERE payment_id=?').get(pid3);
  ok('طلب الإلغاء بقي معلقًا (لا نص اعتماد)', vs && vs.status === 'معلق', vs && vs.status);

  // ===== بند ٦: مصروف معتمد ما يتعدلش مبلغه =====
  console.log('== بند ٦: حارس تعديل المصروف المعتمد ==');
  const MG = require('../moneyguard');
  ok('مصروف معتمد + تغيير مبلغ = مرفوض', !!MG.expenseEditBlocked({ status: 'معتمد' }, { amount: 9999 }));
  ok('مصروف مدفوع + تغيير وسيلة/مستفيد = مرفوض', !!MG.expenseEditBlocked({ status: 'مدفوع' }, { payee: 'x' }));
  ok('مصروف معلق + تغيير مبلغ = مسموح', MG.expenseEditBlocked({ status: 'بانتظار الاعتماد' }, { amount: 10 }) === null);
  ok('مصروف معتمد + تغيير تفاصيل بس = مسموح', MG.expenseEditBlocked({ status: 'معتمد' }, { details: 'ملاحظة' }) === null);

  console.log('== بند ٦: حارس تعديل العجز بعد القرار ==');
  ok('عجز معتمد + تغيير مطالبة = مرفوض', !!MG.shortageEditBlocked({ status: 'معتمد' }, { claim: 5000 }));
  ok('عجز مسدد + تغيير مبلغ مورد = مرفوض', !!MG.shortageEditBlocked({ status: 'مسدد' }, { s_amount: 10 }));
  ok('عجز معتمد + تغيير النقلة/التاريخ = مرفوض', !!MG.shortageEditBlocked({ status: 'معتمد' }, { operation: 'OP-1', date: '2026-12-01' }));
  ok('عجز بانتظار القرار + تغيير المبلغ = مسموح', MG.shortageEditBlocked({ status: 'بانتظار القرار' }, { claim: 100 }) === null);
  ok('عجز معتمد + ملاحظة القرار بس = مسموح', MG.shortageEditBlocked({ status: 'معتمد' }, { decision_note: 'تماشي' }) === null);

  // ===== #٧: ترقيم الفواتير ذري =====
  console.log('== #٧: ترقيم الفواتير ذري ==');
  const { DatabaseSync: DS2 } = require('node:sqlite');
  const dbFile = path.join(DIR, 'app.db');
  const ca = new DS2(dbFile); ca.exec('PRAGMA busy_timeout=5000');
  const cb = new DS2(dbFile); cb.exec('PRAGMA busy_timeout=5000');
  const MA = require('../moneyatomic');
  D.db.prepare("INSERT INTO invoice_counters(scope,last_no) VALUES('old',0) ON CONFLICT(scope) DO UPDATE SET last_no=0").run();
  const q = (c) => c.prepare("SELECT last_no FROM invoice_counters WHERE scope='old'").get().last_no;
  const w = (c, v) => c.prepare("INSERT INTO invoice_counters(scope,last_no) VALUES('old',?) ON CONFLICT(scope) DO UPDATE SET last_no=excluded.last_no").run(v);
  const ra = q(ca), rb = q(cb);
  w(ca, ra + 1); w(cb, rb + 1);
  ok('الضبط السلبي: النمط القديم بيدي نفس الرقم مرتين', ra + 1 === rb + 1 && q(D.db) === ra + 1, 'a=' + (ra + 1) + ' b=' + (rb + 1) + ' stored=' + q(D.db));
  const k1 = MA.nextCounter(ca, 'new'), k2 = MA.nextCounter(cb, 'new');
  ok('التخصيص الجديد بيدي رقمين مختلفين', k1 !== k2, 'k1=' + k1 + ' k2=' + k2);
  ok('ومتسلسلين بدون فجوة', Math.abs(k1 - k2) === 1, k1 + ' / ' + k2);
  const k3 = MA.nextCounter(ca, 'new');
  ok('الرقم الذي بعده مكمل', k3 === Math.max(k1, k2) + 1, 'k3=' + k3);

  // ===== #٨: سقوف التحويل ذرية =====
  console.log('== #٨: سقوف التحويل ذرية ==');
  // الجدول الحقيقي (paytransfer.js:23) بيعرّف channel TEXT NOT NULL، والـCREATE IF NOT EXISTS هنا
  // مكانش بيغيّر حاجة — فالـINSERT اللي مش بيحط channel كان بيضرب على الجدول الحقيقي.
  // القاعدة هنا .testdata/app.db اللي بتتعمل من الصفر (سطور ٩-١١)، فالشيل آمن ومش بيمس قاعدة حقيقية.
  D.db.exec("DROP TABLE IF EXISTS pay_transfer_accounts");
  D.db.exec("CREATE TABLE IF NOT EXISTS pay_transfer_accounts (id INTEGER PRIMARY KEY, channel TEXT, holder TEXT, bank TEXT, account_no TEXT, iban TEXT, address TEXT, note TEXT, active INTEGER DEFAULT 1, daily_limit REAL, monthly_limit REAL, used_today REAL, used_today_date TEXT, used_month REAL, used_month_key TEXT, updated_by TEXT, updated_at TEXT)");
  const DAY = '2026-12-17', MON = '2026-12';
  D.db.prepare('DELETE FROM pay_transfer_accounts WHERE id=1').run();
  D.db.prepare('INSERT OR REPLACE INTO pay_transfer_accounts(id,used_today,used_today_date,used_month,used_month_key) VALUES(1,0,?,0,?)').run(DAY, MON);
  const rd = () => D.db.prepare('SELECT used_today FROM pay_transfer_accounts WHERE id=1').get().used_today;
  const wa = (c, v) => c.prepare('UPDATE pay_transfer_accounts SET used_today=? WHERE id=1').run(v);
  const ua = rd(), ub = rd();
  wa(ca, ua + 600); wa(cb, ub + 600);
  ok('الضبط السلبي: النمط القديم بيضيّع زيادة (٦٠٠ بدل ١٢٠٠)', rd() === 600, 'used=' + rd());
  D.db.prepare('UPDATE pay_transfer_accounts SET used_today=0 WHERE id=1').run();
  MA.addUsage(ca, 1, 600, DAY, MON); MA.addUsage(cb, 1, 600, DAY, MON);
  ok('الجديد بيجمع الزيادتين (١٢٠٠)', rd() === 1200, 'used=' + rd());
  MA.addUsage(ca, 1, 600, '2026-12-18', MON);
  ok('يوم جديد بيصفّر العدّاد', rd() === 600, 'used=' + rd());
  ca.close(); cb.close();

  // ===== FASTLOGIN =====
  console.log('== FASTLOGIN: حماية استباقية ==');
  const FL = require('../fastlogin');
  process.env.DIZIEL_TEST_FAST_LOGIN = '1';
  let flBlocked = false; try { FL.guardMoney(); } catch (e) { flBlocked = (e.code === 'FASTLOGIN_MONEY_BLOCKED'); }
  ok('المتغير موجود → الاعتماد المالي مرفوض', flBlocked);
  delete process.env.DIZIEL_TEST_FAST_LOGIN;
  let flOk = true; try { FL.guardMoney(); } catch (e) { flOk = false; }
  ok('المتغير غير موجود → لا منع', flOk);
  process.env.DIZIEL_TEST_FAST_LOGIN = '';
  let flEmpty = true; try { FL.guardMoney(); } catch (e) { flEmpty = false; }
  ok('المتغير موجود فارغًا → مسموح (وليس تفعيلًا)', flEmpty);
  delete process.env.DIZIEL_TEST_FAST_LOGIN;

  console.log('== FASTLOGIN: مربوط في مسارات الاعتماد المالي ==');
  const srcOf = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const hitsIn = (f) => (srcOf(f).match(/fastlogin'\)\.guardMoney\(\)/g) || []).length;
  ok('claims.js: حارس على اعتماد العهدة وقرار العجز (٢)', hitsIn('claims.js') >= 2, 'n=' + hitsIn('claims.js'));
  ok('extras.js: حارس على اعتماد المصروفات (١)', hitsIn('extras.js') >= 1, 'n=' + hitsIn('extras.js'));

  // ===== #٦: التدقيق جزء من العملية =====
  console.log('== #٦: فشل التدقيق بيمنع الكتابة ==');
  mkInvoice('INV-T9', 5000);
  D.db.exec('DROP TABLE audit');
  const r6 = await callRoute(inv, ['invoices', 'INV-T9', 'payments'], 'POST', U.acc, { amount: 100 });
  const c6 = D.db.prepare("SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no='INV-T9'").get().c;
  ok('سجل التدقيق غير موجود → الدفعة مرفوضة', r6.status >= 400, 'status=' + r6.status + ' ' + (r6.error || ''));
  ok('ومفيش صف دفعة اتكتب', c6 === 0, 'rows=' + c6);

  // ===== clientPermsOk: صلاحية صريحة مش افتراضية =====
  console.log('== clientPermsOk: صلاحية صريحة ==');
  // ٢٥ ديسمبر ٢٠٢٦: العميل الوهمي محتاج صف طرف حقيقي عشان permsOf يعرف الدور (PERMS-5-FAILCLOSED:
  // دور مش معروف = صفر صلاحية). الصف هنا للدور بس — مش بيغيّر أي فلوس.
  try { require('../db').db.prepare("INSERT OR IGNORE INTO parties(code,name,type,status,approval) VALUES('CD-001','عميل تجربة','عميل مباشر','نشط','معتمد')").run(); } catch (e) {}
  const PT = require('../paytransfer');
  const pu = (perms) => ({ username: 'x', party: 'CD-001', perms: JSON.stringify(perms) });
  ok('accounts=true → بيعدّي', PT.clientPermsOk(pu({ accounts: true })) === true);
  ok('member=true من غير accounts → بيترفض', PT.clientPermsOk(pu({ member: true })) === false);
  ok('member=true و accounts=false → بيترفض', PT.clientPermsOk(pu({ member: true, accounts: false })) === false);
  ok('owner=true → بيعدّي', PT.clientPermsOk(pu({ owner: true })) === true);
  ok('غير عضو من غير perms → بيترفض (الغياب = ممنوع)', PT.clientPermsOk({ username: 'y', party: 'CD-002', perms: '' }) === false);

  // ===== perms.can: الأدمن والفلوس =====
  console.log('== perms.can: الأدمن بيقرأ ومالكش كتابة فلوس ==');
  const P2 = require('../perms'); const CAPS = require('../caps');
  const adm = { username: 'adm-test', role: 'admin' };
  ok('أدمن يقرأ الفلوس', P2.can(adm, 'expenses', 'view') === true);
  ok('أدمن يقرأ قائمة الفلوس', P2.can(adm, 'shortages', 'list') === true);
  ok('أدمن يقرأ شاشة غير مالية', P2.can(adm, 'trucks', 'view') === true);
  ok('أدمن ما يكتبش مصروف بدون منحة', P2.can(adm, 'expenses', 'update') === false);
  ok('أدمن ما ينشئش عجز بدون منحة', P2.can(adm, 'shortages', 'create') === false);
  ok('أدمن ما يعدلش عهدة بدون منحة', P2.can(adm, 'custody', 'update') === false);
  ok('أدمن يكتب على شاشة غير مالية زي الأول', P2.can(adm, 'trucks', 'update') === true);
  CAPS.grant({ subject: 'adm-test', cap: 'screen:expenses:update', by: 'test' });
  ok('أدمن معاه منحة صريحة يكتب مصروف', P2.can(adm, 'expenses', 'update') === true);
  ok('والمنحة ما فتحتش شاشة تانية', P2.can(adm, 'shortages', 'create') === false);
  const nonAdm = { username: 'acc-test', role: 'accountant' };
  ok('محاسب من غير منحة ما يكتبش', P2.can(nonAdm, 'expenses', 'update') === false);

  // ===== permsOf.accounts: الغياب = ممنوع =====
  console.log('== permsOf.accounts: صريح بس ==');
  // ٢٥ ديسمبر ٢٠٢٦: `permsOf(u)` بيستنتج الدور من قاعدة البيانات (partyroles.roleOfUser)، والفيكستشر
  // حساب وهمي مش مربوط بطرف — فالدور بيطلع null وPERMS-5-FAILCLOSED بترجّع صفر صلاحية (وده الصح أمنيًا).
  // الفحص هنا عن سلوك **المنحة الصريحة**، فبنمرّر الدور صريح بدل ما نتوقع استنتاجه من غير صف.
  const PORTAL = require('../portal');
  const pu2 = (o) => ({ username: 'z', party: 'CD-001', perms: JSON.stringify(o) });
  // ١ يناير ٢٠٢٧ (money-gates 78/80 — تصحيح توقّع قديم، مش تغيير سلوك):
  //   قرار ٢٩ ديسمبر (OWN-SCOPE-MONEY) جعل `accounts` تحكم **أموال غيره**، ومالك الحساب (غير العضو)
  //   بيشوف أمواله هو بالملكية — وده مشروف في الكود: portal.js:916-919 (فواتيره ومدفوعه ومتبقيه)
  //   وportal.js:1140 (سعر طلبه). partyroles.js:58 بيقولها صريح: العميل غير العضو accounts=true افتراضيًا.
  //   لو رجّعناها false، العميل مايشوفش فاتورته ولا مدفوعه في بوابته. الفحص القديم كان بيفترض «الغياب = ممنوع»
  //   قبل قرار ٢٩ ديسمبر — فالتوقّع هو اللي اتغيّر.
  ok('غير عضو بدون accounts → مسموح (أمواله هو — قرار ٢٩ ديسمبر)', PORTAL.permsOf(pu2({}), 'client').accounts === true);
  ok('عضو بدون accounts → ممنوع', PORTAL.permsOf(pu2({ member: true }), 'client').accounts === false);
  ok('عضو بـaccounts=true → مسموح', PORTAL.permsOf(pu2({ member: true, accounts: true }), 'client').accounts === true);
  ok('غير عضو بـaccounts=true → مسموح', PORTAL.permsOf(pu2({ accounts: true }), 'client').accounts === true);
  ok('accounts=false → ممنوع', PORTAL.permsOf(pu2({ accounts: false }), 'client').accounts === false);
  // نفس القاعدة: perms بايظة = {} ⇒ دور العميل غير العضو ⇒ أمواله هو (زي السطر اللي فوق).
  //   ملاحظة للمراجعة: البلوب البايظ مايفتحش أي حاجة برّه صلاحيات الدور — أي منح صريح تاني محتاج p[k]===true.
  ok('perms بايظة → صلاحيات الدور بس (accounts=true للعميل غير العضو)', PORTAL.permsOf({ username: 'w', perms: '{oops' }, 'client').accounts === true);
  ok('باقي المفاتيح زي ما هي (map غيابه مسموح)', PORTAL.permsOf(pu2({})).map === true);
  ok('clientPermsOk بقى ممنوع افتراضيًا', PT.clientPermsOk({ username: 'v', party: 'CD-002', perms: '' }) === false);
  ok('والمالك ما زال يمر', PT.clientPermsOk(pu2({ owner: true })) === true);

  const bad = results.filter((x) => !x.pass && !x.skip);
  const sk = results.filter((x) => x.skip);
  const ran = results.length - sk.length;
  console.log('\n== النتيجة: ' + (ran - bad.length) + '/' + ran + ' ناجح' + (sk.length ? ' + ' + sk.length + ' غير منطبق على هذه الشجرة' : '') + ' ==');
  if (bad.length) { console.log('فاشل: ' + bad.map((b) => b.name).join(' | ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('CRASH: ' + (e && e.stack || e)); process.exit(2); });
