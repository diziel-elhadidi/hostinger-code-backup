'use strict';
// DIRECT-DB-WRITE-NEEDS-BUMP — بند: «الكتابة المباشرة على القاعدة مش بتوصل للسيرفر الشغّال من غير
// D.bump() — بيفسّر أعطال إعدادات بتظهر كأنها اتحفظت وهي مش واصلة».
// المطلوب: صف اتكتب في القاعدة مباشرة يظهر في الـAPI من غير ما الكود ينادي bump().
const N = require('./_named')('DIRECT-DB-WRITE-NEEDS-BUMP');
const H = require('./_evharness').boot('bumpwrite');
(async () => {
  const ck = H.sess(H.user('qa-admin-bump', 'admin'));
  // قراءة أولى عشان الكاش يتبني قبل الكتابة
  await H.call('GET', '/api/trucks?limit=50', { cookie: ck });
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { d.prepare("INSERT INTO trucks(code,head_plate,type,status,approval,head_exp,insurance_exp,is_test) VALUES('TR-BUMP-1','BUMP-1','تريلا','متاحة','معتمد','2028-12-31','2028-12-31',0)").run(); } finally { d.close(); }
  const r = await H.call('GET', '/api/trucks?limit=200', { cookie: ck });
  N.ok(String(r.body || '').includes('TR-BUMP-1'), 'العربية اللي اتكتبت مباشرة في القاعدة ظهرت في الـAPI من غير bump', r.status + ' ' + String(r.body || '').slice(0, 160));
  try { H.D.bump(); } catch (e) {}
  const r2 = await H.call('GET', '/api/trucks?limit=200', { cookie: ck });
  N.ok(String(r2.body || '').includes('TR-BUMP-1'), 'بعد bump الصف بيظهر (تشخيص: الفرق بين القراءتين هو العيب)', r2.status + ' ' + String(r2.body || '').slice(0, 120));
  N.done();
})();
