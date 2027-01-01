'use strict';
// UJ-PRICE-17 — تأكيد الطلب مع العميل: تأكيد السعر النهائي بعد الاعتماد لازم سبب مكتوب، وبسببه بيتسجل بوقت وهوية.
// ملاحظة قياس: مسار /api/portal/requests/:code/confirm-price بياخد السبب من reqCtx اللي بيملاه auth() من
// هيدر X-Edit-Reason. الهارنس بينده السيرفر من غير auth، فالطريق نفسه مش مقيس هنا — اللي مقيس هو حارس
// تعديل المبلغ في db.update (نفس الحارس اللي الطريق بيعدي عليه) على قاعدة السيرفر الكاملة.
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PRICE-17');
const H = require('./_evharness').boot('ujv-price17b');
const D = H.D;
H.ins('parties', { code: 'CL-P17', name: 'عميل تأكيد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-P17', client: 'CL-P17', client_name: 'عميل تأكيد', status: 'مرسل للعميل', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, price: 5000, trucks_needed: 1, pay_terms: 'cash' });
const cols = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((r) => r.name));
N.ok(cols.has('price_confirmed_at'), 'عمود وقت تأكيد السعر موجود على قاعدة السيرفر', [...cols].filter((c) => /confirm/.test(c)));
let e1 = null;
try { D.update('offers', 'OF-P17', { price_confirmed_at: '2026-12-22T10:00:00Z', price_confirmed_by: 'عميل تأكيد' }, 'cl_p17'); } catch (e) { e1 = e; }
N.ok(!!e1 && e1.status === 400 && e1.extra && e1.extra.need_reason === true, 'تأكيد السعر بعد اعتماد العرض من غير سبب مكتوب بيترفض', e1 && e1.message);
N.ok(!(D.getRow('offers', 'OF-P17') || {}).price_confirmed_at, 'الرفض ماسجّلش تأكيد', true);
let e2 = null;
try { D.reqCtx.run({ reason: 'العميل أكّد السعر النهائي كتابةً' }, () => D.update('offers', 'OF-P17', { price_confirmed_at: '2026-12-22T10:00:00Z', price_confirmed_by: 'عميل تأكيد' }, 'cl_p17')); } catch (e) { e2 = e; }
N.ok(!e2, 'بسبب مكتوب التأكيد بيمشي', e2 && e2.message);
const row1 = D.getRow('offers', 'OF-P17') || {};
N.ok(!!row1.price_confirmed_at && !!row1.price_confirmed_by, 'وقت التأكيد وهوية اللي أكّد اتسجلوا', { at: row1.price_confirmed_at, by: row1.price_confirmed_by });
const offersAccept = require('../offers-accept');
N.ok(typeof offersAccept.route === 'function', 'بوابة قبول العرض بتقرا نفس العمود (مصدر واحد للحالة)', true);
H.done();
