'use strict';
// BACKFILL-CLOSED-AT — الإقفال حالة مش حدث لحظة
const fs = require('node:fs'); const path = require('node:path');
const PF = require('../pflow');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('\n=== ١) الدالة موجودة ومابتغلطش');
ok(typeof PF.ensureClosed === 'function', 'pflow.ensureClosed موجودة');
ok(typeof PF.backfillCount === 'function', 'pflow.backfillCount موجودة (عدّاد قراءة بس)');
ok(PF.ensureClosed('') === null, 'كود فاضي ⇒ null');

console.log('\n=== ٢) القاعدة: مسلمة + POD ⇒ تقفل · مسلمة بلا POD ⇒ تفضل مفتوحة');
const src = fs.readFileSync(path.join(__dirname, '..', 'pflow.js'), 'utf8');
ok(/if \(row\.closed_at\) return \{ ok: true, already: true/.test(src), 'مقفولة خلاص ⇒ مابتتلمسش');
ok(/!== 'تم التسليم'\) return null/.test(src), 'مش مسلمة ⇒ مفيش إقفال');
ok(/if \(!doc\) return null;/.test(src), 'مسلمة بلا POD ⇒ مفيش إقفال (الشرط ما اتخفّفش)');
ok(/close\(\{ code: code \}, 'operations', byUser \|\| 'system', doc/.test(src), 'بتستخدم pflow.close نفسه (مش نسخة تانية)');

console.log('\n=== ٣) العدّاد قراءة بس');
ok(!/UPDATE|INSERT|DELETE/.test(src.slice(src.indexOf('function backfillCount'), src.indexOf('module.exports = { ensure'))), 'backfillCount مابيكتبش');

console.log('\n=== ٤) أنواع POD');
ok(/إثبات تسليم \(POD\)/.test(src), 'النوع الفعلي من التيست «إثبات تسليم (POD)» موجود في القايمة');

console.log('\n=== ٥) دالة واحدة بتتنادى من المسارين');
const stg = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
ok(/function closeIfDelivered\(opCode, u\)/.test(stg), 'closeIfDelivered معرّفة مرة واحدة');
ok(/if \(stage === NUM\.UNLOAD\) \{ try \{ closeIfDelivered\(op/.test(stg), 'rec() بتقفل عند التسليم — أي مسار بيسجل المرحلة بيقفل');
ok(/if \(st === NUM\.UNLOAD\) closeIfDelivered\(o\.code, u\)/.test(stg), 'مسار السواق بينادي نفس الدالة');
ok((stg.match(/require\('\.\/pflow'\)\.ensureClosed/g) || []).length === 1, 'ensureClosed بتتنادى من مكان واحد بس');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
