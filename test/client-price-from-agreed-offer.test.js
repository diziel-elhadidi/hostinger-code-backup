'use strict';
// ============================================================================
// AGREED-OFFER-PRICE-NOT-CARRIED (١ يناير ٢٠٢٧، أمر main)
//
// العيب: compute كان بيحسب سعر العرض المقبول (`_cp.source === 'agreed_offer'`) وبعدين **يرميه**
//   لو النقلة مفيش عليها `c_rate` مكتوب بإيد (`o.client_price = hasC ? ... : null`). النتيجة:
//   نقلة مسلَّمة، عرضها مقبول بسعر، و«سعر العميل» = null ⇒ لا فاتورة ولا بوليصة، والبوابة
//   بترفض بسبب `money.c_rate` — والسبب الحقيقي إن السعر مش بيتنقل من العرض، مش إنه مش موجود.
//
// الإصلاح: عرض مقبول ⇒ سعره هو سعر العميل (قرار محمد ٢٨ ديسمبر: سعر العرض المقبول مقدّس).
//   البوابة كمان بتقرا `client_price` لما مصدره `agreed_offer` بدل ما تشترط `c_rate`.
//
// التيست بيقيس سلوك حقيقي: صفوف في القاعدة ⇒ computeAll ⇒ بوابة البوليصة.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('cpoffer');
const D = H.D;
const K = require('../compute');
const BOL = require('../bol');
const tryIns = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };
const op = (code) => K.computeAll().maps.ops.get(code) || {};

H.ok('التهيئة: طرف عميل + مورد', tryIns('parties', { code: 'P-CL-9', name: 'عميل', type: 'عميل مباشر', status: 'نشط' }) && tryIns('parties', { code: 'P-SP-9', name: 'مورد', type: 'مورد', status: 'نشط' }));

// عرض مقبول من العميل بسعر ٥٠٠٠
tryIns('offers', { code: 'OF-9', client: 'P-CL-9', status: 'مقبول' });
tryIns('supplier_quotes', { code: 'SQ-9', offer: 'OF-9', supplier: 'P-SP-9', client_price: 5000, accepted_via: 'العميل', status: 'مقبول' });
// عرض تاني بسعر، بس **مش** مقبول من العميل (العميل لسه ماموافقش)
tryIns('offers', { code: 'OF-8', client: 'P-CL-9', status: 'مرسل' });
tryIns('supplier_quotes', { code: 'SQ-8', offer: 'OF-8', supplier: 'P-SP-9', client_price: 7000, accepted_via: '', status: 'مقبول' });

// النقلة: مربوطة بالعرض المقبول، ومن غير `c_rate` مكتوب
tryIns('operations', { code: 'OP-9', status: 'تم التسليم', offer: 'OF-9', client: 'P-CL-9' });
// نقلة تانية: مربوطة بعرض مش مقبول
tryIns('operations', { code: 'OP-8', status: 'تم التسليم', offer: 'OF-8', client: 'P-CL-9' });
// نقلة تالتة: مفيش عرض خالص
tryIns('operations', { code: 'OP-7', status: 'تم التسليم', client: 'P-CL-9' });
D.bump();

const o9 = op('OP-9'), o8 = op('OP-8'), o7 = op('OP-7');
H.ok('١) العرض المقبول: المصدر agreed_offer', o9.client_price_source === 'agreed_offer', o9.client_price_source);
H.ok('٢) AGREED-OFFER-PRICE-NOT-CARRIED: سعر العميل = ٥٠٠٠ من غير ما حد يكتب c_rate', Number(o9.client_price) === 5000, { c_rate: o9.c_rate, client_price: o9.client_price });
H.ok('٣) عرض مش مقبول ⇒ مفيش سعر عميل (مفيش رقم بيخترع)', o8.client_price == null, { source: o8.client_price_source, client_price: o8.client_price });
H.ok('٤) نقلة من غير عرض ⇒ مفيش سعر عميل', o7.client_price == null, { source: o7.client_price_source, client_price: o7.client_price });

// البوابة: السبب `money.c_rate` مابقاش يظهر لما العرض مقبول
BOL._resetBlockedSeen();
const r9 = BOL.autoIssue('OP-9');
const reasons9 = (r9 && r9.reasons) || [];
H.ok('٥) بوابة البوليصة مابقتش ترفض بسبب money.c_rate لما العرض مقبول', !reasons9.some((x) => /money\.c_rate/.test(String(x))), reasons9);
// والضابط: النقلة اللي مفيش عندها عرض لسه بتترفض بسببه
const r7 = BOL.autoIssue('OP-7');
H.ok('٦) الضابط: نقلة من غير عرض لسه بتترفض بسبب سعر العميل', ((r7 && r7.reasons) || []).some((x) => /money\.c_rate/.test(String(x))), (r7 && r7.reasons) || []);

H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
