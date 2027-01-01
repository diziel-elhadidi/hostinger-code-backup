'use strict';
// ============================================================================
// CLIENT-PRICE-BOUNDARIES — حدود قاعدة «سعر العرض المقبول» (١ يناير ٢٠٢٧، طلب main)
//
// التلات حدود اللي main طلبها قبل نشر AGREED-OFFER-PRICE-NOT-CARRIED:
//   (أ) عرض مقبول + c_rate مكتوب بإيد ⇒ مين بيكسب؟
//   (ب) عرضين مقبولين على نفس النقلة ⇒ مين بيكسب؟
//   (ج) العرض المقبول اتلغى بعدين ⇒ السعر بيرجع null؟
//
// التيست بيقيس السلوك الحالي **ويوثّقه كقاعدة**، مش بيفترضه.
// ⚠ (أ) مفتوح لقرار main: الكود بيدي الأولوية للعرض المقبول، وmain قال «المفروض المكتوب
//   بإيد أغلب». لحد ما يتقرر، التيست بيثبّت السلوك الحالي عشان أي تغيير فيه يبان مش يعدي ساكت.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('cpbound');
const D = H.D;
const K = require('../compute');
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };
const show = (code) => { const o = K.computeAll().maps.ops.get(code) || {}; return { c_rate: o.c_rate, client_price: o.client_price, source: o.client_price_source }; };

ins('parties', { code: 'P-CB', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
ins('parties', { code: 'P-SB', name: 'مورد', type: 'مورد', status: 'نشط' });

// ---------- (أ) عرض مقبول + مكتوب بإيد ----------
ins('offers', { code: 'OF-A', client: 'P-CB', status: 'مقبول' });
ins('supplier_quotes', { code: 'SQ-A', offer: 'OF-A', supplier: 'P-SB', client_price: 5000, accepted_via: 'العميل', status: 'مقبول' });
ins('operations', { code: 'OP-A', status: 'تم التسليم', offer: 'OF-A', client: 'P-CB', c_rate: 6000 });
D.bump();
const a = show('OP-A');
H.ok('(أ) السلوك الحالي: العرض المقبول (٥٠٠٠) بيكسب على المكتوب بإيد (٦٠٠٠) — ⚠ قرار main معلّق', Number(a.client_price) === 5000 && a.source === 'agreed_offer', a);

// ---------- (ب) عرضين مقبولين على نفس النقلة ----------
// القاعدة المكتوبة: **الأحدث قبولًا** (supplier_quotes.rowid الأكبر) هو السعر السارٍ — القبول
// حدث في الزمن، وأحدث قبول هو الاتفاق الحالي. مش MAX() ومش الأول.
ins('offers', { code: 'OF-B', client: 'P-CB', status: 'مقبول' });
ins('supplier_quotes', { code: 'SQ-B1', offer: 'OF-B', supplier: 'P-SB', client_price: 5000, accepted_via: 'العميل', status: 'مقبول' });
ins('supplier_quotes', { code: 'SQ-B2', offer: 'OF-B', supplier: 'P-SB', client_price: 5500, accepted_via: 'العميل', status: 'مقبول' });
ins('operations', { code: 'OP-B', status: 'تم التسليم', offer: 'OF-B', client: 'P-CB' });
D.bump();
const b = show('OP-B');
H.ok('(ب) قبولين (٥٠٠٠ ثم ٥٥٠٠) ⇒ الأحدث (٥٥٠٠) هو السعر السارٍ', Number(b.client_price) === 5500, b);
// والضابط: قبول أحدث بأقل سعر بيكسب برضه (يعني القاعدة «الأحدث» مش «الأعلى»)
ins('supplier_quotes', { code: 'SQ-B3', offer: 'OF-B', supplier: 'P-SB', client_price: 4200, accepted_via: 'العميل', status: 'مقبول' });
D.bump();
const b2 = show('OP-B');
H.ok('(ب٢) قبول تالت أحدث بـ٤٢٠٠ ⇒ ٤٢٠٠ بيكسب (القاعدة «الأحدث» مش «الأعلى»)', Number(b2.client_price) === 4200, b2);

// ---------- (ج) العرض المقبول اتلغى بعدين ----------
ins('offers', { code: 'OF-C', client: 'P-CB', status: 'مقبول' });
ins('supplier_quotes', { code: 'SQ-C', offer: 'OF-C', supplier: 'P-SB', client_price: 5000, accepted_via: 'العميل', status: 'مقبول' });
ins('operations', { code: 'OP-C', status: 'تم التسليم', offer: 'OF-C', client: 'P-CB' });
D.bump();
const c1 = show('OP-C');
H.ok('(ج١) قبل الإلغاء: السعر ٥٠٠٠ من العرض', Number(c1.client_price) === 5000, c1);
D.db.prepare("UPDATE supplier_quotes SET status='ملغى' WHERE code='SQ-C'").run(); D.bump();
const c2 = show('OP-C');
H.ok('(ج٢) بعد إلغاء القبول: السعر بيرجع null (مفيش سعر متفق عليه)', c2.client_price == null && c2.source === 'c_rate_fallback', c2);

H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
