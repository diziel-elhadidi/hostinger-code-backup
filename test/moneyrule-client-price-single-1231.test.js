'use strict';
// ============================================================================
// test/moneyrule-client-price-single-1231.test.js
// ٣١ ديسمبر ٢٠٢٦ — «سعر العميل رقم واحد» (قرار main بعد مقارنة الفرعين):
//   ١) client_price = اللي العميل بيدفعه فعلاً قبل الضريبة (فيه الإداري والتأمين).
//   ٢) الإداري بيتشال من السعر في split — مش بيتضاف فوقه (DEF-ADMIN-DOUBLE:
//      moneyrule.js كان بيعمل preVat = T + admin فالإداري بيتحسب مرتين).
//   ٣) ديزل بالسالب = رفض DIESEL_NEGATIVE مش تحذير (قرار محمد 322895746).
//   ٤) الفاتورة مفيش فيها سطر إداري ولا قسط تأمين مضاف فوق السعر.
//
//   الأرقام المرجعية (مالك ٨٠٬٠٠٠ · ٨٠/١٣/٨/٢/٣ · ضريبة ١٤٪):
//     عميل ١٠٣٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠ · ديزل إجمالي ٨٬٠٠٠ · صافي ٥٬٠٠٠
//     إداري ٣٬٠٠٠ · ضريبة ١٤٬٤٢٠ · إجمالي ١١٧٬٤٢٠
//
//   node test/moneyrule-client-price-single-1231.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const MR = require(path.join(ROOT, 'moneyrule'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });

const S = {
  truck_pct: 0.80, insurance_reserve_pct: 0.13, diesel_pct: 0.08,
  agent_commission_pct: 0.02, admin_fee_pct: 0.03, vat_rate: 0.14,
  insurance_mode: 'percent', insurance_off: '0',
};

console.log('\n== ١) build: العميل بيدفع الرقم اللي فيه كل حاجة');
const b = MR.build(80000, { settings: S });
ok(b.ok === true, 'الحساب اشتغل', b);
eq(b.base_b, 100000, 'الأساس B = ٨٠٬٠٠٠ ÷ ٠٫٨٠');
eq(b.client_price, 103000, 'client_price = ١٠٣٬٠٠٠ — اللي العميل بيدفعه قبل الضريبة');
eq(b.freight_price, 100000, 'freight_price = سعر النقل قبل الإداري (حقل منفصل، مش نفس الاسم)');
eq(b.admin, 3000, 'الإداري ٣٬٠٠٠ جوّه السعر');
eq(b.insurance_reserve, 13000, 'التأمين ١٣٬٠٠٠ جوّه السعر');
eq(b.diesel, 8000, 'ديزل إجمالي ٨٬٠٠٠ (فيه الإداري)');
eq(b.diesel_net, 5000, 'ديزل صافي ٥٬٠٠٠');
eq(b.pre_vat, 103000, 'قبل الضريبة = client_price (من غير إضافات)');
eq(b.vat, 14420, 'الضريبة ١٤٬٤٢٠');
eq(b.total, 117420, 'الإجمالي ١١٧٬٤٢٠');
ok(b.closes === true, 'الهوية بتقفل');

console.log('\n== ٢) split(build().client_price) بيرجّع نفس الأرقام — من أي مدخل');
const sp = MR.split(b.client_price, 80000, { settings: S });
ok(sp.ok === true, 'التوزيع اشتغل', sp);
eq(sp.client_price, b.client_price, 'client_price زي ما هو');
eq(sp.insurance_reserve, b.insurance_reserve, 'نفس التأمين');
eq(sp.agent, b.agent, 'نفس الوكيل');
eq(sp.admin, b.admin, 'نفس الإداري');
eq(sp.diesel, b.diesel, 'نفس ديزل الإجمالي');
eq(sp.diesel_net, b.diesel_net, 'نفس ديزل الصافي');
eq(sp.pre_vat, b.pre_vat, 'نفس اللي العميل بيدفعه قبل الضريبة — مفيش إداري مضاف تاني');
eq(sp.vat, b.vat, 'نفس الضريبة');
eq(sp.total, b.total, 'نفس الإجمالي');
eq(sp.deviation, 0, 'السعر مطابق للقاعدة ⇒ انحراف صفر');

console.log('\n== ٣) الإداري مايتضاعفش لما السعر يبقى فيه الإداري');
ok(sp.pre_vat === sp.client_price, 'pre_vat = client_price (مش client_price + admin)', { pre_vat: sp.pre_vat, client_price: sp.client_price });
eq(sp.pre_vat + sp.admin, b.client_price + 3000, 'لو الإداري اتضاف تاني كان الوقت ده فرق ٣٬٠٠٠ — بيحصل بس لو الغلطة رجعت');

console.log('\n== ٤) ديزل بالسالب = رفض مش تحذير');
const neg = MR.split(92000, 80000, { settings: S });
ok(neg.ok === false, 'السعر اللي بيخلّي ديزل سالبة مرفوض', neg);
ok(neg.code === 'DIESEL_NEGATIVE', 'الكود DIESEL_NEGATIVE', neg.code);
eq(neg.shortfall, 6000, 'الناقص ٦٬٠٠٠ مذكور في الرفض');
ok(typeof neg.message === 'string' && neg.message.length > 10, 'فيه رسالة واضحة للمستخدم');
const edge = MR.split(98000, 80000, { settings: S });
ok(edge.ok === true && edge.diesel_net === 0, 'الحد الأدنى صفر بيعدي (ديزل صافي صفر)', edge.diesel_net);

console.log('\n== ٥) الفاتورة: مفيش سطر إداري ولا تأمين مضاف فوق السعر');
const inv = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
ok(!/description: 'مصاريف إدارية'/.test(inv), 'مفيش سطر «مصاريف إدارية» على الفاتورة');
ok(!/\+ _prem/.test(inv), 'مفيش قسط تأمين مضاف على وعاء الفاتورة');
ok(!/premiumOf\(o\)/.test(inv), 'الفاتورة مابتناديش premiumOf عشان تضيفه');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
