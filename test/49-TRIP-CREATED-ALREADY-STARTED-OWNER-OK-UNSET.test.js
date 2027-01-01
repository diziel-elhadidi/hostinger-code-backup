'use strict';
// TRIP-CREATED-ALREADY-STARTED-OWNER-OK-UNSET (٣٠/١٢/٢٠٢٦): النقلة كانت بتتولد بإسناد فـ ensureAssigned يكتب «قبول» مكمّل
//   تلقائياً + «إسناد»، فتظهر كأنها عدّت مرحلة موافقة المالك وowner_ok فاضي. + رسالة /owner كانت بتقول سبب غلط.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const O = fs.readFileSync(path.join(__dirname, '..', 'opsaccept.js'), 'utf8');
const ea = (S.match(/function ensureAssigned[\s\S]{0,900}?\n\} catch/) || [''])[0];
ok(ea.includes('TRIP-CREATED-ALREADY-STARTED'), '١) الإصلاح موجود في ensureAssigned');
ok(!/rec\(code, NUM\.ACCEPT, \{ user: 'system'[^)]*مكمّلة تلقائياً/.test(ea), '٢) مفيش «قبول» مكمّل تلقائياً عند الإسناد');
ok(/if \(!has\(code, NUM\.ACCEPT\)\) return false;/.test(ea), '٣) الإسناد مش بيتسجل قبل قبول مسجّل');
ok(/rec\(code, NUM\.ASSIGN/.test(ea), '٤) الإسناد بيتسجل بعد القبول بجد');
ok(/OWNER-GATE-MESSAGE-TRUTH/.test(O), '٥) رسالة بوابة المالك بقت تقول السبب الحقيقي');
ok(/موافقة المالك مش مطلوبة في وضع السعر الحالي/.test(O), '٦) وضع السعر الغلط بيشرح نفسه في الرسالة');
ok(/isWaitPrice\(o\.price_mode\) \? 'الرحلة عدّت مرحلة موافقة المالك'/.test(O), '٧) «عدّت المرحلة» بتتقال بس في وضع انتظار السعر');
const PAST = (O.match(/PAST_START = \[([^\]]*)\]/) || [,''])[1];
ok(!PAST.includes('جاري التنفيذ'), '٨) «جاري التنفيذ» مش محسوبة «بدأت» (وإلا البوابات بتتخطى)');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
