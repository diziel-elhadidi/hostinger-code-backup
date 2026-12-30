'use strict';
// ============================================================================
// test/vat-per-bol-question.test.js
// بند VAT-PER-BOL-QUESTION — قرار محمد ٢٥ ديسمبر ٢٠٢٦: «طيب مانقدر نفتحه ونلغيه على أي طلب».
//
//  ١) الإعداد العام vat_registered افتراضي بس — مقفول = مفيش ضريبة تتحسب لوحدها.
//  ٢) سويتش الضريبة على البوليصة/الطلب نفسه (operations.c_vat) — يفتح ويقفل على الطلب ده.
//  ٣) يا سطر الضريبة والمبلغ مع بعض، يا مفيش الاتنين.
//  ٤) الفاتورة والدفتر بيقراوا سويتش البوليصة، مش الإعداد العام.
//  ٥) تغيير السويتش بعد الإصدار يتسجل (مين/امتى/قبل/بعد) وممنوع على بوليصة مقفولة ماليًا.
//
// التشغيل: node test/vat-per-bol-question.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('vatbol');
const D = H.D;
let fails = 0, passes = 0;   // TEST-SELF-COUNTER-WRONG: العدّاد المحلي لازم يروح للهارنس، وإلا التقرير بيقول «٠ فحص»
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(JSON.stringify(x)).slice(0, 220) : '')); } else { passes++; console.log('✓ ' + l); } };

const now = D.now();
const ROOT = path.join(__dirname, '..');
const IN = require(path.join(ROOT, 'invoices'));
const J = require(path.join(ROOT, 'journal'));
const B = require(path.join(ROOT, 'bol'));
const VS = require(path.join(ROOT, 'vatswitch'));

// ---------- إعداد: السويتش العام مقفول + وعاء الضريبة = إجمالي الخدمة ----------
try { D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); } catch (e) {}
D.setSetting('vat_rate', 0.14);
D.setSetting('vat_base_by_service', { trip_lump: 'total' });
D.bump();

const setSwitch = (v) => { if (v == null) D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); else D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered',?)").run(JSON.stringify(v)); D.bump(); };

H.ins('parties', { code: 'CL-V1', type: 'عميل مباشر', name: 'عميل ضريبة', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-V1', date: '2026-12-01', client: 'CL-V1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });

function mkOp(code, vatChoice) {
  const row = { code, offer: 'OF-V1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-V1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0, c_cur: 'جنيه', s_cur: 'جنيه' };
  if (vatChoice !== undefined) row.c_vat = vatChoice;
  H.ins('operations', row);
  return row;
}

// ---------- ١+٢) البوليصة بتقرا سويتشها هي ----------
const EXTRA = { trucks: { code: 'TR-V1', type: 'تريلا', head_plate: 'س ن ص 555', head_exp: '2027-06-01' }, drivers: { code: 'DR-V1', name: 'سواق تجريبي' }, parties: { code: 'CL-V1', name: 'عميل ضريبة' } };
const bolOf = (trip) => { const snap = B.buildSnapshot(trip, EXTRA); const html = B.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'CCCC-0001', bol_no: 'DZL-2026-0091', signatures: [] }, 'client', {}); return { money: snap.money || {}, html }; };
const TRIP = { code: 'OP-V0', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', on_time: 'نعم', client: 'CL-V1', supplier: 'SUP-V1', truck: 'TR-V1', driver: 'DR-V1', qty_plan: 20, tons: 20, c_rate: 10000, s_rate: 8000, c_cur: 'جنيه', s_cur: 'جنيه', c_calc: 'بالنقلة (مبلغ مقطوع)', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضائع عامة', client_name: 'عميل ضريبة', supplier_name: 'مورد تجريبي' };

setSwitch(null);
let r = bolOf(Object.assign({}, TRIP, { c_vat_amt: 2800 }));
ok(r.money.client_total === r.money.client_prevat, '(١) الإعداد العام مقفول + البوليصة لسه مختارتش ⇒ إجمالي البوليصة = قبل الضريبة بالحرف', { total: r.money.client_total, prevat: r.money.client_prevat });
ok(!/ضريبة القيمة المضافة/.test(r.html), '(١) ومفيش سطر ضريبة في البوليصة');

r = bolOf(Object.assign({}, TRIP, { c_vat: 'نعم', c_vat_amt: 2800 }));
ok(r.money.vat_registered === true, '(٢) سويتش البوليصة «نعم» بيفتح الضريبة حتى والإعداد العام مقفول', r.money.vat_registered);
ok(r.money.client_total === Math.round((r.money.client_prevat + 2800) * 100) / 100, '(٢) والإجمالي = قبل الضريبة + ٢٬٨٠٠ (المبلغ والسطر مع بعض)', { total: r.money.client_total, prevat: r.money.client_prevat });
ok(/ضريبة القيمة المضافة/.test(r.html) && /2,800\.00/.test(r.html), '(٢) وسطر الضريبة ظاهر بمبلغه');

setSwitch('true');
r = bolOf(Object.assign({}, TRIP, { c_vat: 'لا', c_vat_amt: 2800 }));
ok(r.money.vat_registered === false, '(٢) سويتش البوليصة «لا» بيقفل الضريبة حتى والإعداد العام مفتوح', r.money.vat_registered);
ok(r.money.client_total === r.money.client_prevat, '(٢) والإجمالي = قبل الضريبة — مفيش رقم نص-نص', { total: r.money.client_total, prevat: r.money.client_prevat });
ok(!/ضريبة القيمة المضافة/.test(r.html), '(٢) ومفيش سطر ضريبة — السطر والمبلغ مش موجودين مع بعض');
setSwitch(null);

// ---------- ٤) الفاتورة والدفتر بيقراوا سويتش البوليصة ----------
mkOp('OP-V1');                       // لسه مختارتش ⇒ الافتراضي (مقفول)
mkOp('OP-V2', 'نعم');                // مفتوح على الطلب
mkOp('OP-V3', 'لا');                 // مقفول على الطلب

const inv = (code) => { try { IN.createFromOp({ opCode: code, dueDays: null, user: 'admin', notes: 'vat per bol' }); } catch (e) { return { err: e }; } return { row: H.db.prepare('SELECT * FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(code) }; };

const i1 = inv('OP-V1');
ok(!!i1.row, '(١) فاتورة النقلة اللي مختارتش طلعت', i1.err && i1.err.message);
const sub1 = i1.row ? Number(i1.row.subtotal) : 0;
ok(i1.row && Number(i1.row.vat_amount) === 0, '(١) ومفيش ضريبة عليها — الافتراضي مقفول', i1.row && { vat: i1.row.vat_amount, total: i1.row.total });
ok(i1.row && Math.abs(Number(i1.row.total) - sub1) < 0.01, '(١) وإجماليها = قبل الضريبة بالحرف', i1.row && { total: i1.row.total, subtotal: i1.row.subtotal });

const i2 = inv('OP-V2');
const sub2 = i2.row ? Number(i2.row.subtotal) : 0;
ok(!!i2.row, '(٤) فاتورة النقلة المفتوحة طلعت', i2.err && i2.err.message);
ok(i2.row && Math.abs(Number(i2.row.vat_amount) - Math.round(sub2 * 14) / 100) < 0.02, '(٤) ضريبتها ١٤٪ من صافيها — الفاتورة بتقرا سويتش البوليصة مش الإعداد العام', i2.row && { vat: i2.row.vat_amount, subtotal: i2.row.subtotal });
ok(i2.row && Math.abs(Number(i2.row.total) - (sub2 + Number(i2.row.vat_amount))) < 0.02, '(٤) وإجماليها = الأساس + الضريبة مع بعض', i2.row && { total: i2.row.total, subtotal: i2.row.subtotal, vat: i2.row.vat_amount });

setSwitch('true');
const i3 = inv('OP-V3');
ok(!!i3.row, '(٤) فاتورة النقلة المقفولة طلعت', i3.err && i3.err.message);
ok(i3.row && Number(i3.row.vat_amount) === 0, '(٤) ومفيش ضريبة عليها رغم إن الإعداد العام مفتوح — سويتش البوليصة هو الحاكم', i3.row && i3.row.vat_amount);
setSwitch(null);

// الدفتر
const entries = J.build({});
const of = (code) => entries.filter((e) => e.operation === code || e.ref === code);
const vatCredit = (es) => es.reduce((a, e) => a + (e.lines || []).filter((l) => l.group === 'ضريبة القيمة المضافة').reduce((x, l) => x + (Number(l.credit) || 0), 0), 0);
const clientDebit = (es) => es.filter((e) => e.kind === 'فاتورة عميل').reduce((a, e) => a + (e.lines || []).filter((l) => l.group === 'العملاء').reduce((x, l) => x + (Number(l.debit) || 0), 0), 0);

const vat2 = i2.row ? Number(i2.row.vat_amount) : 0;
ok(Math.abs(vatCredit(of('OP-V2')) - vat2) < 0.02 && vat2 > 0, '(٤) الدفتر: قيد فاتورة النقلة المفتوحة فيه الضريبة على حساب الضريبة', { ledger: vatCredit(of('OP-V2')), invoice: vat2 });
ok(Math.abs(clientDebit(of('OP-V2')) - Number(i2.row.total)) < 0.02, '(٤) والعميل مدين بإجمالي الفاتورة — الأساس والضريبة مع بعض', { ledger: clientDebit(of('OP-V2')), invoice: i2.row.total });
ok(vatCredit(of('OP-V1')) === 0 && vatCredit(of('OP-V3')) === 0, '(٤) والنقلتين التانيين مفيش عليهم ضريبة في الدفتر خالص', { v1: vatCredit(of('OP-V1')), v3: vatCredit(of('OP-V3')) });
ok(Math.abs(clientDebit(of('OP-V1')) - Number(i1.row.total)) < 0.02, '(٤) والعميل مدين بإجمالي فاتورته بس — مفيش رقم نص-نص', { ledger: clientDebit(of('OP-V1')), invoice: i1.row.total });
ok((entries.vat_violations || []).length === 0, '(٤) والدفتر كله مفيش فيه قيد مش متوازن ولا ضريبة مدفونة', (entries.vat_violations || []).length);

// ---------- ٥) قاعدة التغيير ----------
const open = { code: 'OP-V1', status: 'تم التسليم', c_vat: 'لا' };
const closed = { code: 'OP-V9', status: 'مقفلة مالياً', c_vat: 'لا' };
const c1 = VS.checkChange({ existing: closed, to: 'نعم', user: { username: 'acc1', name: 'محاسب' } });
ok(!c1.ok && c1.code === 'VAT_SWITCH_LOCKED', '(٥) البوليصة المقفولة ماليًا: تغيير السويتش مرفوض', c1);
const c2 = VS.checkChange({ existing: open, to: 'نعم', user: { username: 'acc1', name: 'محاسب' } });
ok(c2.ok && c2.changed, '(٥) البوليصة المفتوحة: التغيير مسموح', c2);
ok(c2.record && c2.record.from === 'لا' && c2.record.to === 'نعم' && c2.record.by === 'محاسب' && !!c2.record.at, '(٥) والتغيير متسجل: مين (محاسب) · قبل (لا) · بعد (نعم) · امتى', c2.record);
const c3 = VS.checkChange({ existing: open, to: 'لا', user: { username: 'acc1' } });
ok(c3.ok && !c3.changed, '(٥) نفس القيمة = مفيش تغيير ومفيش تسجيل', c3);

// ---------- ٣) مفيش رقم نص-نص: الفحص بيرفض الإجمالي اللي فيه ضريبة والسطر مش موجود ----------
const VG = require(path.join(ROOT, 'vatguard'));
const bad = VG.checkTotal({ base: 10000, vat: 1400, total: 11400, on: false, where: 'اختبار' });
ok(!bad.ok && bad.violations.some((v) => v.code === 'VAT_HIDDEN'), '(٣) إجمالي فيه ضريبة والضريبة مقفولة ⇒ مخالفة VAT_HIDDEN', bad.violations);
const good = VG.checkTotal({ base: 10000, vat: 1400, total: 11400, on: true, where: 'اختبار' });
ok(good.ok, '(٣) والسطر والمبلغ مع بعض ⇒ سليم', good.violations);

console.log('\nVAT-PER-BOL-QUESTION: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
try { H.done(null, { pass: passes, fail: fails }); } catch (e) {}
process.exit(fails ? 1 : 0);
