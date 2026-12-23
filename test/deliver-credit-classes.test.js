"use strict";
// ============================================================================
// DELIVER-CREDIT-CLASSES — الآجل بيفتح التسليم للشركة/المصنع/المورد بس
//   قرار محمد ٢٢ ديسمبر: «الآجل معلومة مش منع» (عن الشركات)
//   قرار محمد ١٩ ديسمبر: «العميل الفرد لازم يدفع عربون قبل ما العربية تتحرك»
//   ⇒ فرد مكتوب على عرضه «آجل 30 يوم» = نص على عرض، مش سياسة ائتمان معتمدة.
//     البوابة تفضل تقيس التحصيل. نفس منطق EXEMPT_CLASSES في paygate.
//   node test/deliver-credit-classes.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('delcred');
const D = H.D, ins = H.ins;
const DG = require(path.join(__dirname, '..', 'delivergate'));
const K = require(path.join(__dirname, '..', 'compute'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const now = D.now();

const mk = (tag, cls, terms, partyTaxClass) => {
  ins('parties', { code: 'CL-' + tag, type: 'عميل مباشر', name: 'عميل ' + tag, status: 'نشط', approval: 'معتمد', tax_class: partyTaxClass || null, credit_limit: 0, created_at: now });
  ins('offers', { code: 'OF-' + tag, date: '2026-12-01', client: 'CL-' + tag, from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10000, tons: 20, pay_terms: terms, approval: 'معتمد', created_at: now });
  ins('operations', { code: 'OP-' + tag, offer: 'OF-' + tag, status: 'تم التسليم', start_date: '2026-12-02', truck: 'TR-' + tag, tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 10000, c_class: cls, created_at: now, approval: 'معتمد', is_test: 0 });
};
mk('CO', 'شركة', 'آجل 30 يوم', 'شركة');
mk('FA', 'مصنع', 'آجل 45 يوم', 'مصنع');
mk('IN', 'فرد', 'آجل 30 يوم', 'فرد');
mk('NC', '', 'credit30', null);

try { D.bump(); } catch (e) { }
const comp = K.computeAll();
const chk = (op) => DG.check(op, comp);

const co = chk('OP-CO');
ok(co && co.why === 'CREDIT_TERMS', 'شركة بآجل حر النص => التسليم مفتوح (الآجل معلومة مش منع)', JSON.stringify({ ok: co && co.ok, why: co && co.why }));
const fa = chk('OP-FA');
ok(fa && fa.why === 'CREDIT_TERMS', 'مصنع بآجل حر النص => التسليم مفتوح', JSON.stringify({ why: fa && fa.why }));
const inn = chk('OP-IN');
ok(inn && inn.ok === false, 'فرد بآجل حر النص => التسليم مقفول (الفرد يدفع)', JSON.stringify({ ok: inn && inn.ok, why: inn && inn.why }));
ok(inn && inn.why === 'BALANCE_OPEN', 'فرد بآجل: البوابة قاست التحصيل مش الآجل', inn && inn.why);
ok(inn && inn.credit_text_only === true, 'الفحص بيقول إن الآجل نص على العرض مش سياسة ائتمان', inn && inn.credit_text_only);
// الفئة الفاضية مش بتوصل من compute (بيملاها من تصنيف العميل وافتراضيه «شركة»)،
// فبنقيسها على خريطة مصنوعة — نفس اللي الحارس بيقراه.
const fakeComp = { maps: { ops: new Map([['OP-NC', { code: 'OP-NC', status: 'تم التسليم', c_class: '', client_price: 10000, c_cur: 'جنيه', pay_terms: 'credit30' }]]), off: new Map() } };
const nc = DG.check('OP-NC', fakeComp);
ok(nc && nc.ok === false, 'فئة فاضية + credit30 => مقفول (الفاضي مش إعفاء)', JSON.stringify({ ok: nc && nc.ok, why: nc && nc.why, cls: nc && nc.client_class }));
ok(nc && nc.why === 'BALANCE_OPEN', 'فئة فاضية: البوابة قاست التحصيل', nc && nc.why);

console.log('');
// 2026-12-23: كان بيسيب سيرفر الهارنس مفتوح فالعملية تعلّق بعد آخر ✓ (rc=124 على تايم أوت ١٥ و٦٠).
// نفس اللي بيعمله H.done() — نقفل المقبض الأول ونسجّل لو القفل نفسه فشل، بعدها كود الخروج من نتيجة الفحوص.
try { H.server.close(); } catch (e) { console.log('WARN close: ' + (e && e.message)); }
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK deliver-credit-classes — كل الفحوص خضراء');
process.exit(0);
