'use strict';
// ============================================================================
// OWNER-SHARE-7-3-90 — نصيب المنفّذ = سعر العميل − ديزل ٧٪ − وكيل ٣٪ (لو فيه وكيل).
//   مصدر القرار: محمد ٢٨ ديسمبر ٨:٥٩م (عبر main) — «ديزل ٧٪ · الوكيل ٣٪ · المنفّذ ٩٠٪، قابلة
//   للتعديل من الإعدادات المالية، والكود يقراها وقت الطلب ويجمّدها على الطلب».
//   نموذج محمد ٢٨ ديسمبر ٩:٠٨–٩:١٠م: عميل ١٫٠٣ · مالك ٠٫٩٣ − تأمين ١٣٪ = ٠٫٨٠ · ديزل ٠٫١٠ − وكيل ٢٪ = ٠٫٠٨.
//   تصحيح محمد ٢٨ ديسمبر ٩:٠١م: «العمولة من نسبة ديزل مش من المالك» ⇒ المنفّذ ٩٧٦٥ في الحالتين،
//   وديزل ٧٣٥ منها ٣١٥ للوكيل. الفاتورة ١٠٨١٥ في الحالتين.
//   node test/owner-share-7-3-90.test.js
// ============================================================================
const H = require('./_evharness').boot('owner7390');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'OWNER-SHARE-7-3-90: ' + l, x);
const D = H.D, ins = H.ins;
const TS = require('../tripsplit');
const PL = require('../pricelayer');
const now = D.now();

ins('parties', { code: 'CL-OS', type: 'عميل مباشر', name: 'عميل القسمة', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('parties', { code: 'AG-OS', type: 'وكيل', name: 'وكيل القسمة', status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'TR-NOAG', name: 'بلا وكيل', status: 'نشط' });
ins('trucks', { code: 'TR-AG', name: 'بوكيل', status: 'نشط', agent: 'AG-OS' });
ins('offers', { code: 'OF-OS', date: '2026-12-20', client: 'CL-OS', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 10500, tons: 20, trucks_needed: 1, approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
const mkOp = (code, truck) => ins('operations', { code: code, offer: 'OF-OS', start_date: '2026-12-20', truck: truck, status: 'تحت التشغيل', tons: 20, c_rate: 10500, c_cur: 'جنيه', s_cur: 'جنيه', created_at: now });
const opA = 'OP-OS-A', opB = 'OP-OS-B';
mkOp(opA, 'TR-NOAG'); mkOp(opB, 'TR-AG');
D.bump();

const fr = (code) => { const r = TS.freezeRates(code, { by: 'elhadidi' }); return r && r.frozen; };
const fA = fr(opA), fB = fr(opB);
const row = (c) => D.db.prepare('SELECT * FROM op_split WHERE operation=?').get(c) || {};
const split = (c) => { const r = row(c); return PL.splitPrice(10500, 'single', 8400, 0, { admin_pct: r.admin_fee_pct, comm_pct: r.diesel_margin_pct, agent_pct: r.agent_commission_pct }); };

// ١) النسب المتجمّدة
H.ok(Number(row(opA).diesel_margin_pct) === 0.08, 'ديزل ٨٪ متجمّدة على النقلة (قرار ٣١ ديسمبر)', row(opA).diesel_margin_pct);
H.ok(Number(row(opA).agent_commission_pct) === 0, 'نقلة بلا وكيل: عمولة الوكيل متجمّدة صفر', row(opA).agent_commission_pct);
H.ok(Number(row(opB).agent_commission_pct) === 0.02, 'نقلة بوكيل: عمولة الوكيل ٢٪ (نموذج ٩:٠٨م)', row(opB).agent_commission_pct);

// ٢) المبالغ
const sA = split(opA), sB = split(opB);
H.ok(Number(sA.cost_budget) === 8295, '١٠٬٥٠٠ من غير وكيل ⇒ المالك ٨٬٢٩٥ (الباقي بعد ديزل ٨٤٠ وتأمين ١٬٣٦٥)', sA.cost_budget);
H.ok(Number(sB.cost_budget) === 8085, '١٠٬٥٠٠ بوكيل ⇒ المالك ٨٬٠٨٥ (الباقي بعد ديزل ٨٤٠ وتأمين ١٬٣٦٥ ووكيل ٢١٠)', sB.cost_budget);
H.ok(Number(sA.invoice) === 10500 && Number(sB.invoice) === 10500, 'الفاتورة = المدفوع ١٠٬٥٠٠ في الحالتين (الإداري جوّه الـ٨٪)', { a: sA.invoice, b: sB.invoice });
H.ok(Number(sA.dizel_take) === 840 && Number(sB.dizel_take) === 882, 'ديزل: ٨٤٠ من غير وكيل · ٨٨٢ بوكيل (فرق الوكيل ٤٢ بيروح لديزل)', { a: sA.dizel_take, b: sB.dizel_take });
H.ok(Number(sB.agent) === 168 && Number(sA.agent) === 0, 'عمولة الوكيل ١٦٨ (٢٪ × سعر المالك ٨٬٤٠٠) في حالة الوكيل وصفر غير كده', { a: sA.agent, b: sB.agent });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
