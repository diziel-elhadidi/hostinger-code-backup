// SPLIT-CLOSURE-ADMIN — عيب مقيس: `tripsplit.calcFromSplit.check` («الحساب مقفول») كان بيجمع
// (مورد + وكيل + ديزل) **من غير الإداري**. بعد قرار محمد ٢٨ ديسمبر (285165102) إن الإداري بند مستقل،
// القفل بقى **false على كل نقلة** — يعني مفيش نقلة بتتقفل صح، والشاشة بتقول «الحساب مش مقفول» دايمًا.
// الإصلاح: القفل = مورد + وكيل + ديزل + إداري (+ قسط شركة التأمين لو بيروح لها) = اللي العميل بيدفعه قبل الضريبة.
// القياس قبل الإصلاح: TS.calc(10000,{admin 4%,diesel 7%,agent 2%}) ⇒ check:false (المجموع 9,300+200+500=10,000 مقابل 10,400).
const H = require('./_evharness').boot('ujv-split-closure-admin');
const TS = require('../tripsplit');
const D = H.D, assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;
// ١) المثال المرجعي بأسعار صريحة: ٤٪ إداري · ٧٪ هامش · ٢٪ وكيل
// قاعدة (قرار main ٣١ ديسمبر ٢٠٢٦): أي تيست بيستخدم الموديل القديم بيتحوّل للموديل الحالي —
//   مفيش تيست بيتشال عشان «بقى قديم». الفحص بيفضل، الأرقام بس اللي بتتغيّر.
// ٣١ ديسمبر ٢٠٢٦ (CALC-VIA-ENGINE): TS.calc بقى بيشتق المالك من المحرك، والهوية بقت
//   «مالك + تأمين + وكيل + ديزل = سعر العميل» (الإداري جوّه ديزل). القديم: عميل ١٠٬٤٠٠ ومالك ٨٬٠٠٠
//   وديزل ١٬٨٠٠ · الجديد: عميل ١٠٬٠٠٠ ومالك ٧٬٠٧٩٫٦٥ وديزل ١٬٥٩٢٫٩٢.
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد ٨٠/٢/١٨): ٨٠٪ عربية · ٢٪ وكيل · ١٨٪ ديزل من سعر العميل، والإداري ٤٪ فوقهم.
const a = TS.calc(10000, { admin_fee_pct: 0.04, diesel_margin_pct: 0.18, agent_commission_pct: 0.02 });
const sumA = r2(a.truck_take + a.agent_commission + a.diesel_net + a.insurance_reserved);
assert.strictEqual(a.client_account, 10000, 'حساب العميل = سعر العميل ١٠٬٠٠٠ — الفعلي ' + a.client_account);
assert.strictEqual(sumA, a.client_account, 'مالك + تأمين + وكيل + ديزل = اللي العميل بيدفعه — ' + sumA + ' مقابل ' + a.client_account);
assert.strictEqual(a.check, true, 'الحساب مقفول (check = true) — كان false على كل نقلة');
assert.strictEqual(a.truck_take, 7079.65, 'نصيب المالك من المحرك = ٧٬٠٧٩٫٦٥ — الفعلي ' + a.truck_take);
assert.strictEqual(a.diesel_net, 1592.92, 'نصيب ديزل = ١٬٥٩٢٫٩٢ — الفعلي ' + a.diesel_net);
// ٢) نفس الشيء بالافتراضيات (٣٪ إداري · ٧٪ هامش · ٢٪ وكيل)
const b = TS.calc(10000);
const sumB = r2(b.truck_take + b.agent_commission + b.diesel_net + b.insurance_reserved);
assert.strictEqual(sumB, b.client_account, 'بالافتراضيات: الأربعة = حساب العميل — ' + sumB + ' مقابل ' + b.client_account);
assert.strictEqual(b.check, true, 'بالافتراضيات: الحساب مقفول');
// ٣) نقلة حقيقية من قاعدة: نفس القفل على مسار splitOf
D.setSetting('insurance_premium', 'off'); D.bump();
H.ins('parties', { code: 'CL-CC', name: 'عميل قفل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', is_test: 0 });
H.ins('offers', { code: 'OF-CC', client: 'CL-CC', client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه', is_test: 0 });
H.ins('operations', { code: 'OP-CC', offer: 'OF-CC', client: 'CL-CC', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20', is_test: 0 });
D.bump();
const o = require('../compute').computeAll().maps.ops.get('OP-CC') || {};
const raw = TS.splitOf(o);
assert.strictEqual(raw.ok, true, 'التقسيم اتحسب');
const s = TS.calcFromSplit(raw);
assert.strictEqual(r2(Number(s.truck_take) + Number(s.agent_commission) + Number(s.diesel_net) + Number(s.insurance_reserved)), Number(s.client_account), 'نقلة حقيقية: مالك + تأمين + وكيل + ديزل = سعر العميل — ' + r2(Number(s.truck_take) + Number(s.agent_commission) + Number(s.diesel_net) + Number(s.insurance_reserved)) + ' مقابل ' + s.client_account);
assert.strictEqual(s.check, true, 'نقلة حقيقية: الحساب مقفول');
console.log('SPLIT-CLOSURE-ADMIN PASS ' + JSON.stringify({ example: { client: a.client_account, sum4: sumA, check: a.check }, defaults: { client: b.client_account, sum4: sumB, check: b.check }, real_trip: { client: Number(s.client_account), truck: Number(s.truck_take), agent: Number(s.agent_commission), diesel: Number(s.diesel_net), admin: Number(s.admin_fee), check: s.check } }));
H.done();
