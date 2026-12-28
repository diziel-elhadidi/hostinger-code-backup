'use strict';
// UJ-PLAN-9 — الخطة المتكررة بتتولد لوحدها لموعدها اللي فات
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-9');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', Object.assign({}, PLAN, { frequency: 'كل أسبوع', next_date: '2026-12-18' }), 'c');
const g = p.generateDue('2026-12-20', 'النظام');
N.ok(g.generated.length === 1 && g.generated[0].from === a.id, 'اتولدت نسخة واحدة للخطة', g.generated);
const child = p.get('CL01', g.generated[0].plan);
N.ok(!!child && child.frequency === 'مرة واحدة' && child.tons === 20, 'النسخة نقلة واحدة بنفس الحمولة', child && { f: child.frequency, t: child.tons });
const again = p.generateDue('2026-12-20', 'النظام');
N.ok(again.generated.length === 0, 'نفس الموعد مبيتولدش مرتين', again.generated);
const after = p.get('CL01', a.id);
N.ok(after.next_date === '2026-12-25', 'موعد الخطة الأم اتقدم أسبوع', after.next_date);
N.done();
