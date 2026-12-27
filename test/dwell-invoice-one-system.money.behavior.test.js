'use strict';
// ============================================================================
// test/dwell-invoice-one-system.money.behavior.test.js
// DWELL-INVOICE-ONE-SYSTEM — العطلة في الفاتورة من نظام واحد (dwell.js) + اعتماد الأدمن
//
// العيب على 6466f44b: `compute.js:379` بيجمع `c_det` جوه `client_price`، والفاتورة بتضيف سطر عطلة
// تاني من `dwell.js` (بمبلغ معتمد من الأدمن). يعني النقلة اللي على النظام الجديد (`dwell_system='dwell_fee'`)
// بتدخل عطلتها في الفلوس مرتين: مرة جوه سعر العميل، ومرة في سطر الفاتورة — والأرقام بتتناقض.
//
// الفيكستشر: نقلة ٢٠٠٠٠ (١٠٠٠ × ٢٠ طن) + عطلة قديمة ١٠ أيام × ١٠٠٠ = ١٠٠٠٠ (معتمدة)
//           + عطلة النظام الجديد معتمدة ٢٠٠٠.
//
//   (أ) سعر العميل مش جواه عطلة النظام القديم (مايتجمعش c_det على نقلة dwell_fee)
//   (ب) سطر العطلة في الفاتورة واحد وبمبلغ الاعتماد (٢٠٠٠)
//   (ج) الفاتورة متسقة مع سعر العميل: الفرق = العطلة المعتمدة + الرسم الإداري بس (مش سالب)
// ============================================================================
const H = require('./_evharness').boot('dwell-one-system');
const D = H.D;
const now = D.now();

D.setSetting('dwell_fee_invoice', 'on');
for (const c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp']) {
  const have = D.db.prepare('PRAGMA table_info(operations)').all().some((r) => r.name === c);
  if (!have) { try { D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) { } }
}

const BASE = 20000, DWELL_APPROVED = 2000, ADMIN = 600;   // ٣٪ إداري على ٢٠٠٠٠

H.ins('parties', { code: 'CL-W1', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل عطلة', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-W1', date: '2026-12-01', client: 'CL-W1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: BASE, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', {
  code: 'OP-W1', offer: 'OF-W1', client: 'CL-W1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04',
  tons: 20, c_rate: 1000, c_cur: 'جنيه', calc: 'بالوزن (طن)', approval: 'معتمد', created_at: now, is_test: 0,
  dwell_system: 'dwell_fee', dwell_fee_review: 'معتمد', dwell_fee_approved_egp: DWELL_APPROVED,
  det_on: 'التحميل', det_load_days: 10, det_review: 'معتمدة', c_det_rate: 1000,
});

H.ok(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE code='OP-W1'").get().n === 1, 'فيكستشر: النقلة موجودة');
H.ok(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE code='OP-W1' AND dwell_fee_review='معتمد' AND det_review='معتمدة' AND det_load_days=10").get().n === 1, 'فيكستشر: اعتماد العطلة القديمة والجديدة مسجّل');

const K = require('../compute');
const IN = require('../invoices');
const comp = K.computeAll();
const o = comp.maps.ops.get('OP-W1');
H.ok(!!o, 'فيكستشر: النقلة داخلة الحساب', !!o);
H.ok(!!o && Number(o.c_det) === 10000, 'فيكستشر: الحساب شايف عطلة قديمة ١٠٠٠٠ (الحالة اللي العيب بيظهر فيها)', o && o.c_det);

const lf = IN.linesFor(o);
const dwellLine = (lf.lines || []).filter((l) => /عطلة/.test(String(l.description || '')));

H.ok(!!o && Math.abs(Number(o.client_price) - BASE) < 0.01, '(أ) سعر العميل = النولون بس (مفيش c_det متجمّع على نقلة dwell_fee)',
  o && ('client_price=' + o.client_price + ' · متوقع ' + BASE));
H.ok(dwellLine.length === 1 && Math.abs(Number(dwellLine[0].line_total) - DWELL_APPROVED) < 0.01,
  '(ب) سطر عطلة واحد في الفاتورة بمبلغ الاعتماد', JSON.stringify(dwellLine));
H.ok(!!o && Math.abs((Number(lf.subtotal) - Number(o.client_price)) - (DWELL_APPROVED + ADMIN)) < 0.01,
  '(ج) الفاتورة متسقة مع سعر العميل: الفرق = العطلة المعتمدة + الرسم الإداري',
  o && ('subtotal=' + lf.subtotal + ' · client_price=' + o.client_price));

H.done();
