'use strict';
// test/csrf.test.js — L3 (٢٢ ديسمبر ٢٠٢٦): تحصين بوابة CSRF.
//  • وحدة: أي كتابة راكبة على كوكي جلسة لازم هيدر الواجهة أو مفتاح API — وAuthorization مش استثناء مع كوكي.
//  • HTTP: البوابة متوصّلة فعلاً في أول apiInner (مش دالة معرّفة ومحدش بيناديها).
const assert = require('node:assert/strict');
const CS = require('../csrfgate');
const H = require('./_evharness').boot('csrf');

const r = (headers, method) => ({ headers: headers || {}, method: method || 'POST' });
try {
  assert.equal(CS.blocked(r({ cookie: 'sid=abc' })), true, 'جلسة كوكي من غير هيدر الواجهة = ممنوع');
  assert.equal(CS.blocked(r({ cookie: 'theme=dark; sid=abc' })), true, 'كوكي الجلسة بيتلاقى وسط كوكيز تانية');
  assert.equal(CS.blocked(r({ cookie: 'csid=xyz' })), true, 'كوكي جلسة العميل كمان');
  assert.equal(CS.blocked(r({ cookie: 'sid=abc', 'x-requested-with': 'app' })), false, 'هيدر الواجهة بيعدي');
  assert.equal(CS.blocked(r({ cookie: 'sid=abc', 'x-api-key': 'k' })), false, 'مفتاح API بيعدي');
  assert.equal(CS.blocked(r({ cookie: 'sid=abc', authorization: 'Bearer t' })), true, 'Authorization مش بيتخطى البوابة مع كوكي جلسة');
  assert.equal(CS.blocked(r({ authorization: 'Bearer t' })), false, 'توكن من غير كوكي = مش CSRF');
  assert.equal(CS.blocked(r({ cookie: 'theme=dark' })), false, 'من غير كوكي جلسة مفيش CSRF');
  assert.equal(CS.blocked(r({})), false, 'طلب عام من غير كوكيز مش بيتوقف');
  assert.equal(CS.blocked(r({ cookie: 'sid=abc' }, 'GET')), false, 'القراءة مش بتتوقف');
  assert.equal(CS.blocked(r({ cookie: 'sid=abc' }, 'DELETE')), true, 'باقي طرق الكتابة مغطاة');
  assert.equal(CS.blocked({ headers: {} }), false, 'طلب من غير هيدرز مابيكسرش');
  H.ok('وحدة csrfgate.js: ١٢ فحص', true);
} catch (e) { H.ok('وحدة csrfgate.js: ١٢ فحص', false, e.message); }

(async () => {
  const u = H.user('qa-csrf', 'operations', { email_verified: 1 });
  const ck = () => H.sess(u);   // جلسة جديدة لكل نداء — الخروج بيقفل جلسات المتصفح
  const noHdr = { 'x-requested-with': '' };

  const a = await H.call('POST', '/api/logout', { cookie: ck(), headers: noHdr });
  H.ok('كتابة بكوكي من غير هيدر الواجهة → ٤٠٣', a.status === 403, 'status ' + a.status);

  const b = await H.call('POST', '/api/logout', { cookie: ck(), headers: Object.assign({ authorization: 'Bearer x' }, noHdr) });
  H.ok('هيدر Authorization مابيتخطاش البوابة والجلسة كوكي → ٤٠٣', b.status === 403, 'status ' + b.status);

  const c = await H.call('POST', '/api/logout', { cookie: ck(), headers: { 'x-requested-with': 'app' } });
  H.ok('هيدر الواجهة بيعدي والبوابة متوصّلة → ٢٠٠', c.status === 200, 'status ' + c.status);

  const d = await H.call('POST', '/api/logout', { headers: Object.assign({ authorization: 'Bearer x' }, noHdr) });
  H.ok('توكن من غير كوكي مابيتوقفش', d.status !== 403, 'status ' + d.status);

  const e = await H.call('GET', '/api/screens', { cookie: ck(), headers: noHdr });
  H.ok('القراءة بكوكي من غير الهيدر مابتتوقفش', e.status === 200, 'status ' + e.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
