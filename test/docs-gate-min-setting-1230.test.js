'use strict';
// DOCS-GATE-MIN-SETTING (٣٠ ديسمبر ٢٠٢٦): حد التوثيق من الإعدادات، والافتراضي ٧٠/٦٠ (مفيش تغيير سلوك).
const H = require('./_evharness').boot('docs-gate-min-setting-1230');
const D = H.D; const DS = require('../docscore');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
H.ins('trucks', { code: 'TR-G1', head_plate: 'G1', status: 'متاحة', is_archived: 0 });
H.ins('drivers', { code: 'DR-G1', name: 'سواق فحص', phone: '01000000000', status: 'متاح', is_archived: 0 });
ok(DS.gate('trucks', 'TR-G1').min === 70, 'الافتراضي: حد العربيات ٧٠', DS.gate('trucks', 'TR-G1').min);
ok(DS.gate('drivers', 'DR-G1').min === 60, 'الافتراضي: حد السواقين ٦٠', DS.gate('drivers', 'DR-G1').min);
D.setSetting('docs_gate_min_trucks', 55); D.bump && D.bump();
ok(DS.gate('trucks', 'TR-G1').min === 55, 'الإعداد بيغيّر حد العربيات لـ٥٥', DS.gate('trucks', 'TR-G1').min);
ok(DS.gate('drivers', 'DR-G1').min === 60, 'وحد السواقين ما اتأثرش', DS.gate('drivers', 'DR-G1').min);
D.setSetting('docs_gate_min_trucks', 'abc'); D.bump && D.bump();
ok(DS.gate('trucks', 'TR-G1').min === 70, 'قيمة غير رقمية = الافتراضي ٧٠ (مفيش كسر)', DS.gate('trucks', 'TR-G1').min);
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
H.done();
process.exit(fail ? 1 : 0);
