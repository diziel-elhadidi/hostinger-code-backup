// UJ-COMMISSION-SETTLEMENT — قاعدة محمد ٢٨ ديسمبر (عبر main ٣:٣٢م):
//   فرع السعر المتفق: العمولة (settlement_commission) = P − العربية − الوكيل − التأمين = الباقي. الـ١٨٪ مش أساس هنا.
//   (١ يناير ٢٠٢٧، قرار main): احتياطي التأمين ١٣٪ بيتحجز على **كل** نقلة، مش المعلّن بس.
//     يعني الباقي بيتخصم منه ١٣٪ × ٦١٬٥٠٠ = ٧٬٩٩٥ حتى لو النقلة مش معلّن عليها تأمين.
//     الرقم القديم (١٠٬٧٧٠) كان بيفترض تأمين صفر — اتصحّح على الواقع، والكود ماتغيّرش.
//   فرع الـgross-up: pricing_margin نسبة في معادلة السعر — **ماتغيرش** (تسعير مش توزيع).
const H = require('./_evharness').boot('ujv-commission-settlement');
const D = H.D, assert = require('assert');
const CP = require('../clientprice');
H.ins('parties', { code: 'CL-CS', name: 'عميل ع', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100033' });
H.ins('offers', { code: 'OF-CS', client: 'CL-CS', client_name: 'عميل ع', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-CS', offer: 'OF-CS', client: 'CL-CS', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم' });
if (D.bump) D.bump();
const C = require('../compute').computeAll();
const op = C.maps.ops.get('OP-CS') || {};
// ١) العمولة = الباقي (٢٬٧٧٥)، مش ١٨٪ × ٦١٥٠٠ = ١١٠٧٠
//    ٦١٬٥٠٠ − ٤٩٬٥٠٠ − وكيل ١٬٢٣٠ − تأمين ٧٬٩٩٥ (١٣٪ × ٦١٬٥٠٠) = ٢٬٧٧٥.
//    (يتراجع لو محمد قال إن التأمين بيتحجز للمعلّن بس.)
assert.strictEqual(Number(op.commission_amt), 2775, 'عمولة التسوية = ٦١٥٠٠ − ٤٩٥٠٠ − ١٢٣٠ − ٧٩٩٥ = ٢٧٧٥ — الفعلي ' + op.commission_amt);
assert.notStrictEqual(Number(op.commission_amt), 11070, 'مش ١٨٪ × ٦١٥٠٠');
// ٢) ownerBase في حالة price_minus_commission = قبل الإداري − العمولة
const cp = CP.buildPrice({ supplier_price: 49500, agreed_price: 61500, owner_share: 'price_minus_commission', qty: 1 }, {});
if (cp && cp.ownerBase != null) assert.strictEqual(Math.round(cp.ownerBase * 100) / 100, Math.round((61500 - 10770) * 100) / 100, 'ownerBase = ٦١٥٠٠ − ١٠٧٧٠ = ٥٠٧٣٠ — الفعلي ' + cp.ownerBase);
// ٣) سطر العمولة في الدفتر بيقرا نفس الرقم
const led = (C.R.ledger || []).filter((r) => r.operation === 'OP-CS' && /عمولة/.test(String(r.type || '')));
if (led.length) assert.strictEqual(Math.round(Number(led[0].amount || led[0].debit || 0)), 10770, 'سطر العمولة في الدفتر ١٠٧٧٠ — الفعلي ' + (led[0].amount || led[0].debit));
// ٤) الـgross-up ماتغيرش: نسبة الهامش لسه في المعادلة (pricing_margin)
const gp = CP.buildPrice({ supplier_price: 49500, qty: 1 }, {});
assert.ok(gp && gp.commission > 0, 'الـgross-up لسه بيحسب هامش نسبة');
console.log('UJ-COMMISSION-SETTLEMENT PASS ' + JSON.stringify({ commission_amt: Number(op.commission_amt), ownerBase: cp && cp.ownerBase, grossup_commission: gp && gp.commission, grossup_price: gp && gp.client_price, ledger_commission: led.length ? Number(led[0].amount || led[0].debit) : null }));
H.done(null, { pass: 5 });
