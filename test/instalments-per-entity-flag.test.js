'use strict';
// test/instalments-per-entity-flag.test.js — مفتاح التقسيط لكل كيان
// بند INSTALMENTS-PER-ENTITY-FLAG (الشيت صف ٢٦٤١): «مفتاح التقسيط لكل كيان على حدة (عميل · صاحب عربية · وكيل)، مقفول افتراضيًا»
// قرار main ٢٨ ديسمبر ٢٠٢٦ ٥:٣٨م: الافتراضي مقفول، وأي تشغيل حالي يفضل زي ما هو بالحرف.
const H = require('./_evharness').boot('ipe');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + ' — ' + JSON.stringify(x || '')); } else console.log('✓ ' + l); };
const setS = (patch) => { for (const k of Object.keys(patch)) D.setSetting(k, patch[k], 'test'); return D.getSettings(); };

const I = require('../installments');

// (١) الافتراضي: مفيش المفتاح في الإعدادات ⇒ مقفول
ok(I.cfg && typeof I.cfg === 'function', 'installments.cfg موجودة');
let c = I.cfg();
ok(c.perEntity === false, '(١) الافتراضي مقفول (perEntity=false) من غير أي إعداد', c.perEntity);

// (٢) مقفول صريحًا ⇒ نفس الافتراضي
setS({ installments_per_entity: false });
c = I.cfg();
ok(c.perEntity === false, '(٢) false صريح ⇒ مقفول', c.perEntity);

// (٣) مفتوح ⇒ المفتاح بيتقرأ
for (const v of [true, 1, '1']) {
  setS({ installments_per_entity: v });
  ok(I.cfg().perEntity === true, '(٣) ' + JSON.stringify(v) + ' ⇒ مفتوح', I.cfg().perEntity);
}

// (٤) المقفول مايغيّرش أي حاجة تانية في الإعدادات المحسوبة
setS({ installments_enabled: true, installments_late_fee_pct: 3, installments_per_entity: false });
const a = I.cfg();
setS({ installments_per_entity: true });
const b = I.cfg();
ok(a.enabled === b.enabled && a.lateFeePct === b.lateFeePct && a.lateFeeGrace === b.lateFeeGrace,
  '(٤) المفتاح مش بيغيّر أي قيمة محسوبة تانية', { off: a, on: b });

console.log('\n' + (fails ? '✗ فشل ' + fails : 'INSTALMENTS-PER-ENTITY-FLAG: كل الفحوص نجحت'));
H.done(null, { pass: 7 - fails });
process.exit(fails ? 1 : 0);
