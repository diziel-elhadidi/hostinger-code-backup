'use strict';
// ============================================================================
// test/DEF-094-play-store-published.test.cjs — DEF-094 (٣١ ديسمبر ٢٠٢٦) · PLAY-STORE-PUBLISHED-WRONG
//   البند: «الداشبورد كان بيقول للعميل إن التطبيقات مش منشورة على جوجل بلاي — وهي منشورة للعامة».
//   الدليل: صفحة التطبيقات على السيرفر بتوجّه للتلات تطبيقات على Google Play،
//   ومفيش أي نص بيقول إن التطبيق مش منشور، والسجل /api/apps/registry بيقول store=google_play و٣ منشورين.
// ============================================================================
const H = require('./_evharness').boot('def094-play');

(async () => {
  const page = await H.call('GET', '/download', {});
  const body = String(page.body || '');
  H.ok(page.status === 200, '١) صفحة /download بترد ٢٠٠', page.status + ' ' + body.slice(0, 160));
  H.ok(/play\.google\.com/.test(body), '٢) الصفحة فيها لينكات Google Play', body.slice(0, 200));
  for (const id of ['app.diziel.client', 'app.diziel.staff', 'app.diziel.partner']) {
    H.ok(body.includes(id), '٣) التطبيق ' + id + ' موجّه على صفحة المتجر', id);
  }
  H.ok(!/مش منشور|غير منشور|لسه مش منشور/.test(body), '٤) مفيش أي نص بيقول إن التطبيقات مش منشورة', 'نص قديم');
  H.ok(!/\.apk/i.test(body), '٥) مفيش أي لينك تحميل APK مباشر (التوزيع من المتجر بس)', '.apk');

  const reg = await H.call('GET', '/api/apps/registry', {});
  const j = reg.json || {};
  H.ok(reg.status === 200, '٦) سجل التطبيقات بيرد ٢٠٠', reg.status + ' ' + String(reg.body).slice(0, 160));
  H.ok(String(j.store || '') === 'google_play', '٧) السجل بيقول التوزيع من Google Play', j.store);
  H.ok(Number(j.count) === 3, '٨) التلات تطبيقات متسجلين كمنشورين', j.count);
  const allOn = (j.apps || []).every((a) => a.play && a.play.on && /play\.google\.com/.test(a.play.url || ''));
  H.ok(allOn && (j.apps || []).length === 3, '٩) كل تطبيق في السجل له لينك متجر شغّال', JSON.stringify((j.apps || []).map((a) => a.key + ':' + (a.play && a.play.on))));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
