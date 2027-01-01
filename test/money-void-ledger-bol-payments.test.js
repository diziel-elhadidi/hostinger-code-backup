'use strict';
// ١ يناير ٢٠٢٧ — عيب فلوس (مراجعة كلود): دفعة البوليصة (bol_payments) مالهاش أي مسار إلغاء،
//   وقيد التحصيل اللي بيكتبه payments.addPayment في الدفتر بيفضل حي لو الدفعة اتلغت يدويًا.
//   وكمان بوابة الدفع (paygate) كانت بتجمع الدفتر + bol_payments ⇒ الدفعة الواحدة تتعدّ مرتين.
// شرط الإقفال: دفعة واحدة ⇒ إلغاؤها ⇒ رصيد الطرف يرجع بالظبط زي قبلها + القيد ملغي + البوابة تحسبها مرة واحدة.
// بيشتغل على قاعدة فاضية في .testdata-bol-void — مش على test ولا prod.
process.env.FORCE_TEST_FILTER = '0';
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.BOLVOIDTEST_DIR || path.join(__dirname, '..', '.testdata-bol-void');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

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
// compute الحقيقي بيرمي النقلة من R.operations لو لسه مش مسعّرة/مش مربوطة بعربية، فبنحقن نسخة محدودة
// لمستحق النقلة بس (نفس أسلوب test/paytransfer-partial). الدفتر والدفعات والقيود حقيقية ١٠٠٪.
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const OP_ROW = { code: 'OP-1', cinv: 5000, client_price: 5000, c_cur: 'EGP', s_cur: 'EGP', offer: 'OF-1' };
stub('../compute', {
  computeAll: () => ({ maps: { ops: new Map([['OP-1', OP_ROW]]) }, R: { operations: [OP_ROW] } }),
  curOf: (c) => String(c || 'EGP'),
  clientTotal: () => 5000,
});
const PAY = require('../payments')(D);
const PG = require('../paygate');
const comp = { maps: { ops: new Map([['OP-1', OP_ROW]]) }, R: { operations: [OP_ROW] } };
require('../actionlog').ensure();
// رصيد الطرف على الدفتر — نفس قاعدة compute/الكشف: تحصيل معتمد وغير ملغي، بعملة الحساب
const partyBalance = (p) => Math.round((D.db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE party=? AND type='تحصيل من عميل' AND COALESCE(review,'')='معتمد' AND COALESCE(void,'')<>'نعم' AND UPPER(COALESCE(currency,''))='EGP'").get(p).s || 0) * 100) / 100;

const U = { username: 'acc1', role: 'accountant', name: 'محاسب' };
const results = [];
function ok(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra || ''))); }
const rawInsert = (table, vals) => {
  const cols = D.db.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name).filter((n) => vals[n] !== undefined);
  D.db.prepare('INSERT INTO ' + table + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => vals[k]));
};
const ledgerRow = (code) => D.db.prepare('SELECT * FROM ledger WHERE code=?').get(code);
const voidMarks = (n) => (String(n || '').match(/— ملغى: /g) || []).length;
const closing = (p) => partyBalance(p);

(async () => {
  // عميل + عرض + نقلة + فاتورة عليها (عشان المستحق يبقى محسوب)
  rawInsert('parties', { code: 'P-CLT', type: 'عميل', name: 'عميل دفعات', name_ar: 'عميل دفعات', currency: 'EGP', created_at: new Date().toISOString(), is_test: 0 });
  rawInsert('offers', { code: 'OF-1', client: 'P-CLT', status: 'تم التسليم', created_at: new Date().toISOString(), is_test: 0 });
  rawInsert('operations', { code: 'OP-1', offer: 'OF-1', status: 'تم التسليم', c_cur: 'EGP', s_cur: 'EGP', start_date: '2026-12-20', is_test: 0 });
  rawInsert('invoices', { invoice_no: 'INV-OP-1', op_code: 'OP-1', party_code: 'P-CLT', party_name: 'عميل دفعات', issue_date: '2026-12-20', currency: 'EGP', total: 5000, subtotal: 5000, vat_rate: 0, vat_amount: 0, status: 'صادرة', created_at: new Date().toISOString(), is_test: 0 });

  // ===== ١) دفعة بوليصة بتكتب قيد وبتتحسب مرة واحدة =====
  console.log('== ١) الدفعة والقيد والبوابة ==');
  const base = closing('P-CLT');
  const p1 = PAY.addPayment(U, { operation: 'OP-1', amount: 2000, cur: 'EGP', paid_at: '2026-12-31T10:00:00Z', ref: 'TR-1' }, '');
  const id1 = p1 && p1.id;
  ok('الدفعة اتسجلت', !!id1, JSON.stringify(p1));
  const row1 = D.db.prepare('SELECT * FROM bol_payments WHERE id=?').get(id1);
  ok('bol_payments.ledger_code اتكتب وقت الدفعة', !!(row1 && row1.ledger_code), 'ledger_code=' + (row1 && row1.ledger_code));
  const lg1 = row1 && ledgerRow(row1.ledger_code);
  ok('القيد في الدفتر تحصيل من عميل على النقلة', !!lg1 && lg1.type === 'تحصيل من عميل' && String(lg1.operation) === 'OP-1' && Number(lg1.net) === 2000, JSON.stringify(lg1 && { c: lg1.code, t: lg1.type, op: lg1.operation, n: lg1.net }));
  const after1 = closing('P-CLT');
  ok('التحصيل على الطرف زاد ٢٠٠٠ على الدفتر', Math.abs((after1 - base) - 2000) < 0.01, 'before=' + base + ' after=' + after1);
  const gate1 = PG.paidFor(comp, 'OP-1');
  ok('بوابة الدفع بتحسب الدفعة مرة واحدة (٢٠٠٠ مش ٤٠٠٠)', Number(gate1.collected) === 2000, JSON.stringify(gate1));

  // ===== ٢) الإلغاء بيرجّع كل حاجة بالظبط =====
  console.log('== ٢) الإلغاء: القيد والرصيد والمتبقي ==');
  const v1 = PAY.voidPayment(U, id1, { reason: 'دفعة اتسجلت على النقلة الغلط' });
  ok('الإلغاء نجح', v1 && v1.ok === true, JSON.stringify(v1));
  const lg1b = ledgerRow(row1.ledger_code);
  ok('القيد بقى void=«نعم»', String(lg1b.void || '').trim() === 'نعم', 'void=' + lg1b.void);
  ok('سبب الإلغاء على القيد', /— ملغى: /.test(String(lg1b.notes || '')) && /الغلط/.test(String(lg1b.notes || '')), String(lg1b.notes));
  const row1b = D.db.prepare('SELECT * FROM bol_payments WHERE id=?').get(id1);
  ok('الدفعة معلّمة ملغية (مفيش حذف)', !!row1b.voided_at && row1b.voided_by === U.username, 'voided_at=' + row1b.voided_at);
  const back = closing('P-CLT');
  ok('رصيد الطرف رجع بالظبط زي قبل الدفعة', Math.abs(back - base) < 0.001, 'before=' + base + ' afterVoid=' + back);
  const sum = PAY.summary({ operation: 'OP-1', cur: 'EGP' });
  ok('المدفوع رجع صفر والمتبقي رجع كامل', Number(sum.paid) === 0 && Math.abs(Number(sum.remaining) - Number(sum.due)) < 0.001, JSON.stringify(sum));
  ok('والبوابة رجعت صفر (مفيش تحصيل)', Number(PG.paidFor(comp, 'OP-1').collected) === 0, JSON.stringify(PG.paidFor(comp, 'OP-1')));

  // ===== ٣) إلغاء مرتين =====
  console.log('== ٣) إعادة الإلغاء = لا أثر تاني ==');
  const notes1 = String(ledgerRow(row1.ledger_code).notes || '');
  let t = null; try { PAY.voidPayment(U, id1, { reason: 'محاولة تانية' }); } catch (e) { t = e; }
  ok('إلغاء تاني بيترفض', !!t && /ملغية بالفعل/.test(t.message), t && t.message);
  ok('ملاحظات القيد ما اتكررتش', String(ledgerRow(row1.ledger_code).notes || '') === notes1 && voidMarks(ledgerRow(row1.ledger_code).notes) === 1);

  // ===== ٤) قيد متمسوح ⇒ توقف =====
  console.log('== ٤) القيد المفقود = الإلغاء مرفوض ==');
  const p2 = PAY.addPayment(U, { operation: 'OP-1', amount: 1000, cur: 'EGP', paid_at: '2026-12-31T11:00:00Z' }, '');
  const row2 = D.db.prepare('SELECT * FROM bol_payments WHERE id=?').get(p2.id);
  D.db.prepare('DELETE FROM ledger WHERE code=?').run(row2.ledger_code);
  D.db.prepare("UPDATE bol_payments SET ledger_code='LG-GONE' WHERE id=?").run(p2.id);
  t = null; try { PAY.voidPayment(U, p2.id, { reason: 'إلغاء بعد ما القيد اتمسح' }); } catch (e) { t = e; }
  ok('الإلغاء اترفض لأن القيد مش موجود', !!t && t.status === 400 && /مش موجود/.test(t.message), t && (t.status + ' ' + t.message));
  ok('الدفعة ما اتلغتش', !D.db.prepare('SELECT voided_at FROM bol_payments WHERE id=?').get(p2.id).voided_at);
  ok('والمتبقي لسه محسوب عليها', Number(PAY.summary({ operation: 'OP-1', cur: 'EGP' }).paid) === 1000, JSON.stringify(PAY.summary({ operation: 'OP-1', cur: 'EGP' })));

  // ===== ٥) سبب إجباري =====
  const p3 = PAY.addPayment(U, { operation: 'OP-1', amount: 500, cur: 'EGP', paid_at: '2026-12-31T12:00:00Z' }, '');
  t = null; try { PAY.voidPayment(U, p3.id, { reason: '' }); } catch (e) { t = e; }
  ok('من غير سبب الإلغاء بيترفض', !!t && t.status === 400, t && t.message);
  ok('والقيد لسه حي', String(ledgerRow(D.db.prepare('SELECT ledger_code FROM bol_payments WHERE id=?').get(p3.id).ledger_code).void || '').trim() !== 'نعم');

  const failed = results.filter((x) => !x.pass);
  console.log('\n== النتيجة: ' + (results.length - failed.length) + '/' + results.length + ' ناجح ==');
  if (failed.length) { console.log('فاشل: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.error('CRASH: ' + (e && e.stack || e)); process.exit(1); });
