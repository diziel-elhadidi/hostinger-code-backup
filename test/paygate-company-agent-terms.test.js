'use strict';
// ============================================================================
// PAYGATE — بوابة التحرك/الديبوزيت: على إيه بتتفتح فعلًا؟
//   الخطر اللي بيتقاس (مراجعة مستقلة ١ يناير ٢٠٢٧): «البوابة بقت بتتفتح بشرط ائتمان أو قبول شروط دفع
//   مسجّل بدل التحصيل الفعلي ⇒ شركة أو وكيل من غير قبول مسجّل هيتقفل فجأة».
//   اللي التيست ده بيثبته من الكود الفعلي (`paygate.js`):
//     • البوابة **بالتحصيل** (`paidFor` من الليدجر + bol_payments) مش بشروط دفع.
//     • الإعفاء حالتين بس: شركة بنسبة توثيق ١٠٠٪ (`docscore`) أو إعفاء يدوي مسجّل (`depositexempt`).
//     • `pay_terms` **مالهاش أي ذكر** في `paygate.js` — يعني وجود شروط دفع مسجّلة **مابيفتحش** البوابة،
//       وغيابها **مابيقفلهاش**؛ الشركة والوكيل على نفس القاعدة.
//   node test/paygate-company-agent-terms.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const H = require('./_evharness').boot('paygate-terms');
const D = H.D;
const PG = require(path.join(__dirname, '..', 'paygate.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// (٠) الكود مابيقراش شروط الدفع خالص — الدليل على إن الفتح مش بالشروط
const SRC = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(!/pay_terms/.test(SRC), '(٠) paygate.js مافيهوش أي ذكر لـpay_terms — البوابة مش بتتفتح بشروط دفع');
ok(/depositexempt/.test(SRC), '(٠) الإعفاء اليدوي المسجّل موجود (depositexempt)');
ok(/docscore/.test(SRC), '(٠) إعفاء الشركة بيعتمد على docscore (نسبة التوثيق)');

// (١) وضع البوابة «block» عشان الفحص يشتغل
try { D.setSetting('move_pay_gate_mode', 'block'); } catch (e) { }
D.bump();

const mk = (op) => ({ maps: { ops: new Map([[op.code, op]]) } });
const OP = (over) => Object.assign({ code: 'OP-PG-1', status: 'جاري التنفيذ', client_price: 21500, c_class: 'شركة', c_cur: 'جنيه', client: 'CL-PG', offer: 'OF-PG' }, over);

// (٢) شركة من غير تحصيل ⇒ مقفولة (مش بتتفتح لمجرد إنها شركة)
{ const r = PG.checkMove('OP-PG-1', mk(OP({})));
  ok(r.ok === false, '(٢) شركة من غير تحصيل ⇒ البوابة مقفولة', r);
  ok(r.why !== 'OFF', '(٢) الفحص اشتغل فعلًا (الوضع مش off)', r.why); }

// (٣) نفس الشركة ومعاها شروط دفع مسجّلة (آجل/ائتمان) ⇒ لسه مقفولة — الشروط مابتفتحش
{ const r = PG.checkMove('OP-PG-1', mk(OP({ pay_terms: 'credit', credit_days: 30 })));
  ok(r.ok === false, '(٣) شروط دفع مسجّلة (آجل ٣٠ يوم) مابتفتحش البوابة', r);
  ok(r.why !== 'CLIENT_EXEMPT' && r.why !== 'MANUAL_EXEMPT', '(٣) مفيش إعفاء اتزرع من الشروط', r.why); }

// (٤) وكيل ⇒ نفس القاعدة، مفيش إعفاء تلقائي
{ const r = PG.checkMove('OP-PG-1', mk(OP({ c_class: 'وكيل' })));
  ok(r.ok === false, '(٤) وكيل من غير تحصيل ⇒ مقفولة', r.why);
  ok(r.why !== 'CLIENT_EXEMPT', '(٤) الوكيل مابياخدش إعفاء الشركة', r.why); }

// (٥) نقلة بلا سعر ⇒ مقفولة برسالة السعر (مش إعفاء)
{ const r = PG.checkMove('OP-PG-1', mk(OP({ client_price: 0 })));
  ok(r.ok === false && r.why === 'NO_PRICE', '(٥) بلا سعر ⇒ NO_PRICE', r.why); }

// (٦) نقلة ملغية ⇒ مقفولة برسالة الإلغاء
{ const r = PG.checkMove('OP-PG-1', mk(OP({ status: 'ملغاة' })));
  ok(r.ok === false && r.why === 'CANCELED', '(٦) ملغية ⇒ CANCELED', r.why); }

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done(null, { pass, fail });
