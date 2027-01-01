'use strict';
// test/PERM-GATE-403.test.js — PERM-SINGLE-SOURCE: البوابة المركزية بعد التوحيد.
//
// سؤال main الصريح: «طلب غير-GET من حساب مش قاري الشاشة — لسه ٤٠٣؟ مش ٢٠٠؟»
// التيست ده بيجاوب على السيرفر الحقيقي، بالحالة والكود:
//   • غير قاري + POST  ⇒ ٤٠٣ (من بوابة الكتابة، مش ٢٠٠)
//   • غير قاري + GET   ⇒ ٤٠٣
//   • قاري وكاتب + POST ⇒ مش ٤٠٣ (٤٠٠ بيانات ناقصة مقبولة — المهم مش ٤٠٣)
//   • المراجع المستقل: يقرا الماليات ٢٠٠، ويكتب عليها ٤٠٣
//
//   node test/PERM-GATE-403.test.js
const H = require('./_evharness').boot('permgate');

(async () => {
  const opsId = H.user('gateops', 'operations');
  const admId = H.user('gateadmin', 'admin');
  const revId = H.user('gatereviewer', 'reviewer');
  const ops = H.sess(opsId), adm = H.sess(admId), rev = H.sess(revId);

  // operations مش في read ولا create/update لـ leads
  const g1 = await H.call('GET', '/api/leads', { cookie: ops });
  H.ok('PERM-GATE-403: غير قاري + GET = ٤٠٣', g1.status === 403, g1.status);
  const p1 = await H.call('POST', '/api/leads', { cookie: ops, body: {} });
  H.ok('PERM-GATE-403: غير قاري + POST = ٤٠٣ (مش ٢٠٠)', p1.status === 403, p1.status);
  // نفس نص الرفض القديم بالحرف: البوابة المركزية للعرض بترد «غير مسموح لك بهذه العملية» قبل بوابة الكتابة
  H.ok('PERM-GATE-403: نص الرفض زي القديم (بوابة العرض)', /غير مسموح لك بهذه العملية/.test(String(p1.body || '')), String(p1.body).slice(0, 120));

  // قاري وليس كاتب: العرض ٢٠٠، والكتابة ٤٠٣ من بوابة الكتابة (ده المسار اللي بيتغير فيه النص لوحده)
  const g5 = await H.call('GET', '/api/offers?limit=1', { cookie: ops });
  H.ok('PERM-GATE-403: الأوبريشن بيقرا الطلبات = ٢٠٠', g5.status === 200, g5.status);
  const p5 = await H.call('POST', '/api/offers', { cookie: ops, body: {} });
  H.ok('PERM-GATE-403: قاري غير كاتب + POST = ٤٠٣ من بوابة الكتابة', p5.status === 403 && /الكتابة على هذا الكيان/.test(String(p5.body || '')), { status: p5.status, body: String(p5.body).slice(0, 120) });

  // نفس الكيان لحساب مسموح: مش ٤٠٣
  const p2 = await H.call('POST', '/api/leads', { cookie: adm, body: {} });
  H.ok('PERM-GATE-403: أدمن + POST = مش ٤٠٣', p2.status !== 403, p2.status);
  const g2 = await H.call('GET', '/api/leads?limit=1', { cookie: adm });
  H.ok('PERM-GATE-403: أدمن + GET = ٢٠٠', g2.status === 200, g2.status);

  // المراجع المستقل: قراءة الماليات مسموحة، الكتابة ممنوعة (بند ٣٨٠)
  const g3 = await H.call('GET', '/api/ledger?limit=1', { cookie: rev });
  H.ok('PERM-GATE-403: المراجع بيقرا الحسابات = ٢٠٠', g3.status === 200, g3.status);
  const p3 = await H.call('POST', '/api/ledger', { cookie: rev, body: {} });
  H.ok('PERM-GATE-403: المراجع بيكتب على الحسابات = ٤٠٣', p3.status === 403, p3.status);

  // مفيش حالة بترجع ٢٠٠ على كيان مش مقروء
  const g4 = await H.call('GET', '/api/ledger?limit=1', { cookie: ops });
  H.ok('PERM-GATE-403: الأوبريشن على الحسابات = ٤٠٣ (مش ٢٠٠)', g4.status === 403, g4.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
