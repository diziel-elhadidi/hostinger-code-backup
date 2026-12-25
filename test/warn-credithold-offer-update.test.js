'use strict';
// ============================================================================
// WARN-CREDITHOLD-OFFER-UPDATE — حجز الائتمان على عرض API مايصحّ يمنع التعديل
//   ٢٥ ديسمبر ٢٠٢٦: DEF_MODE اتغيّر من off لـ warn، فمسار «حجز الائتمان على العرض»
//   بقى بيتنفذ لأول مرة على أي تعديل لعرض عليه حجز. التعديل هنا بيغيّر العميل،
//   التعديل هنا بيحوّل شروط الدفع لكاش — credit-holds.beforeOfferChange بيفك الحجز ويسجله.
//   وبيسجل api_credit_released في التدقيق (فك الحجز بسبب cash).
//   قبل الباتش (c10b8612): الوضع off ⇒ المسار مش بيتنفذ ⇒ مفيش سطر تدقيق ⇒ التيست بيفشل.
//   node test/warn-credithold-offer-update.test.js
// ============================================================================
const H = require('./_evharness').boot('warnch');
const W = require('../warngate');

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 5 * 864e5).toISOString();
  H.ins('parties', { code: 'CL-API', name: 'عميل API', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, phone: '01000000221' });
  H.ins('parties', { code: 'CL-OTH', name: 'عميل تاني', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, phone: '01000000222' });
  const ofId = H.ins('offers', { code: 'OF-API', client: 'CL-API', status: 'جديد', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', price: 5000, currency: 'EGP', pay_terms: 'آجل ٣٠ يوم' });
  // جدول حجز الائتمان بيتعمل من الموديول نفسه — نستدعي ensure بأمان قبل الإدخال
  try { require('../credit-holds').ensure(); } catch (e) { }
  H.ins('api_credit_holds', { offer_id: ofId, offer: 'OF-API', party: 'CL-API', amount: 5000, created_at: new Date().toISOString(), hold_expires_at: later });

  H.ok(W.mode('credithold') === 'warn', '٠) الوضع الافتراضي لبوابة حجز الائتمان warn', W.mode('credithold'));

  const u = H.user('qa-ch', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const auditCount = () => H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='api_credit_released'").get().c;

  const aud0 = auditCount();
  const r = await H.call('PUT', '/api/offers/OF-API', { cookie: ck, body: { pay_terms: 'كاش' } });
  H.ok(r.status === 200, '١) تعديل عرض عليه حجز ائتمان لشروط كاش في وضع warn = ٢٠٠ (مش ٤٠٠)', r.status + ' ' + String((r.json && r.json.error) || r.body || '').slice(0, 200));

  const hold = H.db.prepare('SELECT released_at, release_reason FROM api_credit_holds WHERE offer_id=?').get(ofId) || {};
  H.ok(!!hold.released_at, '٢) الحجز اتفك فعلاً (released_at مكتوب) — المسار اتنفّذ مش اتخطى', JSON.stringify(hold).slice(0, 160));
  H.ok(String(hold.release_reason || '') === 'cash', '٢ب) سبب الفك cash', hold.release_reason);
  H.ok(auditCount() - aud0 === 1, '٣) سطر تدقيق واحد بالظبط api_credit_released (فرق ١)', 'before=' + aud0 + ' after=' + auditCount());
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
