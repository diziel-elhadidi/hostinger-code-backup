"use strict";
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 9dfb7a772) ──
//   اتغير إيه: اتشال process.exit اليدوي في الآخر.
//   ليه: البند TEST-HANGS-AFTER-PASS: السبب الحقيقي كان ٣ مؤقتات مش unref (tenders.js · sla.js · automation.js) واتصلح في الكود؛ الخروج اليدوي كان بيغطي عليه.
//   القياس المستقل: على الكود من غير إصلاح المؤقتات التيست بيعلّق (timeout ٣٠ث ⇒ rc=124).
// ============================================================================
// PAYTERMS-CREDIT-FREEFORM — «آجل 30 يوم» ميعاد سداد آجل، مش نص مجهول
//   الحقل pay_terms حر النص في meta.js (text) واللي متخزّن على برود صيغ مختلفة
//   (credit30 ×١٣٠ · on_delivery ×٣٨). codeOf كان بيعرف «آجل» لوحدها و«credit30»
//   بس، و«آجل 30 يوم» بيرجع null => بوابة التسليم تفتكره مش آجل وتقفل شركة
//   ليها آجل (قرار محمد ٢٢ ديسمبر: «الآجل معلومة مش منع»).
//   node test/payterms-credit-freeform.test.js
// ============================================================================
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'payterms'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

ok(P.codeOf('آجل 30 يوم') === 'credit', '«آجل 30 يوم» => credit', P.codeOf('آجل 30 يوم'));
ok(P.codeOf('اجل 45') === 'credit', '«اجل 45» => credit', P.codeOf('اجل 45'));
ok(P.codeOf('آجل ٤٥ يوم') === 'credit', 'أرقام عربية «آجل ٤٥ يوم» => credit', P.codeOf('آجل ٤٥ يوم'));
ok(P.codeOf('آجل') === 'credit', '«آجل» لوحدها زي ما هي', P.codeOf('آجل'));
ok(P.codeOf('credit30') === 'credit', 'credit30 زي ما هي', P.codeOf('credit30'));
ok(P.labelOf('آجل 30 يوم') === 'آجل بعدد أيام', 'التسمية المعروضة موحّدة', P.labelOf('آجل 30 يوم'));
ok(P.codeOf('بعد التفريغ') === 'on_delivery', '«بعد التفريغ» => on_delivery', P.codeOf('بعد التفريغ'));
ok(P.codeOf('كلام فاضي') === null, 'نص مجهول => null (مفيش تخمين)', P.codeOf('كلام فاضي'));
ok(P.codeOf('') === null, 'الفاضي => null', P.codeOf(''));
ok(P.isCredit('آجل 30 يوم') === true, 'isCredit بتقرا الصيغة الحرة');

const H = require('./_evharness').boot('ptcredit');
const D = H.D, ins = H.ins;
const DG = require(path.join(__dirname, '..', 'delivergate'));
const K = require(path.join(__dirname, '..', 'compute'));
const now = D.now();
ins('parties', { code: 'CL-P1', type: 'عميل مباشر', name: 'شركة آجل', status: 'نشط', approval: 'معتمد', tax_class: 'شركة', credit_limit: 500000, created_at: now });
ins('offers', { code: 'OF-P1', date: '2026-12-01', client: 'CL-P1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10000, tons: 20, pay_terms: 'آجل 30 يوم', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-P1', offer: 'OF-P1', status: 'تم التسليم', start_date: '2026-12-02', truck: 'TR-P1', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 10000, c_class: 'شركة', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }
const d = DG.check('OP-P1', K.computeAll());
ok(d && d.why === 'CREDIT_TERMS', 'شركة بآجل حر النص: بوابة التسليم متقفلش عليها (الآجل معلومة مش منع)', JSON.stringify({ ok: d && d.ok, why: d && d.why }));

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK payterms-credit-freeform — كل الفحوص خضراء');
// TEST-HANGS-AFTER-PASS (C-TEST-HANGS-AFTER-PASS · ١ يناير ٢٠٢٧): السبب كان تايمرات startBackground مش unref
// (tenders.js · sla.js · automation.js). اتصلحت، فالـprocess.exit اليدوي اتشال والملف بيخرج لوحده.
