'use strict';
// STAGE-3-OFFICE-UNWRITABLE — بند (وصف الشيت):
// «المرحلة ٣ مش قابلة للتسجيل من المكتب: POST /api/op-stages لمرحلة ٣ بيرد ٤٠٠ «مرحلة غير صالحة»
//  لأنها مش في OFFICE_STAGES، والقبول التلقائي بيحصل في مسار السواق بس — فرحلة بيديرها المكتب
//  من غير سواق على التطبيق عمرها ما تعدّي مرحلة ٣».
// المطلوب: المكتب يقدر يسجّل المرحلة ٣ على نقلة بيديرها بنفسه (من غير سواق على التطبيق).
const path = require('path');
const N = require('./_named')('STAGE-3-OFFICE-UNWRITABLE');
const H = require('./_evharness').boot('stage3office');
(async () => {
  const _raw = (sql, v) => { const { DatabaseSync } = require('node:sqlite'); const p = require('node:path').join(process.env.DATA_DIR, 'app.db'); const d = new DatabaseSync(p); try { d.prepare(sql).run(v); } finally { d.close(); } };
  const live = (t, c) => _raw('UPDATE "' + t + '" SET is_test=0 WHERE code=?', c);
  const opsId = H.user('qa-ops-s3', 'operations');
  const ck = H.sess(opsId);
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'S3-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق إس٣', phone: '01000003303', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'جاري التنفيذ', start_date: new Date().toISOString().slice(0, 10) }, 'test'));
  live('operations', op); live('trucks', truck); live('drivers', driver);
  const r = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: op, stage: 3, reason: 'التوصيل تم واتسجل من المكتب' } });
  N.ok(r.status === 200, 'المكتب بيسجّل المرحلة ٣ من غير سواق على التطبيق', r.status + ' ' + String(r.body).slice(0, 180));
  N.done();
})();
