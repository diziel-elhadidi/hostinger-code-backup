'use strict';
// 2026-12-20: الحارس بيرفض أي قاعدة بره بيئة معروفة — في الـCI لازم تكون جوه os.tmpdir (RUNNER_TEMP).
const _os = require('node:os'), _fs = require('node:fs'), _p = require('node:path');
const _d = _fs.mkdtempSync(_p.join(_os.tmpdir(), 'dz-test-stage-'));
// 2026-12-20: قاعدة الدريل (اسم يبدأ dz-test- + ملف .drill) — من غيرها حارس البيئة بيرفض التشغيل في الـCI
try { _fs.writeFileSync(_p.join(_d, '.drill'), ''); } catch (e) {}
process.env.DATA_DIR = _d;
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
const { DatabaseSync } = require('node:sqlite');
const DSE = require('../driver-stage-events');
const db = new DatabaseSync(':memory:');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } };
db.exec('CREATE TABLE IF NOT EXISTS operations (code TEXT PRIMARY KEY, status TEXT, driver TEXT, truck TEXT)');
DSE.ensureSchema(db);
const TRIP = 'OP-TST-01';
const NOW = () => new Date('2026-12-18T06:00:00.000Z');
const send = (stage, capturedAt, id) => DSE.handleStageEvent(db, { client_event_id: id, trip_code: TRIP, stage, kind: 'stage', action: 'tap', captured_at: capturedAt }, { now: NOW, actor: 'drv1' });
const times = {
  arrive_load:  '2026-12-18T04:00:00.000Z',
  load_start:   '2026-12-18T04:25:00.000Z',
  load_end:     '2026-12-18T05:10:00.000Z',
  arrive_drop:  '2026-12-18T05:40:00.000Z',
  unload_start: '2026-12-18T05:45:00.000Z',
  unload_end:   '2026-12-18T05:55:00.000Z',
};
let i = 0;
for (const [stage, at] of Object.entries(times)) { const r = send(stage, at, 'ev-' + (++i)); ok(r.status === 200, 'حدث ' + stage + ' اتحفظ (' + r.status + ')'); }
const res = DSE.handleStageTimes(db, TRIP);
ok(res.status === 200 && res.json.ok === true, 'handleStageTimes بيرد 200');
const got = res.json.stage_times || {};
let allMatch = true;
for (const [stage, at] of Object.entries(times)) if (got[stage] !== at) { allMatch = false; console.log('   فرق في ' + stage + ': ' + got[stage] + ' ≠ ' + at); }
ok(allMatch, 'الست أوقات = وقت الضغط نفسه (مش وقت الإرسال)');
ok(Object.keys(got).length === 6, 'عدد الأوقات ٦');
const dup = send('arrive_load', times.arrive_load, 'ev-1');
ok(dup.json.deduped === true, 'نفس client_event_id بيرجع deduped:true');
const cnt = db.prepare('SELECT COUNT(*) AS n FROM driver_stage_events WHERE trip_code = ?').get(TRIP).n;
ok(cnt === 6, 'عدد الصفوف لسه ٦ بعد إعادة المحاولة (' + cnt + ')');
send('arrive_load', '2026-12-18T04:07:00.000Z', 'ev-7');
const got2 = DSE.handleStageTimes(db, TRIP).json.stage_times;
ok(got2.arrive_load === times.arrive_load, 'أول ضغطة هي الوقت المعتمد');
const badStage = send('not_a_stage', times.arrive_load, 'ev-8');
ok(badStage.status === 400 && /مرحلة غير معروفة/.test(badStage.json.error), 'مرحلة غير معروفة = 400');
const future = send('load_start', '2026-12-20T04:00:00.000Z', 'ev-9');
ok(future.status === 400 && /المستقبل/.test(future.json.error), 'وقت في المستقبل بأكتر من يوم = 400');
const late = DSE.handleStageEvent(db, { client_event_id: 'ev-10', trip_code: TRIP, stage: 'unload_end', kind: 'stage', action: 'tap', captured_at: '2026-12-18T05:50:00.000Z' }, { now: NOW });
ok(late.status === 200, 'حدث بساعة موبايل متأخرة ١٠ دقايق بيتحفظ');
const skew = db.prepare("SELECT skew_s FROM driver_stage_events WHERE client_event_id='ev-10'").get();
ok(skew && skew.skew_s === 600, 'skew_s مسجّل 600 (' + (skew && skew.skew_s) + ')');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
