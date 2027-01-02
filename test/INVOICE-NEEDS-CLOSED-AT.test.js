'use strict';
// INVOICE-NEEDS-CLOSED-AT — «تم التسليم» مكانش بيقفل النقلة
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const st = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const pf = fs.readFileSync(path.join(__dirname, '..', 'pflow.js'), 'utf8');

console.log('\n=== ١) الإقفال بيحصل عند «تم التسليم»');
ok(/if \(st === NUM\.UNLOAD\)/.test(st), 'البلوك على مرحلة التسليم');
ok(/require\('\.\/pflow'\)/.test(st), 'بينادي pflow (مش نسخة تانية من الإقفال)');
ok(/_PF\.close\(\{ code: o\.code \}/.test(st), 'بينادي close بكود النقلة');
ok(/if \(!_stt\.closed_at\)/.test(st), 'مابيقفلش نقلة مقفولة (idempotent)');

console.log('\n=== ٢) الشرط ما اتخفّفش');
ok(/kind LIKE '%pod%'/.test(st), 'بيدوّر على مستند POD على النقلة بس');
ok(/if \(_doc\) _PF\.close/.test(st), 'مفيش مستند ⇒ مفيش إقفال (النقلة تفضل مفتوحة)');
ok(/dispute_deadline/.test(pf) && /HOURS48/.test(pf), 'نافذة النزاع ٤٨ ساعة زي ما هي في pflow');

console.log('\n=== ٣) مفيش لمس للإقفال المالي ولا لشرط الفاتورة');
const inv = fs.readFileSync(path.join(__dirname, '..', 'invoices.js'), 'utf8');
ok(!/stages\.js/.test(inv), 'invoices.js ما اتلمسش');
ok(!/settle_status\s*=/.test(st), 'stages.js مابيكتبش settle_status');

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
