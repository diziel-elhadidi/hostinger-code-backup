'use strict';
// test/uj-driver-09-mandatory-photos.test.cjs — بند UJ-DRIVER-09 «الصور الإلزامية».
// المطلوب: إيصال الميزان وإيصالات الطريق إلزاميان عند انتهاء التحميل والتفريغ؛ نقصهما يجعل المرحلة ناقصة
// ولا تُقفل، والمكتب يقدر يتجاوز النقص بقرار مكتوب يظهر كتجاوز.
const H = require('./_ujops');
const { D } = H.boot('drv009');
const t = H.harness();
const DSE = require('../driver-stage-events');

DSE.ensureSchema(D.db);
const s = H.seed(D);
D.db.prepare('UPDATE operations SET stage_events_on=1 WHERE code=?').run(s.op);

const photo = (stage, slot) => D.db.prepare("INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,actor,payload_json) VALUES(?,?,?,?,?,?,?,?,?)")
  .run('ev-' + Math.random().toString(36).slice(2), s.op, stage, 'photo', 'upload', '2026-12-20T10:00:00Z', D.now(), 'driver1', JSON.stringify({ slot: slot }));

t.ok(/REQUIRED_SLOTS = \['weigh', 'receipts'\]/.test(H.read('driver-stage-events.js')), 'REQUIRED_SLOTS = weigh + receipts في الكود');
t.ok(JSON.stringify(DSE.PHOTO_STAGES) === JSON.stringify(['load_end', 'unload_end']), 'الإلزام على نهاية التحميل ونهاية التفريغ', JSON.stringify(DSE.PHOTO_STAGES));

photo('load_end', 'cargo'); photo('load_end', 'bol');
let x = DSE.stageExtras(D.db, s.op);
t.ok(!!x.incomplete.load_end, 'نهاية تحميل بلا إيصال ميزان/طريق = مرحلة ناقصة', JSON.stringify(x.incomplete));
t.ok(JSON.stringify((x.incomplete.load_end || {}).missing || []) === JSON.stringify(['weigh', 'receipts']), 'النقص بيسمّي اللي فاضل بالظبط', JSON.stringify((x.incomplete.load_end || {}).missing));

photo('load_end', 'weigh'); photo('load_end', 'receipts');
x = DSE.stageExtras(D.db, s.op);
t.ok(!x.incomplete.load_end, 'بعد رفع إيصال الميزان وإيصالات الطريق: التحميل كامل', JSON.stringify(x.incomplete));

t.ok(!!x.incomplete.unload_end, 'نهاية التفريغ من غير إيصالات = ناقصة', JSON.stringify(x.incomplete));

D.db.prepare("INSERT INTO stage_overrides(trip_code,stage,reason,by_user,role,at,created_at) VALUES(?,?,?,?,?,?,?)").run(s.op, 'unload_end', 'العميل رفض استلام إيصال الميزان — صورة بديلة على واتساب', 'ops1', 'operations', D.now(), D.now());
x = DSE.stageExtras(D.db, s.op);
t.ok(!x.incomplete.unload_end, 'التجاوز المكتوب بيقفل المرحلة الناقصة', JSON.stringify(x.incomplete));
t.ok(!!(x.overrides && x.overrides.unload_end && x.overrides.unload_end.reason), 'التجاوز ظاهر بسبب مكتوب (مش مخفي)', JSON.stringify(x.overrides));
t.ok(x.confirmed.unload_end === true, 'المرحلة المتجاوزة بتحسب مقفولة', String(x.confirmed.unload_end));
t.done();
