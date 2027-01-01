'use strict';
// UI-187: رد التتبع العام بقى فيه stages وlive وpath — مش last_position وeta بس.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const pb = fs.readFileSync(path.join(__dirname, '..', 'pubtrack.js'), 'utf8');
const i = pb.indexOf('function payload(token)');
const body = i >= 0 ? pb.slice(i, pb.indexOf('async function apiRoute', i)) : '';
console.log('UI-187 — رد التتبع العام');
t(/out\.stages = SEQ\.map/.test(body), 'الرد فيه مراحل الرحلة (stages)');
t(/done: curIdx >= 0 && i <= curIdx/.test(body), 'كل مرحلة معلَّمة خلصت ولا لأ حسب حالة النقلة');
t(/current: i === curIdx/.test(body), 'المرحلة الحالية معلَّمة');
t(/out\.live = last \? \{ lat: last\.lat, lng: last\.lng/.test(body), 'الرد فيه live بموقع آخر نقطة (الخريطة تقدر ترسم)');
t(/out\.path = D\.db\.prepare\('SELECT lat,lng,ts FROM track_points/.test(body), 'الرد فيه path لمسار الرحلة');
t(/LIMIT 300/.test(body), 'المسار محدود (مش بيرجع كل النقط)');
t(/out\.last_position = last|last_position: last/.test(pb), 'last_position لسه موجود (زيادة مش استبدال)');
t(/eta_at: eta_minutes != null/.test(pb), 'eta_at لسه موجود');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
