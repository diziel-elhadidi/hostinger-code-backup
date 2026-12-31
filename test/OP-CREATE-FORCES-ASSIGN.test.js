'use strict';
// OP-CREATE-FORCES-ASSIGN — بند: «إنشاء النقلة بيجبر على الإسناد: reqNew:true على السائق والشاحنة
// وfrom_place_id ⇒ مفيش إنشاء نقلة بدون إسناد». المطلوب: المكتب يقدر ينشئ نقلة مسودة من غير سواق/عربية.
const N = require('./_named')('OP-CREATE-FORCES-ASSIGN');
const H = require('./_evharness').boot('opcreate');
(async () => {
  const ck = H.sess(H.user('qa-admin-oc', 'admin'));
  const sqlRun = (q) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(); } finally { d.close(); } };
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-OC-A','القاهرة','city',0)");
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-OC-B','الإسكندرية','city',0)");
  const from = 'PL-OC-A', to = 'PL-OC-B';
  const r = await H.call('POST', '/api/operations', { cookie: ck, body: { client: 'CL-OC-1', from_place_id: from, to_place_id: to, cargo: 'حديد', tons: 20, start_date: '2026-12-31' } });
  N.ok(r.status === 200 || r.status === 201, 'إنشاء نقلة بدون سواق ولا عربية بينفع (مسودة)', r.status + ' ' + String(r.body).slice(0, 200));
  N.done();
})();
