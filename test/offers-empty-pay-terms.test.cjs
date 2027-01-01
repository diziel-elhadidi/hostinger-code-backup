'use strict';
// test/offers-empty-pay-terms.test.cjs — OFFERS-EMPTY-PAY-TERMS (٢٥ ديسمبر ٢٠٢٦).
// قبول عرض من غير شروط دفع = التزام مالي بلا تصنيف (كاش/آجل) وبوابة الائتمان مابتقدرش تحكم.
// البوابة warn افتراضيًا (تسجل) وblock بتمنع. الشرط متوصل على مسار القبول نفسه.
const H = require('./_ujops');
const { D } = H.boot('payterms');
const t = H.harness();
const W = require('../warngate');

t.ok(W.NAMES.includes('offerpayterms'), 'البوابة مسجلة باسمها في warngate', '');
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (منع فوق الحد · «القرار دلوقتي منع مش تحذير»): الوضع الافتراضي block، مش warn.
// الفحص القديم كان بيثبت warn كافتراضي — اتغيّر على القرار، وفحوص warn تحت بقت بتضبط الوضع صريح.
t.ok(W.mode('offerpayterms') === 'block', 'الوضع الافتراضي block (بتمنع)', W.mode('offerpayterms'));

// warn: مابتمنعش + بتسجل صف في جدول التحذيرات — الوضع بيتضبط صريح (الافتراضي بقى block)
D.setSetting('offerpayterms_gate_mode', 'warn');
const g1 = W.gate('offerpayterms', true, 'OF-TEST-1', { offer: 'OF-TEST-1' });
t.ok(g1.ok !== false, 'وضع warn: القبول بيعدي', JSON.stringify(g1));
const warns = (() => { try { return D.db.prepare('SELECT COUNT(*) c FROM dz_offerpayterms_warn WHERE ref=?').get('OF-TEST-1').c; } catch (e) { return 0; } })();
t.ok(warns > 0, 'وضع warn: الحالة اتسجلت في dz_offerpayterms_warn', warns);

// block: بتمنع
D.setSetting('offerpayterms_gate_mode', 'block');
const g2 = W.gate('offerpayterms', true, 'OF-TEST-2', { offer: 'OF-TEST-2' });
t.ok(g2.ok === false, 'وضع block: القبول بيتمنع', JSON.stringify(g2));

// الشرط متوصل على مسار القبول نفسه (مش في التيست بس)
const src = H.read('offers-accept.js');
t.ok(/warngate'\)\.gate\('offerpayterms', true, code/.test(src), 'offers-accept بينادي البوابة على مسار القبول', '');
t.ok(/no_pay_terms[\s\S]{0,200}من غير شروط دفع/.test(src), 'رسالة الرفض بتقول السبب (شروط الدفع)', '');
D.setSetting('offerpayterms_gate_mode', 'warn');
t.done();
