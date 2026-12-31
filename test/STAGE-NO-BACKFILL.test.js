'use strict';
// STAGE-NO-BACKFILL — بند: «مفيش مسار لتسجيل مرحلة سابقة أو متقدمة على نقلة قديمة:
// POST /api/op-stages لمرحلة ١٠ بيرد ٤٠٠ «لازم «تم التحميل» تتسجل الأول» — وده بيمنع أي تسجيل
// مراحل على النقلات الموجودة». المطلوب: المكتب يسجّل ١٠ بسبب مكتوب على نقلة قديمة.
const N = require('./_named')('STAGE-NO-BACKFILL');
const H = require('./_evharness').boot('stagebackfill');
(async () => {
  const _raw = (sql, v) => { const { DatabaseSync } = require('node:sqlite'); const p = require('node:path').join(process.env.DATA_DIR, 'app.db'); const d = new DatabaseSync(p); try { d.prepare(sql).run(v); } finally { d.close(); } };
  const live = (t, c) => _raw('UPDATE "' + t + '" SET is_test=0 WHERE code=?', c);
  const ck = H.sess(H.user('qa-ops-bf', 'operations'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'BF-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق بي إف', phone: '01000003310', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'جاري التنفيذ', start_date: '2026-12-01' }, 'test'));
  live('operations', op); live('trucks', truck); live('drivers', driver);
  const r = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: op, stage: 10, reason: 'الكشف بيقول إنه اتحرك للتسليم يوم ٢/١٢' } });
  N.ok(r.status === 200, 'المكتب بيسجّل مرحلة متقدمة بسبب مكتوب على نقلة قديمة', r.status + ' ' + String(r.body).slice(0, 180));
  N.done();
})();
