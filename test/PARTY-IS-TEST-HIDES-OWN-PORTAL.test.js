'use strict';
// PARTY-IS-TEST-HIDES-OWN-PORTAL — بند: «تعليم طرف is_test=1 بيخفيه عن بوابته نفسها:
// rewriteTestFilter (db.js:1258) بتحوّل كل قراءة parties لفلتر is_test=0، وcomputeAll بيقرأ
// allRows('parties') من غير withTest (compute.js:190)، فبوابة العميل بترمي ٤٠٩ ACCOUNT_NOT_LINKED».
// المطلوب: الطرف اللي عليه علامة تجريبية يفتح بوابته هو (العلامة تخفيه عن التقارير مش عن صاحبه).
const N = require('./_named')('PARTY-IS-TEST-HIDES-OWN-PORTAL');
const H = require('./_evharness').boot('partytest');
const PT = require('../portal');
(() => {
  const sqlRun = (q, v) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(v); } finally { d.close(); } };
  const code = 'CL-PTEST-1';
  sqlRun("INSERT INTO parties(code,name,type,client_class,is_test) VALUES(?,'عميل تجريبي','عميل مباشر','شركة',1)", code);
  const uid = H.user('qa-portal-pt', 'portal', { party: code });
  const urow = H.D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  let err = null, ctx = null;
  try { ctx = PT.context(urow); } catch (e) { err = String((e && e.message) || e); }
  N.ok(!err && !!ctx, 'الطرف التجريبي بيفتح بوابته (مش ٤٠٩ ACCOUNT_NOT_LINKED)', err || 'ok');
  N.done();
})();
