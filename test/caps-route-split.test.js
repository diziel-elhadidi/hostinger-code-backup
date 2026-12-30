'use strict';
// test/caps-route-split.test.js — فصل المسارين (قرار محمد عبر main، ٢٢ ديسمبر ٢٠٢٦):
//   /api/caps        = صلاحيات النظام (caps.js) — كان مشغول غلط بـcaproom فشاشة المنح ميتة.
//   /api/spend-caps  = سقف المصروف الشهري لصاحب الشاحنة (caproom.js).
// المسار القديم لسقف المصروف اتشال نهائيًا — مفيش توافق للخلف.
// التشغيل: node test/caps-route-split.test.js
const H = require('./_evharness').boot('capsplit');

(async () => {
  const ck = H.sess(H.user('qa-adm-caps', 'admin', { email_verified: 1 }));

  // ١) /api/caps بيروح لصلاحيات النظام (مش رسالة سقف المصروف)
  let r = await H.call('POST', '/api/caps', { cookie: ck, body: { subject: 'x', cap: 'it:settings' } });
  const capsMsg = String((r.json && r.json.error) || '');
  H.ok('POST /api/caps بيرد 403 (الصلاحيات للمالك)', r.status === 403, r.status + ' ' + String(r.body).slice(0, 160));
  H.ok('POST /api/caps بيروح لـcaps.js — رسالة الصلاحيات', /الصلاحيات للمالك/.test(capsMsg), capsMsg);
  H.ok('POST /api/caps مش بيرد رسالة سقف المصروف', !/سقف المصروف/.test(capsMsg), capsMsg);

  // ٢) /api/spend-caps بيروح لـcaproom
  r = await H.call('GET', '/api/spend-caps/trucks', { cookie: ck });
  const capMsg = String((r.json && r.json.error) || '');
  H.ok('GET /api/spend-caps/trucks بيرد 403 (سقف المصروف)', r.status === 403, r.status + ' ' + String(r.body).slice(0, 160));
  H.ok('GET /api/spend-caps بيروح لـcaproom — رسالة سقف المصروف', /سقف المصروف/.test(capMsg), capMsg);

  // ٣) المسار القديم لسقف المصروف اتشال: /api/caps/trucks مش بيوصل لـcaproom
  r = await H.call('GET', '/api/caps/trucks', { cookie: ck });
  const oldMsg = String((r.json && r.json.error) || '');
  H.ok('GET /api/caps/trucks مش بيروح لـcaproom', !/سقف المصروف/.test(oldMsg), r.status + ' ' + oldMsg.slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
