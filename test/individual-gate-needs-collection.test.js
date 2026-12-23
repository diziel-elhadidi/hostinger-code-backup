"use strict";
// ============================================================================
// INDIVIDUAL-GATE-NEEDS-COLLECTION — العميل الفرد: البوابة بتطلب تحصيل معتمد فعلاً
//   قرار محمد ١٩ ديسمبر: «العميل الفرد لازم يدفع عربون قبل ما العربية تتحرك».
//   قرار محمد ٢٢ ديسمبر: «فرد مادفعش الباقي عند التفريغ: البضاعة ماتتسلمش».
//   البند بيقيس إن البوابة *بتطلب* تحصيل مسجّل ومعتمد — مش بتفتح على الفاضي:
//     (١) فرد من غير أي تحصيل  -> مقفول (عربون ناقص)
//     (٢) تحصيل مسجّل مش معتمد -> لسه مقفول (المعتمد بس هو اللي بيتحسب)
//     (٣) تحصيل معتمد بالعربون -> التحرك بيفتح
//     (٤) التسليم لسه مقفول لحد ما الباقي يتسجّل
//     (٥) الباقي معتمد -> التسليم بيفتح
//   node test/individual-gate-needs-collection.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('indgate');
const D = H.D, ins = H.ins;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const PG = require(path.join(__dirname, '..', 'paygate'));
const DG = require(path.join(__dirname, '..', 'delivergate'));
const K = require(path.join(__dirname, '..', 'compute'));

const now = D.now();
ins('parties', { code: 'CL-I1', type: 'عميل مباشر', name: 'عميل فرد', status: 'نشط', approval: 'معتمد', tax_class: 'فرد', credit_limit: 0, created_at: now });
ins('offers', { code: 'OF-I1', date: '2026-12-01', client: 'CL-I1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-I1', offer: 'OF-I1', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-I1', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 10000, c_class: 'فرد', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

const compOf = () => { try { return K.computeAll(); } catch (e) { return null; } };
let comp = compOf();
const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get('OP-I1') : null;
ok(!!o, 'النقلة الفردية اتقرأت في الحساب');
const price = o ? (+o.client_price || 0) : 0;
ok(price === 10000, 'سعر العميل قبل الضريبة = ١٠٠٠٠', price);
const cur = K.curOf(o && o.c_cur);

const addColl = (net, review) => {
  const id = ins('ledger', { date: '2026-12-02', type: 'تحصيل من عميل', party: 'CL-I1', operation: 'OP-I1', offer: 'OF-I1', net: net, currency: cur, method: 'نقدي', ref_no: 'R-' + net + '-' + (review || 'x'), review: review || null, void: null, is_test: 0, created_at: now });
  try { D.bump(); } catch (e) { }
  return id;
};

// (١) من غير تحصيل خالص
let m = PG.checkMove('OP-I1', compOf());
ok(m && m.ok === false, '(١) فرد من غير تحصيل => التحرك مقفول', JSON.stringify({ ok: m && m.ok, why: m && m.why }));
ok(m && m.why !== 'CLIENT_EXEMPT', '(١) الفرد مش معفي زي الشركة/المصنع', m && m.why);
ok(m && Math.abs((m.required || 0) - price * 0.1) < 0.01, '(١) المطلوب = عربون ١٠٪ من سعر العميل', m && m.required);
ok(m && Math.abs((m.missing || 0) - price * 0.1) < 0.01, '(١) الناقص = نفس العربون', m && m.missing);

// (٢) تحصيل مسجّل بس مش معتمد
addColl(10000, null);
m = PG.checkMove('OP-I1', compOf());
ok(m && m.ok === false, '(٢) تحصيل مش معتمد مش بيفتح البوابة (المعتمد بس)', JSON.stringify({ ok: m && m.ok, collected: m && m.collected }));

// (٣) تحصيل معتمد بالعربون
addColl(1000, 'معتمد');
m = PG.checkMove('OP-I1', compOf());
ok(m && m.ok === true, '(٣) عربون معتمد ١٠٠٠ => التحرك بيفتح', JSON.stringify({ ok: m && m.ok, missing: m && m.missing }));
ok(m && Math.abs((m.collected || 0) - 1000) < 0.01, '(٣) المتحصل المحسوب = ١٠٠٠ بس (المش معتمد مش محسوب)', m && m.collected);

// (٤) التسليم لسه مقفول
let d = DG.check('OP-I1', compOf());
ok(d && d.ok === false, '(٤) التسليم مقفول والحساب لسه مفتوح', JSON.stringify({ ok: d && d.ok, why: d && d.why }));
ok(d && d.why === 'BALANCE_OPEN', '(٤) السبب: رصيد مفتوح', d && d.why);
ok(d && Math.abs((d.missing || 0) - (10000 - 1000)) < 0.01, '(٤) الناقص عند التسليم = الباقي ٩٠٠٠', d && d.missing);

// (٥) الباقي معتمد
addColl(9000, 'معتمد');
d = DG.check('OP-I1', compOf());
ok(d && d.ok === true, '(٥) الباقي معتمد => التسليم بيفتح', JSON.stringify({ ok: d && d.ok, missing: d && d.missing }));

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK individual-gate-needs-collection — كل الفحوص خضراء');
