'use strict';
// CLOSE-ON-DELIVERY — إقفال النقلة عند «تم التسليم» (مسار السواق ومسار المكتب)
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const stg = fs.readFileSync(path.join(R, 'stages.js'), 'utf8');
const pf = fs.readFileSync(path.join(R, 'pflow.js'), 'utf8');
const inv = fs.readFileSync(path.join(R, 'invoices.js'), 'utf8');

console.log('\n=== ١) بوابة الفاتورة لسه موجودة (مفيش بوابة اتشالت)');
ok(/INVOICE_TRIP_NOT_CLOSED/.test(inv), 'INVOICE_TRIP_NOT_CLOSED موجود في invoices.js');

console.log('\n=== ٢) دالة إقفال واحدة');
ok(/function closeIfDelivered\(opCode, u\)/.test(stg), 'closeIfDelivered معرّفة مرة واحدة');
ok((stg.match(/function closeIfDelivered/g) || []).length === 1, 'مفيش نسخة تانية');
ok(/require\('\.\/pflow'\)\.ensureClosed/.test(stg), 'بتنادي pflow.ensureClosed (مش منطق مكرر)');

console.log('\n=== ٣) أي مسار بيسجل «تم التسليم» بيقفل');
ok(/if \(stage === NUM\.UNLOAD\) \{ try \{ closeIfDelivered\(op/.test(stg), 'rec() بتقفل عند مرحلة التسليم');

console.log('\n=== ٤) القاعدة: مفيش POD ⇒ مفيش إقفال');
ok(/if \(!doc\) return null;/.test(pf), 'ensureClosed: مسلمة بلا POD ⇒ مفيش إقفال');
ok(/if \(row\.closed_at\) return \{ ok: true, already: true/.test(pf), 'مقفولة خلاص ⇒ مابتتلمسش');
ok(/if \(!o\.delivered && String\(row\.status/.test(pf), 'بتقبل delivered من جوه تسجيل المرحلة');
ok(/dispute_deadline/.test(pf), 'نافذة النزاع زي ما هي');

console.log('\n=== ٥) العدّاد قراءة بس');
const seg = pf.slice(pf.indexOf('function backfillCount'), pf.indexOf('module.exports = { ensure'));
ok(!/UPDATE|INSERT|DELETE/.test(seg), 'backfillCount مابيكتبش');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
