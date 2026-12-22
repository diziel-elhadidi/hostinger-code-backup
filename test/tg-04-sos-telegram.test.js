'use strict';
// test/tg-04-sos-telegram.test.js — 2026-12-22 · TG-04
//
// العيب: استغاثة السواق كانت بتوزّع إشعارات جوه التطبيقات بس (notify)، وصفر تليجرام
// في drvsos.js — يعني الاستغاثة ما كانتش توصل غرفة التحكم لو حد مش فاتح التطبيق.
// الإصلاح: sosalarm.js بيبعت على غرفة التحكم (monitor/alert) في: فتح الاستغاثة،
// التصعيد ١، التصعيد ٢، ووقوف الموقع. صفوف الاختبار ما بتبعتش.
//
// بيفشل على الكود القديم (مفيش sosalarm.js ولا نداء في drvsos.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

let S = null;
try { S = require(path.join(ROOT, 'sosalarm')); } catch (e) { S = null; }
ok(!!S && typeof S.send === 'function', 'فيه تنبيه استغاثة على غرفة التحكم: sosalarm.js');
if (!S) { console.log('\nFAILED: مفيش sosalarm.js'); process.exit(1); }

const sent = [];
const alerts = { send: (o) => { sent.push(o); return Promise.resolve({ sent: true, via: 'telegram' }); } };
const row = { code: 'SOS-77', driver_name: 'أحمد', op: 'OP-12', status: 'open', lat: '30.05', lng: '31.23' };

// ---- ١) فتح الاستغاثة ----
let r = S.send(row, 'open', { alerts });
ok(r.sent === true && sent.length === 1, 'الاستغاثة بتتبعت على غرفة التحكم', JSON.stringify(r.sent));
ok(sent[0].key === 'sos:SOS-77:open', 'مفتاح التنبيه مربوط بكود الاستغاثة', sent[0].key);
ok(sent[0].level === 'critical', 'مستوى الاستغاثة critical');
ok(/أحمد/.test(sent[0].body) && /OP-12/.test(sent[0].body) && /SOS-77/.test(sent[0].body), 'الرسالة فيها السواق والنقلة والكود');
ok(/maps\.google\.com/.test(sent[0].body), 'الرسالة فيها لينك الموقع');
ok(sent[0].dedupe_minutes === 0, 'الاستغاثة مش بتتهدّى (كل استغاثة رسالة)');

// ---- ٢) التصعيد بمراحل مختلفة ----
S.send(row, 'stage1', { alerts, extra: 'بلا رد ١٢٠ ثانية' });
S.send(Object.assign({}, row, { status: 'critical' }), 'stage2', { alerts, extra: '٣٠٠ ثانية' });
ok(sent.length === 3, 'تلات مراحل = تلات رسايل', String(sent.length));
ok(sent[1].key === 'sos:SOS-77:stage1' && /بلا رد/.test(sent[1].body), 'التصعيد ١ ليه مفتاحه ونصه');
ok(sent[2].key === 'sos:SOS-77:stage2' && /حرج/.test(sent[2].title), 'التصعيد ٢ عنوانه «حرجة»', sent[2].title);

// ---- ٣) صف الاختبار ما بيبعتش ----
const t = S.send(Object.assign({}, row, { is_test: 1 }), 'open', { alerts });
ok(t.sent === false && t.reason === 'test' && sent.length === 3, 'استغاثة اختبار ما بتبعتش للمجموعة', JSON.stringify(t));

// ---- ٤) drvsos بينادي عليه في كل مرحلة ----
const ds = read('drvsos.js');
ok(/require\('\.\/sosalarm'\)\.send\(row, 'open'\)/.test(ds), 'drvsos بينادي عند فتح الاستغاثة');
ok(/'stage1'/.test(ds) && /'stage2'/.test(ds), 'drvsos بينادي في التصعيد ١ و٢');
ok(/'stale'/.test(ds), 'drvsos بينادي لما موقع التنبيه يقف');
ok((ds.match(/sosalarm'\)\.send\(/g) || []).length >= 4, 'عدد نداءات sosalarm في drvsos ≥ ٤', String((ds.match(/sosalarm'\)\.send\(/g) || []).length));

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
