'use strict';
// ============================================================================
// test/dwell-invoice-one-system.money.behavior.test.js
// DWELL-INVOICE-ONE-SYSTEM — العطلة في الفاتورة من نظام واحد (dwell.js) + مفتاح موافقة الإدارة
//
// العيب على 6466f44b: `compute.js:379` لسه بيجمع `c_det` جوه `client_price`، والفاتورة
// بتضيف سطر عطلة تاني من `dwell.js` (بعد اعتماد الأدمن) — يعني العطلة بتتحسب مرتين:
// مرة جوه سعر النقلة (المستحقات والكشوف) ومرة في سطر الفاتورة.
//
// الإصلاح: النقلة اللي على النظام الجديد (`dwell_system='dwell_fee'`) مايتجمعش `c_det` في
// `client_price` بتاعها — العطلة تدخل الفلوس من `dwell.js` بس، وبمبلغ معتمد من الأدمن.
//
// التيست بيقيس على نقلة حقيقية في قاعدة تدريب:
//   (أ) سعر العميل (client_price) مش جواه عطلة — العطلة في سطر الفاتورة بس
//   (ب) سطر العطلة في الفاتورة واحد وبمبلغ الاعتماد (٢٠٠٠)
//   (ج) إجمالي الفاتورة = سعر العميل + العطلة المعتمدة مرة واحدة
// ============================================================================
const H = require('./_evharness').boot('dwell-one-system');
const D = H.D;
const now = D.now();

D.setSetting('dwell_fee_invoice', 'on');
// الأعمدة اللي dwell.js بيضيفها للإقلاع — بنتأكد منها هنا عشان الفيكستشر يكتب فيها فعلًا
for (const c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp']) {
  const have = D.db.prepare('PRAGMA table_info(operations)').all().some((r) => r.name === c);
  if (!have) { try { D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' TEXT'); } catch (e) { } }
}

const BASE = 20000;      // نولون النقلة
const DWELL_APPROVED = 2000;

H.ins('parties', { code: 'CL-W1', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل عطلة', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-W1', date: '2026-12-01', client: 'CL-W1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: BASE, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', {
  code: 'OP-W1', offer: 'OF-W1', client: 'CL-W1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04',
  tons: 20, c_rate: 1000, c_cur: 'جنيه', calc: 'بالوزن (طن)', approval: 'معتمد', created_at: now, is_test: 0,
  // النظام الجديد + عطلة معتمدة من الأدمن
  dwell_system: 'dwell_fee', dwell_fee_review: 'معتمد', dwell_fee_approved_egp: DWELL_APPROVED,
  // والعطلة القديمة كمان شغالة على نفس النقلة (دي اللي بتتجمّع في client_price على الأب)
  det_load_days: 10, det_review: 'معتمد', c_det_rate: 1000,
});

// فيكستشر متأكد
H.ok(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE code='OP-W1'").get().n === 1, 'فيكستشر: النقلة موجودة');
H.ok(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE code='OP-W1' AND dwell_fee_review='معتمد' AND dwell_fee_approved_egp=?").get(DWELL_APPROVED).n === 1, 'فيكستشر: اعتماد الأدمن للعطلة موجود');

const K = require('../compute');
const IN = require('../invoices');

const comp = K.computeAll();
const o = comp.maps.ops.get('OP-W1');
H.ok(!!o, 'فيكستشر: النقلة داخلة الحساب', !!o);

const dwellLine = (IN.linesFor(o).lines || []).filter((l) => /عطلة/.test(String(l.description || '')));
const subtotal = IN.linesFor(o).subtotal;

H.ok(!!o && Number(o.c_det) > 0, 'فيكستشر: الحساب شايف عطلة قديمة (c_det>0) — الحالة اللي العيب بيظهر فيها', o && o.c_det);
H.ok(!!o && Math.abs(Number(o.client_price) - (BASE + DWELL_APPROVED)) < 0.01,
  '(أ) سعر العميل = النولون + العطلة المعتمدة مرة واحدة (مش النولون + عطلة الحساب القديم)',
  o && ('client_price=' + o.client_price + ' · متوقع ' + (BASE + DWELL_APPROVED)));
H.ok(dwellLine.length === 1 && Math.abs(Number(dwellLine[0].line_total) - DWELL_APPROVED) < 0.01,
  '(ب) سطر عطلة واحد في الفاتورة بمبلغ الاعتماد', JSON.stringify(dwellLine));
H.ok(Math.abs(Number(subtotal) - (BASE + DWELL_APPROVED)) < 0.01,
  '(ج) إجمالي الفاتورة = سعر العميل + العطلة المعتمدة مرة واحدة', 'subtotal=' + subtotal);

H.done();
