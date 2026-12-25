'use strict';
// ============================================================================
// UJ-ERR-01 — سجل أخطاء الواجهة من تطبيق العميل: POST /api/client-errors
//   كان بيرد ٤٠٣ «نوع حسابك بوابة لحساب عميل» — دلوقتي حساب البوابة مسموح له
//   يسجّل الخطأ، والسجل نفسه (GET) لسه للإدارة بس.
//   node test/uj-err-01-client-errors-portal.test.js
// ============================================================================
const H = require('./_evharness').boot('err01');
const D = H.D, ins = H.ins, now = D.now();

ins('parties', { code: 'CL-ER', type: 'عميل مباشر', name: 'عميل الأخطاء', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
const uid = H.user('u-cl-er', 'portal', { party: 'CL-ER' });
const ck = H.sess(uid);
const adminId = H.user('adm-er', 'admin', {});
const admCk = H.sess(adminId);

(async () => {
  let r = await H.call('POST', '/api/client-errors', { cookie: ck, body: { kind: 'api', screen: 'الشحنات', action: 'load', status: 500, message: 'فشل تحميل الشحنات' } });
  H.ok(r.status === 200 && r.json && r.json.ok === true, 'UJ-ERR-01: حساب البوابة بيسجّل خطأ الواجهة (مش ٤٠٣)', r.status + ' ' + String(r.body).slice(0, 140));
  const row = D.db.prepare("SELECT * FROM client_errors ORDER BY id DESC LIMIT 1").get();
  H.ok(row && row.username === 'u-cl-er' && /فشل تحميل/.test(String(row.message)), 'UJ-ERR-01: الخطأ اتسجل في الجدول باسم الحساب', JSON.stringify(row && { u: row.username, m: row.message }));

  r = await H.call('GET', '/api/client-errors', { cookie: ck });
  H.ok(r.status === 403, 'UJ-ERR-01: قايمة الأخطاء لسه للإدارة بس (العميل ما يشوفهاش)', String(r.status));
  r = await H.call('GET', '/api/client-errors', { cookie: admCk });
  H.ok(r.status === 200, 'UJ-ERR-01: الإدارة بتشوف السجل', String(r.status));

  H.done('سجل أخطاء الواجهة — البوابة بتسجّل، والقايمة للإدارة');
})().catch((e) => { console.error(e); process.exit(1); });
