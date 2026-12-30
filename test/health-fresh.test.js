// ITEM: HEALTH-FRESH
'use strict';
// test/health-fresh.test.js — /api/health: حالة صحة بتتقرا من كاش مش صحة، دي ذكرى.
//  • مفيش كاش طويل: cache_age_ms صغير بين نداءين ورا بعض.
//  • started_at + uptime_s موجودين — تعرف إن الخدمة اترستارتت على نفس الكود.
//  • degraded لازم معاه reasons — اسم كل شرط فشل.
const H = require('./_evharness').boot('health');
(async () => {
  const a = await H.call('GET', '/api/health', {});
  H.ok('/api/health بيرد ٢٠٠/٥٠٣', a.status === 200 || a.status === 503, 'status ' + a.status);
  const j = a.json || {};
  H.ok('فيه started_at ISO', /^\d{4}-\d{2}-\d{2}T/.test(String(j.started_at)), String(j.started_at));
  H.ok('فيه uptime_s رقم', typeof j.uptime_s === 'number' && j.uptime_s >= 0, String(j.uptime_s));
  await new Promise((r) => setTimeout(r, 300));
  const b = await H.call('GET', '/api/health', {});
  const j2 = b.json || {};
  H.ok('الكاش ثانية واحدة بالكتير', Number(j2.cache_age_ms) <= 1200, 'cache_age_ms ' + j2.cache_age_ms);
  H.ok('uptime_s مش ثابت (بيتحرك)', typeof j2.uptime_s === 'number' && j2.uptime_s >= Number(j.uptime_s), j.uptime_s + ' → ' + j2.uptime_s);
  if (j2.status === 'degraded') H.ok('degraded معاه reasons', Array.isArray(j2.reasons) && j2.reasons.length > 0, String(JSON.stringify(j2.reasons)).slice(0, 100));
  else H.ok('مش degraded (مفيش reasons مطلوبة)', true);
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
