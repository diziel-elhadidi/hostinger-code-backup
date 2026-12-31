'use strict';
// ============================================================================
// test/barrier-SESSION-REFRESH-NO-ACCESS-TOKEN.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «تجديد الجلسة مش بيرجّع access token — من دفعة الـ١٢ عيب».
//   المطلوب: POST /api/auth/refresh يرجّع access_token شغّال (يدخل بيه على راوت محمي)،
//   ومعاه refresh_token جديد (rotation). التيست بينادي الراوت الحقيقي على السيرفر الحقيقي.
//   node test/barrier-SESSION-REFRESH-NO-ACCESS-TOKEN.test.js
// ============================================================================
const B = require('./_barrier').boot('session-refresh');
const T = require('./_barrier').harness('SESSION-REFRESH-NO-ACCESS-TOKEN');
const AT = require('../authtok');

(async () => {
  const uid = B.user('br-refresh', 'operations');
  const rt = AT.mintRefresh(uid, 'dev-br');
  T.ok(!!rt, 'توكن تحديث اتعمل للحساب', rt);

  const r = await B.call('POST', '/api/auth/refresh', { body: { refresh_token: rt, device: 'dev-br' } });
  T.ok(r.status === 200, 'POST /api/auth/refresh → ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  T.ok(!!(r.json && r.json.access_token), 'الرد فيه access_token', r.json);
  T.ok(!!(r.json && r.json.refresh_token) && r.json.refresh_token !== rt, 'وفيه refresh_token جديد (rotation)');
  T.ok(!!(r.json && +r.json.expires_in > 0), 'وفيه expires_in موجب', r.json && r.json.expires_in);

  // الدليل الحقيقي: التوكن بيفتح راوت محمي
  const at = r.json && r.json.access_token;
  const me = await B.call('GET', '/api/meta', { headers: { authorization: 'Bearer ' + at } });
  T.ok(me.status === 200, 'access_token بيدخل على راوت محمي (GET /api/meta) → ٢٠٠', me.status + ' ' + String(me.body).slice(0, 160));

  // والتوكن القديم مابيرجعش يشتغل (rotation بيلغي القديم)
  const again = await B.call('POST', '/api/auth/refresh', { body: { refresh_token: rt, device: 'dev-br' } });
  T.ok(again.status === 401, 'نفس توكن التحديث القديم اترفض بعد التدوير', again.status + ' ' + String(again.body).slice(0, 160));
  T.done();
})();
