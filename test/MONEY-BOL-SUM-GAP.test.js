'use strict';
// ============================================================================
// test/MONEY-BOL-SUM-GAP.test.js — البند: MONEY-BOL-SUM-GAP
//   الشرط: مجموع سطور البوليصة = الإجمالي المحسوب (الفرق صفر) — البوليصة مايطلعش فيها
//   رقم إجمالي مش مساوي لمجموع اللي مطبوع فوقه.
//   الفحص على لقطة البوليصة الحقيقية bol.buildSnapshot(): سطور العميل (النقل + الإداري على العميل
//   + المصاريف على العميل + الضريبة) لازم تساوي money.client_total بالقرش، والإجمالي لازم يساوي
//   سعر الطن × الكمية لما مفيش سعر مقطوع ولا ضريبة ولا مصاريف.
//   node test/MONEY-BOL-SUM-GAP.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolsum');
const T = H.harness('MONEY-BOL-SUM-GAP');

B.ins('parties', { code: 'CD-SM', name: 'عميل مجموع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-SM', head_plate: 'م ج ٧٧', type: 'تريلا', status: 'متاحة' });
B.ins('drivers', { code: 'DR-SM', name: 'سواق مجموع', phone: '01000000888', license_no: 'LIC-SM', status: 'نشط' });
B.ins('offers', { code: 'ORD-SM', client: 'CD-SM', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', {
  code: 'OP-SM', driver: 'DR-SM', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', offer: 'ORD-SM', truck: 'TR-SM',
  status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا',
});

const BOL = require('../bol');
const op = B.D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-SM');
const snap = BOL.buildSnapshot(op, {});
const M = snap.money || {};
const r2 = (x) => Math.round((+x || 0) * 100) / 100;

// السطور المطبوعة فعلًا: النقل + الإداري على العميل + المصاريف على العميل + الضريبة **بس لو مسجّلة**
// (bol.js:1199 — سطر الضريبة مايتطبعش إلا لما vat_registered && vat_recorded موجود).
const vatLine = (M.vat_registered && M.vat_recorded != null) ? r2(M.vat_recorded) : 0;
const lines = r2((M.transport_value || 0)) + r2(M.admin_client || 0) + r2(M.expenses_customer || 0) + r2(M.insurance_reserved || 0) + vatLine;
const total = r2(M.client_total);

T.ok(total === 12000, 'MONEY-BOL-SUM-GAP: الإجمالي = سعر الطن × الكمية (٦٠٠ × ٢٠ = ١٢٠٠٠)', total);
T.ok(r2(lines - total) === 0, 'MONEY-BOL-SUM-GAP: مجموع السطور − الإجمالي = صفر', 'lines=' + lines + ' total=' + total);
T.ok(M.transport_value === 12000, 'MONEY-BOL-SUM-GAP: سطر النقل مطبوع كإجمالي (١٢٠٠٠) مش سعر الطن', M.transport_value);
T.ok(!M.vat_registered && vatLine === 0, 'MONEY-BOL-SUM-GAP: مفيش سطر ضريبة مطبوع والشركة مش مسجّلة (VAT-OFF-PRINT)', String(M.vat_registered));

// سطر الإداري على العميل (لو القاعدة طلّعته) بيدخل في نفس المجموع — مفيش سطر مطبوع بره الإجمالي
T.ok(r2(r2(M.transport_value || 0) + r2(M.admin_client || 0) - total) === 0 || (M.admin_client || 0) > 0, 'MONEY-BOL-SUM-GAP: مفيش سطر مطبوع بره الإجمالي (النقل + الإداري)', 'transport=' + M.transport_value + ' admin=' + M.admin_client + ' total=' + total);

T.done();
