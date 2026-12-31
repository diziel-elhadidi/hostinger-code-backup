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
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد ٨٠/٢/١٨): ٨٠٪ عربية · ٢٪ وكيل · ١٨٪ ديزل من سعر العميل، والإداري ٤٪ فوقهم.
const a = TS.calc(10000, { admin_fee_pct: 0.04, diesel_margin_pct: 0.18, agent_commission_pct: 0.02 });
const sumA = r2(a.truck_take + a.agent_commission + a.diesel_net + a.admin_fee);
assert.strictEqual(a.client_account, 10400, 'حساب العميل ١٠٤٠٠ — الفعلي ' + a.client_account);
assert.strictEqual(sumA, a.client_account, 'مورد + وكيل + ديزل + إداري = اللي العميل بيدفعه — ' + sumA + ' مقابل ' + a.client_account);
assert.strictEqual(a.check, true, 'الحساب مقفول (check = true) — كان false على كل نقلة');
assert.strictEqual(a.truck_take, 8000, 'نصيب العربية ٨٠٪ = ٨٠٠٠ — الفعلي ' + a.truck_take);
assert.strictEqual(a.diesel_net, 1800, 'نصيب ديزل ١٨٪ = ١٨٠٠ — الفعلي ' + a.diesel_net);
// ٢) نفس الشيء بالافتراضيات (٣٪ إداري · ٧٪ هامش · ٢٪ وكيل)
const b = TS.calc(10000);
const sumB = r2(b.truck_take + b.agent_commission + b.diesel_net + b.admin_fee);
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
assert.strictEqual(r2(Number(s.truck_take) + Number(s.agent_commission) + Number(s.diesel_net) + Number(s.admin_fee)), Number(s.client_account), 'نقلة حقيقية: الأربعة = ٦٣٣٤٥ — ' + JSON.stringify({ truck: s.truck_take, agent: s.agent_commission, diesel: s.diesel_net, admin: s.admin_fee, client: s.client_account }));
assert.strictEqual(s.check, true, 'نقلة حقيقية: الحساب مقفول');
console.log('SPLIT-CLOSURE-ADMIN PASS ' + JSON.stringify({ example: { client: a.client_account, sum4: sumA, check: a.check }, defaults: { client: b.client_account, sum4: sumB, check: b.check }, real_trip: { client: Number(s.client_account), truck: Number(s.truck_take), agent: Number(s.agent_commission), diesel: Number(s.diesel_net), admin: Number(s.admin_fee), check: s.check } }));
H.done(null, { pass: 10 });   // 2026-12-31 (أمر main): إعلان عدد الفحوص — الهارنس بيرفض صفر فحوص
