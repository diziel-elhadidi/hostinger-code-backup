'use strict';
// test/collect-guard-fail-closed.test.cjs — COLLECT-GUARD-FAIL-CLOSED (٢٥ ديسمبر ٢٠٢٦).
// العيب: collect.guard بينادي status() من غير أي حماية — لو قراءة فواتير العميل فشلت (خطأ قاعدة مش «جدول ناقص»)
// البوابة بترمي خطأ خام: مفيش حكم، واللي بينادي بياخد 500 أو بيعدّي بالشك.
// المطلوب: فشل القراءة = **مش بنعدّي** (fail-closed) بسبب مسجّل، ومش خطأ خام.
const H = require('./_ujops');
const { D } = H.boot('collectguard');
const t = H.harness();
const C = require('../collect');

(async () => {
  // الوضع الافتراضي: البوابة مش off
  t.ok(['warn', 'block'].includes(C.cfg().service_stop_mode) || C.cfg().service_stop_mode, 'وضع بوابة التحصيل معروف', C.cfg().service_stop_mode);

  // قاعدة مكسورة: prepare بيرمي خطأ قاعدة حقيقي (مش جدول ناقص) — والإعدادات لسه مقروءة
  const real = D.getSettings();
  const broken = {
    db: { prepare: () => { throw new Error('disk I/O error'); } },
    getSettings: () => Object.assign({}, real, { service_stop_mode: 'block' }),
    noTest: () => '',
    audit: () => {},
  };
  C.setDb(broken);
  let threw = null, res = null;
  try { res = C.guard('CL-TEST-1', { username: 'ops1' }, {}); } catch (e) { threw = e; }
  t.ok(!threw, 'البوابة مابترميش خطأ خام لما القراءة تفشل', threw && threw.message);
  t.ok(!!res && typeof res.ok === 'boolean', 'البوابة بترجّع حكم بدل ما ترمي', JSON.stringify(res));
  t.ok(!!res && res.read_failed === true, 'الرد بيقول إن السبب فشل قراءة', JSON.stringify(res));
  const mode = C.cfg().service_stop_mode;
  if (mode === 'warn') t.ok(!!res && res.ok === true && res.would_block === true, 'وضع warn: بيعدّي بس مسجّل إنه كان هيمنع', JSON.stringify(res));
  else t.ok(!!res && res.ok === false, 'وضع block: ممنوع (fail-closed)', JSON.stringify(res));

  // التغيير متوصل في الملف نفسه (مش تيست بس)
  const src = H.read('collect.js');
  t.ok(/catch \(e\) \{\s*\n\s*try \{ require\('\.\/auditfail'\)\.write\(\{ action: 'collect_guard_read_failed'/.test(src), 'فشل القراءة بيتسجل في auditfail', 'مفيش تسجيل');
  t.ok(/read_failed: true/.test(src), 'الرد بيعلّم read_failed', 'مفيش');
  t.done();
})();
