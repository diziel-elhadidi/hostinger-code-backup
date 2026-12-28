// UJ-SETTINGS-KEYS-PRESENT — ٢٨ ديسمبر ٢٠٢٦ (أمر main ٤:٠٣م): تعليق في نص سطر `meta.js` بلع تلات إعدادات
//   (`quote_cancel_minutes` · `paper_bol_fee` · `commission_pct/base`) فبقوا **مش موجودين** والقيمة الافتراضية صفر.
//   التيست ده بيمنع الاختفاء الصامت: كل مفتاح في DEFAULT_SETTINGS لازم قيمته مش undefined،
//   والمفاتيح الحرجة لازم تكون موجودة بقيمها.
const M = require('../meta');
const assert = require('assert');
const S = M.DEFAULT_SETTINGS || {};
const keys = Object.keys(S);
assert.ok(keys.length > 50, 'عدد مفاتيح الإعدادات معقول (' + keys.length + ')');
const undef = keys.filter((k) => S[k] === undefined);
assert.deepStrictEqual(undef, [], 'مفاتيح قيمتها undefined: ' + undef.join(', '));
const CRITICAL = { paper_bol_fee: 250, quote_cancel_minutes: 15, commission_base: 'client', admin_fee_pct: 0.03, insurance_pct: 0, min_diziel_pct: 0.08, vat_rate: 0.14 };
const missing = [], wrong = [];
for (const [k, v] of Object.entries(CRITICAL)) {
  if (!(k in S)) { missing.push(k); continue; }
  if (S[k] !== v) wrong.push(k + '=' + JSON.stringify(S[k]) + ' (متوقع ' + JSON.stringify(v) + ')');
}
assert.deepStrictEqual(missing, [], 'مفاتيح حرجة مش موجودة: ' + missing.join(', '));
assert.deepStrictEqual(wrong, [], 'مفاتيح حرجة بقيمة غلط: ' + wrong.join(' · '));
console.log('UJ-SETTINGS-KEYS-PRESENT PASS ' + JSON.stringify({ keys: keys.length, critical: Object.keys(CRITICAL).length, paper_bol_fee: S.paper_bol_fee, quote_cancel_minutes: S.quote_cancel_minutes }));
