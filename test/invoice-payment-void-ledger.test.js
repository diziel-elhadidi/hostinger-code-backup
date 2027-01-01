'use strict';
// ١ يناير ٢٠٢٧ — عيب فلوس على برود: اعتماد إلغاء دفعة فاتورة كان بيسيب قيد الـledger حي.
//   الدفعة بتتسجل في invoice_payments + قيد «تحصيل من عميل» في ledger، والإلغاء كان بيلغي الدفعة بس.
//   النتيجة: كشف حساب العميل بيقول اتحصّل، والفاتورة بتقول مستحق.
// التيست ده بيثبت: الربط (ledger_code) وقت الدفعة، والإلغاء بيعكس القيد في نفس المعاملة،
//   وإعادة الإلغاء ما بتعملش حاجة تانية، والقيد مش بيتلمس لو الدفعة ما اتلغتش، والكشف بيستثني القيد الملغي.
// بيشتغل على قاعدة فاضية في .testdata-void-ledger — مش على test ولا prod.
process.env.FORCE_TEST_FILTER = '0';
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.VOIDLEDGERTEST_DIR || path.join(__dirname, '..', '.testdata-void-ledger');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة بيرفض أي مجلد بيانات بره test/prod — بديل مقبول زي باقي التيستات اللي بتشتغل على قاعدة فاضية.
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
const K = require('../compute');
require('../actionlog').ensure();

const U = {
  acc: { username: 'acc1', role: 'accountant', name: 'محاسب' },
  mgr: { username: 'accmgr1', role: 'acc_mgr', name: 'مدير حسابات' },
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

function rawInsert(table, vals) {
  const cols = D.db.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name).filter((n) => vals[n] !== undefined);
  D.db.prepare('INSERT INTO ' + table + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => vals[k]));
}

function mkInvoice(no, total) {
  rawInsert('invoices', { invoice_no: no, party_code: 'P-TEST', party_name: 'عميل اختبار', issue_date: '2026-12-20', currency: 'EGP', total: total, subtotal: total, vat_rate: 0, vat_amount: 0, status: 'صادرة', created_at: new Date().toISOString(), created_by: 'test-harness', is_test: 0 });
}
function mkParty(code) {
  rawInsert('parties', { code: code, type: 'عميل', name: 'عميل اختبار', name_ar: 'عميل اختبار', name_en: 'Test client', currency: 'جنيه', created_at: new Date().toISOString(), is_test: 0 });
}
// بيكتب نفس القيد اللي مسار الدفعة بيكتبه (نفس النوع ونفس صيغة الملاحظات) — للصفوف القديمة اللي اتكتبت قبل العمود.
function mkLedgerFor(no, party, amount, opts) {
  const o = opts || {};
  return D.insert('ledger', {
    date: o.date || new Date().toISOString().slice(0, 10), type: 'تحصيل من عميل', party: party, net: amount, currency: 'EGP', method: 'كاش',
    review: 'معتمد', is_test: 0, notes: o.notes || ('دفعة على الفاتورة ' + no),
  }, 'test-harness');
}
const ledgerRow = (code) => D.db.prepare('SELECT * FROM ledger WHERE code=?').get(code);
const voidMarks = (notes) => (String(notes || '').match(/— ملغى: /g) || []).length;

const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }

(async () => {
  mkParty('P-TEST');

  // ===== ١) الدفعة بتخزّن كود القيد، والقيد بيفضل حي طالما الدفعة ما اتلغتش =====
  console.log('== ١) الدفعة بتربط القيد والقيد بيفضل حي ==');
  mkInvoice('INV-L1', 10000);
  let r = await callRoute(inv, ['invoices', 'INV-L1', 'payments'], 'POST', U.acc, { amount: 4000, method: 'كاش' });
  ok('الدفعة اتسجلت', r.status === 200 && r.payload && r.payload.payment_id, JSON.stringify(r.payload || r.error));
  const pay1 = r.payload && r.payload.payment_id;
  const row1 = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay1);
  ok('invoice_payments.ledger_code اتكتب وقت الدفعة', !!(row1 && row1.ledger_code), 'ledger_code=' + (row1 && row1.ledger_code));
  const lg1 = row1 && ledgerRow(row1.ledger_code);
  ok('القيد موجود في الدفتر ونوعه «تحصيل من عميل»', !!lg1 && lg1.type === 'تحصيل من عميل' && Number(lg1.net) === 4000, JSON.stringify(lg1 && { code: lg1.code, type: lg1.type, net: lg1.net }));
  ok('دفعة من غير إلغاء: القيد مش متعلّم ملغى', !!lg1 && String(lg1.void || '').trim() !== 'نعم', 'void=' + (lg1 && lg1.void));
  ok('المستحق بعد الدفعة ٦٠٠٠', r.payload && Number(r.payload.outstanding) === 6000, 'outstanding=' + (r.payload && r.payload.outstanding));

  const stBefore = K.statement('P-TEST');
  const paysBefore = stBefore ? stBefore.lines.filter((l) => l.kind === 'pay') : [];
  ok('كشف الحساب بيعرض التحصيل قبل الإلغاء', paysBefore.length === 1 && Number(paysBefore[0].payment) === 4000, JSON.stringify(paysBefore.map((l) => l.payment)));

  // ===== ٢) اعتماد الإلغاء بيلغي القيد في نفس المعاملة =====
  console.log('== ٢) اعتماد الإلغاء بيلغي قيد الدفتر ==');
  r = await callRoute(inv, ['invoices', 'INV-L1', 'payments', String(pay1), 'void'], 'POST', U.acc, { reason: 'دفعة اتسجلت على الفاتورة الغلط' });
  ok('طلب الإلغاء معلّق', r.status === 200 && r.payload && r.payload.status === 'معلق', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-L1', 'payments', String(pay1), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  ok('الاعتماد نجح', r.status === 200 && r.payload && r.payload.status === 'معتمد', JSON.stringify(r.payload || r.error));
  const lg1b = ledgerRow(row1.ledger_code);
  ok('القيد بقى void=«نعم»', !!lg1b && String(lg1b.void || '').trim() === 'نعم', 'void=' + (lg1b && lg1b.void));
  ok('القيد سجّل سبب الإلغاء في الملاحظات', !!lg1b && /— ملغى: /.test(String(lg1b.notes || '')) && /الغلط/.test(String(lg1b.notes || '')), String(lg1b && lg1b.notes));
  ok('الرد بيرجّع كود القيد الملغي', r.payload && r.payload.ledger && r.payload.ledger.code === row1.ledger_code, JSON.stringify(r.payload && r.payload.ledger));
  const row1b = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay1);
  ok('الدفعة معلّمة ملغية (مفيش حذف)', !!(row1b && row1b.voided_at), 'voided_at=' + (row1b && row1b.voided_at));
  const invAfter = D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get('INV-L1');
  ok('الفاتورة رجعت مستحقة ١٠٠٠٠ وحالتها «صادرة»', Number(invAfter.total) === 10000 && invAfter.status === 'صادرة' && Number(r.payload.outstanding) === 10000, 'status=' + invAfter.status + ' outstanding=' + (r.payload && r.payload.outstanding));
  const alog = D.db.prepare("SELECT * FROM action_log WHERE action='invoice_payment_void' AND item_code='INV-L1'").get();
  ok('سطر سجل الحركة فيه كود القيد', !!alog && String(alog.after_json || '').indexOf(row1.ledger_code) >= 0 && /"ledger_void":true/.test(String(alog.after_json || '')), String(alog && alog.after_json));

  // ===== ٣) كشف الحساب مابيعرضش القيد الملغي =====
  console.log('== ٣) كشف الحساب بيستثني القيد الملغي ==');
  const stAfter = K.statement('P-TEST');
  const paysAfter = stAfter ? stAfter.lines.filter((l) => l.kind === 'pay') : [];
  ok('كشف الحساب مابيعرضش التحصيل الملغي', paysAfter.length === 0, JSON.stringify(paysAfter.map((l) => ({ code: l.code, payment: l.payment }))));
  ok('رصيد الكشف مابقاش فيه تحصيل (رجع صفر)', stAfter && Number(stAfter.closing) === 0, 'closing=' + (stAfter && stAfter.closing));

  // ===== ٤) إلغاء مرتين ما بيعملش حاجة تانية =====
  console.log('== ٤) إعادة الإلغاء = لا أثر تاني ==');
  const notesAfterFirst = String(ledgerRow(row1.ledger_code).notes || '');
  r = await callRoute(inv, ['invoices', 'INV-L1', 'payments', String(pay1), 'void'], 'POST', U.acc, { reason: 'محاولة تانية بعد ما اتلغت' });
  ok('طلب إلغاء تاني على دفعة ملغية بيترفض', r.status === 400 && /ملغية بالفعل/.test(String(r.error || '')), 'status=' + r.status + ' ' + (r.error || ''));
  const notesAfterSecond = String(ledgerRow(row1.ledger_code).notes || '');
  ok('ملاحظات القيد ما اتكررتش', notesAfterSecond === notesAfterFirst && voidMarks(notesAfterSecond) === 1, 'marks=' + voidMarks(notesAfterSecond));

  // ===== ٥) القيد مش موجود ⇒ الإلغاء يتوقف وكل حاجة تفضل زي ما هي =====
  console.log('== ٥) القيد المفقود = الإلغاء مرفوض والدفعة تفضل حية ==');
  mkInvoice('INV-L2', 5000);
  r = await callRoute(inv, ['invoices', 'INV-L2', 'payments'], 'POST', U.acc, { amount: 2000, method: 'كاش' });
  const pay2 = r.payload && r.payload.payment_id;
  const row2 = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay2);
  D.db.prepare('DELETE FROM ledger WHERE code=?').run(row2.ledger_code);   // بنكسر الربط عمدًا
  D.db.prepare("UPDATE invoice_payments SET ledger_code='TX-GONE' WHERE id=?").run(pay2);   // كود القيد اختفى من الدفتر
  r = await callRoute(inv, ['invoices', 'INV-L2', 'payments', String(pay2), 'void'], 'POST', U.acc, { reason: 'إلغاء بعد ما القيد اتمسح' });
  ok('طلب الإلغاء اتسجل', r.status === 200 && r.payload && r.payload.status === 'معلق', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-L2', 'payments', String(pay2), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  ok('الاعتماد اترفض لأن القيد مش موجود', r.status === 400 && /مش موجود/.test(String(r.error || '')), 'status=' + r.status + ' ' + (r.error || ''));
  const row2b = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay2);
  ok('الدفعة ما اتلغتش — التراجع رجّع الكتابة', !row2b.voided_at, 'voided_at=' + row2b.voided_at);
  const v2 = D.db.prepare('SELECT status FROM invoice_payment_voids WHERE payment_id=?').get(pay2);
  ok('طلب الإلغاء فضل معلّق (مفيش اعتماد نصفي)', v2 && v2.status === 'معلق', v2 && v2.status);
  const paid2 = D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoice_payments WHERE invoice_no='INV-L2' AND COALESCE(voided_at,'')=''").get().s;
  ok('الفاتورة لسه مدفوعة ٢٠٠٠ زي ما هي (المستحق ٣٠٠٠)', Number(paid2) === 2000, 'paid=' + paid2);

  // ===== ٦) دفعة قديمة (قبل العمود): بتتربط بقيدها الوحيد وقت الإلغاء =====
  console.log('== ٦) الصفوف القديمة بتترابط بمطابقة وحيدة ==');
  mkInvoice('INV-L3', 8000);
  const legacyAt = '2026-12-21T10:00:00.000Z';
  D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,received_by) VALUES('INV-L3',?,3000,'جنيه','كاش','acc1')").run(legacyAt);
  const pay3 = D.db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=?').get('INV-L3').id;
  const lg3 = mkLedgerFor('INV-L3', 'P-TEST', 3000, { date: '2026-12-21' });
  D.db.prepare("UPDATE invoices SET status='مدفوعة' WHERE invoice_no='INV-L3'").run();
  r = await callRoute(inv, ['invoices', 'INV-L3', 'payments', String(pay3), 'void'], 'POST', U.acc, { reason: 'دفعة قديمة اتسجلت مرتين' });
  ok('طلب الإلغاء اتسجل', r.status === 200 && r.payload && r.payload.status === 'معلق', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-L3', 'payments', String(pay3), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  ok('الاعتماد نجح', r.status === 200 && r.payload && r.payload.status === 'معتمد', JSON.stringify(r.payload || r.error));
  const row3 = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay3);
  ok('الصف القديم اتربط بقيده', String(row3.ledger_code || '') === String(lg3), 'ledger_code=' + row3.ledger_code + ' expected=' + lg3);
  ok('والقيد اتلغى', String(ledgerRow(lg3).void || '').trim() === 'نعم', 'void=' + ledgerRow(lg3).void);

  // ===== ٧) أكتر من قيد محتمل ⇒ مفيش اختيار بالبركة =====
  console.log('== ٧) الغموض بيوقف الإلغاء ==');
  mkInvoice('INV-L4', 9000);
  const ambAt = '2026-12-22T09:00:00.000Z';
  D.db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method,received_by) VALUES('INV-L4',?,1500,'جنيه','كاش','acc1')").run(ambAt);
  const pay4 = D.db.prepare('SELECT * FROM invoice_payments WHERE invoice_no=?').get('INV-L4').id;
  const a1 = mkLedgerFor('INV-L4', 'P-TEST', 1500, { date: '2026-12-22' });
  const a2 = mkLedgerFor('INV-L4', 'P-TEST', 1500, { date: '2026-12-22' });
  r = await callRoute(inv, ['invoices', 'INV-L4', 'payments', String(pay4), 'void'], 'POST', U.acc, { reason: 'دفعة مش واضحة تقابل أي قيد' });
  ok('طلب الإلغاء اتسجل', r.status === 200 && r.payload && r.payload.status === 'معلق', JSON.stringify(r.payload || r.error));
  r = await callRoute(inv, ['invoices', 'INV-L4', 'payments', String(pay4), 'void', 'decide'], 'POST', U.mgr, { action: 'اعتماد' });
  ok('الاعتماد اترفض بسبب الغموض', r.status === 400 && /قيود/.test(String(r.error || '')), 'status=' + r.status + ' ' + (r.error || ''));
  ok('ولا واحد من القيود اتلغى', String(ledgerRow(a1).void || '').trim() !== 'نعم' && String(ledgerRow(a2).void || '').trim() !== 'نعم');
  const row4 = D.db.prepare('SELECT * FROM invoice_payments WHERE id=?').get(pay4);
  ok('الدفعة ما اتلغتش', !row4.voided_at);

  const failed = results.filter((x) => !x.pass);
  console.log('\n== النتيجة: ' + (results.length - failed.length) + '/' + results.length + ' ناجح ==');
  if (failed.length) { console.log('فاشل: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.error('CRASH: ' + (e && e.stack || e)); process.exit(1); });
