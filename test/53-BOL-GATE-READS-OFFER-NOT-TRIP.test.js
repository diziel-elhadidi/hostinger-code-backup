'use strict';
// BOL-GATE-READS-OFFER-NOT-TRIP (٣٠/١٢/٢٠٢٦): البوليصة بتقرا trip.declared_value بس، والنقلة المولودة من عرض
//   كانت بتتولد بقيمة معلنة فاضية فالبوليصة تقف. الحل: نسخ offer.cargo_value وقت الإنشاء لو الحقل فاضي.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const B = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/BOL-GATE-READS-OFFER-NOT-TRIP/.test(S), '١) البند معلَّم في مسار الإنشاء');
ok(/!existing && \(full\.declared_value == null \|\| full\.declared_value === ''\)/.test(S), '٢) النسخ بس لما الحقل فاضي (مش بيمسح قيمة موجودة)');
ok(/_ofv\.cargo_value/.test(S), '٣) المصدر: cargo_value من العرض');
ok(/out\.declared_value = full\.declared_value = _cv/.test(S), '٤) القيمة بتتحط في الصف الجديد');
ok(/declared_value: trip\.declared_value != null \? trip\.declared_value : null/.test(B), '٥) البوليصة لسه بتقرا قيمة النقلة (السلوك ما اتغيّرش)');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
