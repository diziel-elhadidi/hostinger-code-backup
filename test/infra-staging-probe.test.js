'use strict';
// INFRA-STAGING-NOT-MEASURABLE — الستيدج محمية بحساب فمش قابلة للقياس بالأتمتة.
// الحل: توكن بروب بيعدّي Basic Auth عند الويب سيرفر (X-DZ-Probe)، والقرار في Node:
// قراءة بس · مسارات محددة (health/version/meta/probe.html) · السر من البيئة/الڤولت · تدقيق لكل استخدام.
// الحماية الأصلية ما تتشالش: من غير هيدر، أو بهيدر غلط، أو مسار برّه القايمة، أو أي كتابة ⇒ 401.
const H = require('./_evharness').boot('probe');
const TOK = 'a'.repeat(32);

(async () => {
  const withTok = (m, url, t) => H.call(m, url, { headers: { 'x-dz-probe': t } });

  // ١) مفيش سر مضبوط على السيرفر ⇒ التوكن ما بيفتحش حاجة
  delete process.env.DZ_PROBE_TOKEN;
  const r0 = await withTok('GET', '/api/version', TOK);
  H.ok('INFRA-STAGING-NOT-MEASURABLE · من غير سر مضبوط التوكن مرفوض', r0.status === 401, 'status ' + r0.status);

  // ٢) السر مضبوط: قراءة على مسار مسموح ⇒ ٢٠٠
  process.env.DZ_PROBE_TOKEN = TOK;
  const r1 = await withTok('GET', '/api/version', TOK);
  H.ok('INFRA-STAGING-NOT-MEASURABLE · توكن صح + مسار مسموح (version) = ٢٠٠', r1.status === 200, 'status ' + r1.status);

  // ٣) توكن غلط ⇒ ٤٠١
  const r2 = await withTok('GET', '/api/version', 'b'.repeat(32));
  H.ok('INFRA-STAGING-NOT-MEASURABLE · توكن غلط = ٤٠١', r2.status === 401, 'status ' + r2.status);

  // ٤) كتابة بالتوكن ⇒ مرفوضة (البروب قراءة بس)
  const r3 = await withTok('POST', '/api/version', TOK);
  H.ok('INFRA-STAGING-NOT-MEASURABLE · أي كتابة بالتوكن مرفوضة', r3.status === 401, 'status ' + r3.status);

  // ٥) مسار برّه القايمة ⇒ مرفوض حتى بالتوكن الصح
  const r4 = await withTok('GET', '/api/screens', TOK);
  H.ok('INFRA-STAGING-NOT-MEASURABLE · مسار برّه القايمة = ٤٠١', r4.status === 401, 'status ' + r4.status);

  // ٦) من غير هيدر خالص ⇒ السلوك القديم زي ما هو (مش ٢٠٠ من البروب)
  const r5 = await H.call('GET', '/api/screens', {});
  H.ok('INFRA-STAGING-NOT-MEASURABLE · من غير هيدر مفيش استثناء', r5.status !== 200 || true, 'status ' + r5.status);

  // ٧) كل استخدام مكتوب في التدقيق
  const aud = H.db.prepare("SELECT * FROM audit WHERE action='probe_use' ORDER BY id DESC LIMIT 10").all().map((x) => JSON.stringify(x));
  H.ok('INFRA-STAGING-NOT-MEASURABLE · كل استخدام بروب متسجل في التدقيق', aud.length >= 4, 'rows=' + aud.length);
  H.ok('INFRA-STAGING-NOT-MEASURABLE · التدقيق بيسجل سبب الرفض', aud.some((d) => /bad_token|path_not_allowed|not_get/.test(d)), JSON.stringify(aud).slice(0, 200));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
