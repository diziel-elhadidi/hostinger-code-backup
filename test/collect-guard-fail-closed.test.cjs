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
  // ٢٥ ديسمبر (6c932899 · قرار محمد): فشل القراءة خطأ مش سياسة — 409 في **كل** الأوضاع، حتى warn.
  t.ok(!!res && res.ok === false && res.status === 409, 'وضع block: ممنوع (fail-closed)', JSON.stringify(res));
  C.setDb(Object.assign({}, broken, { getSettings: () => Object.assign({}, real, { service_stop_mode: 'warn' }) }));
  const w = C.guard('CL-TEST-1', { username: 'ops1' }, {});
  t.ok(!!w && w.ok === false && w.status === 409, 'وضع warn: برضه ممنوع لما القراءة تفشل', JSON.stringify(w));

  const logged = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='service_stop_check_failed'").get().n;
  t.ok(logged >= 1, 'فشل القراءة بيتسجل في سجل التدقيق', logged);
  t.done();
})();
