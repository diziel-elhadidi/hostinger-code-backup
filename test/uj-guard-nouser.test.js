'use strict';
// ============================================================================
// test/uj-guard-nouser.test.js — UJ-GUARD-NOUSER
//   العيب: guards.js:74 كان `if (!u || isVerified(u)) return null` — أي طلب من غير مستخدم
//   بيعدّي حاجز التحقق. الحاجز بيتنادى في server.js:1357 قبل أي راوت وقبل حارس الدخول،
//   فطلب مجهول على شاشة محمية (caps · itperms · users · pricing · partnergrants) كان بيعدّي.
//   الإصلاح (قرار main ٢٥ ديسمبر): رفض المجهول على الشاشات دي بس.
//   الأفعال الحساسة (approve · pay · settle …) ما اتلمستش لأن فيها مسارات عامة مقصودة.
//   node test/uj-guard-nouser.test.js
// ============================================================================
const H = require('./_evharness').boot('guardnouser');
const G = require('../guards');

const anon = (p, m) => G.verifyGate(null, p, m);
// الطريقة الحساسة لكل شاشة من VERIFY_MODULES نفسها (pricing كتابتها PUT مش POST)
const MOD_METHOD = { caps: 'POST', itperms: 'POST', users: 'POST', pricing: 'PUT', partnergrants: 'POST' };
for (const mod of Object.keys(MOD_METHOD)) {
  const r = anon([mod, 'x'], MOD_METHOD[mod]);
  H.ok('١) مجهول على شاشة ' + mod + ' ' + MOD_METHOD[mod] + ' = رفض', !!(r && r.need_verify), JSON.stringify(r));
}
H.ok('١) مجهول على caps GET = مسموح (مش كتابة)', !anon(['caps'], 'GET'), JSON.stringify(anon(['caps'], 'GET')));
H.ok('١) مجهول على pricing GET = مسموح', !anon(['pricing'], 'GET'), JSON.stringify(anon(['pricing'], 'GET')));
for (const act of ['pay', 'approve', 'settle']) {
  const r = anon([act, 'X1'], 'POST');
  H.ok('١) مجهول على فعل ' + act + ' ما اتلمسش (لسه بيعدّي) — قرار مؤجل', !r, JSON.stringify(r));
}

(async () => {
  const cases = [['POST', '/api/users'], ['POST', '/api/caps'], ['PUT', '/api/pricing'], ['POST', '/api/partnergrants']];
  for (const [m, url] of cases) {
    const r = await H.call(m, url, { body: {} });
    const body = r.json || {};
    H.ok('٢) ' + m + ' ' + url + ' مجهول = 403 need_verify', r.status === 403 && body.need_verify === true, r.status + ' ' + JSON.stringify(body).slice(0, 140));
  }
  const uid = H.user('adm-guard', 'admin');
  const ck = H.sess(uid);
  const r2 = await H.call('POST', '/api/users', { cookie: ck, body: {} });
  const b2 = r2.json || {};
  H.ok('٣) admin متحقق على /api/users مش محجوز بـneed_verify', !(b2 && b2.need_verify === true), r2.status + ' ' + JSON.stringify(b2).slice(0, 140));
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
