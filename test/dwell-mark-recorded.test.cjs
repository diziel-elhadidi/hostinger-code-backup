'use strict';
// test/dwell-mark-recorded.test.cjs — DWELL-MARKS-NEVER-RECORDED (٢٥ ديسمبر ٢٠٢٦).
// العيب: POST /api/driver/ops/<op>/dwell كان بيقرا الجسم ويرجّع العرض من غير ما ينادي record()،
// فعلامات العطلة من تطبيق السواق عمرها ما اتسجلت (والعطلة ما اتحسبتش ولا اتخصمت).
const H = require('./_ujops');
const { D } = H.boot('dwellmark');
const t = H.harness();
const s = H.seed(D);
const DW = require('../dwell');
DW.ensure();
D.db.prepare("UPDATE operations SET driver=? WHERE code=?").run(s.driver, s.op);
const u = { id: 9, username: 'drv1', role: 'driver', party: s.driver };
const calls = [];
const mk = (body) => ({ req: {}, res: {}, p: ['driver', 'ops', s.op, 'dwell'], method: 'POST', u,
  send: (r, st, b) => { calls.push({ st, b }); return true; },
  readBody: async () => body,
  bad: (m) => { const e = new Error(m); e.status = 400; return e; },
  forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
  nf: (m) => { const e = new Error(m); e.status = 404; return e; } });

(async () => {
  const at = new Date(Date.now() - 3600000).toISOString();
  await DW.route(mk({ stage: 'load_arrived', at }));
  const row = D.db.prepare('SELECT dwell_json, load_arrived_at FROM operations WHERE code=?').get(s.op);
  let marks = {}; try { marks = (JSON.parse(row.dwell_json || '{}').marks) || {}; } catch (e) { marks = {}; }
  t.ok(!!marks.load_arrived && !!marks.load_arrived.at, 'علامة «وصلت للتحميل» اتسجلت على النقلة من مسار السواق', JSON.stringify(Object.keys(marks)));
  t.ok(!!row.load_arrived_at, 'وقت المرحلة اتخزن على عمود النقلة نفسه (load_arrived_at)', row.load_arrived_at);
  t.ok(calls.length === 1 && calls[0].st === 200 && calls[0].b && calls[0].b.mark && calls[0].b.mark.stage === 'load_arrived', 'الرد بيرجّع العلامة اللي اتسجلت', JSON.stringify(calls[0] && calls[0].st));
  t.ok(!(calls[0].b && calls[0].b.fee_egp != null && calls[0].b.mark && calls[0].b.mark.fee_egp != null), 'مفيش سعر عطلة في رد السواق قبل انتهاء السماح', '');

  calls.length = 0;
  await DW.route(mk({ stage: 'load_arrived', at }));
  t.ok(calls.length === 1 && calls[0].st === 409, 'نفس المرحلة مرتين = ٤٠٩ (مش تسجيل مكرر)', calls[0] && calls[0].st);

  calls.length = 0;
  let noStage = null;
  try { await DW.route(mk({ at })); } catch (e) { noStage = e; }
  t.ok(!!noStage && noStage.status === 400, 'من غير stage = ٤٠٠ برسالة المراحل', noStage && noStage.status);
  t.done();
})();
