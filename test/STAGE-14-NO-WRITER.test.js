'use strict';
// STAGE-14-NO-WRITER — بند: «المرحلة ١٤ «تحصيل» مش في قايمة أي دور (لا مكتب ولا سواق) — مفيش مسار
// بيسجلها، فالنقلة عمرها ما توصل ١٥ من غير تدخل يدوي». المطلوب: المكتب يقدر يسجّل ١٤.
const N = require('./_named')('STAGE-14-NO-WRITER');
const H = require('./_evharness').boot('stage14');
(async () => {
  const _raw = (sql, v) => { const { DatabaseSync } = require('node:sqlite'); const p = require('node:path').join(process.env.DATA_DIR, 'app.db'); const d = new DatabaseSync(p); try { d.prepare(sql).run(v); } finally { d.close(); } };
  const live = (t, c) => _raw('UPDATE "' + t + '" SET is_test=0 WHERE code=?', c);
  const ck = H.sess(H.user('qa-ops-s14', 'operations'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'S14-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق إس١٤', phone: '01000003314', status: 'معتمد', approval: 'معتمد', is_test: 0 }, 'test'));
  const op = N.codeOf(H.D.insert('operations', { truck, driver, status: 'تم التسليم', start_date: new Date().toISOString().slice(0, 10) }, 'test'));
  live('operations', op); live('trucks', truck); live('drivers', driver);
  // بوابة ١٤ بتحتاج دفعة مسجّلة على خطة السداد (stages.js:339-343). بنسجّل الدفعة في نفس جدول الخطة اللي البوابة بتقراه.
  const sqlRun = (q) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(); } finally { d.close(); } };
  sqlRun("INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,status) VALUES('" + op + "',1,'deposit','عربون',50,1000,'مدفوعة')");
  // الفيكستشر: النقلة عدّت مراحلها اللي قبل ١٤ (٢…١٣) — البند عن «مفيش دور بيسجّل ١٤»، مش عن ترتيب المراحل.
  for (const st of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) sqlRun("INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role) VALUES('" + op + "'," + st + ",'2026-12-20T09:00:00.000Z','2026-12-20T09:00:00.000Z','fixture','operations')");
  const r = await H.call('POST', '/api/op-stages', { cookie: ck, body: { code: op, stage: 14, reason: 'التحصيل اتسجل من المكتب' } });
  N.ok(r.status === 200, 'المكتب بيسجّل المرحلة ١٤ (تحصيل) — فيه دور بيسجلها', r.status + ' ' + String(r.body).slice(0, 180));
  N.done();
})();
