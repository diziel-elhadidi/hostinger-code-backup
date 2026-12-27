'use strict';
// DOCSGATE-CATCH-OPENS-GATE: خطأ في حساب التوثيق لازم يقفل البوابة (fail-closed) ويسجل، مش يفتحها بصمت
const N = require('./_named')('DOCSGATE-CATCH-OPENS-GATE');
const H = require('./_evharness').boot('docgate');
(async () => {
  const one = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  const DS = require('../docscore');
  N.ok(typeof DS.gateStrict === 'function', 'gateStrict موجودة في docscore', typeof DS.gateStrict);
  let threw = null;
  try { DS.gateStrict('trucks', 'TR-GATE-1', () => { throw new Error('boom'); }); } catch (e) { threw = e; }
  console.log('THREW ' + JSON.stringify(threw && { status: threw.status, code: threw.code, msg: String(threw.message).slice(0, 80) }));
  N.ok(!!threw, 'خطأ الحساب بيرمي استثناء مش بيرجع بصمت', threw && threw.message);
  N.ok(threw && Number(threw.status) === 400 && String(threw.code) === 'DOCGATE_ERROR', 'الرمي ٤٠٠ بكود DOCGATE_ERROR', threw && { status: threw.status, code: threw.code });
  const aud = one("SELECT COUNT(*) c FROM audit WHERE action='docgate_error'").c;
  console.log('AUDIT_ROWS ' + aud);
  N.ok(aud >= 1, 'خطأ البوابة اتسجل في التدقيق', aud);
  const good = DS.gateStrict('trucks', 'TR-GATE-1', () => ({ ok: true, score: 100, min: 0 }));
  N.ok(good && good.ok === true, 'الفحص الناجح بيرجع نتيجته زي ما هي', good && good.ok);
  const blank = DS.gateStrict('trucks', '', () => { throw new Error('x'); });
  N.ok(blank === null, 'كود فاضي بيرجع null من غير ما ينادي الفحص', blank);
  N.done();
})();
