'use strict';
// DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD (٣٠/١٢/٢٠٢٦): التحصيل كان ممنوع كله قبل POD، والـPOD بعد التسليم،
//   والتسليم ممنوع قبل القفل ⇒ دورة مقفولة. بقى مسموح لحد (عربون + بعد التحميل) بدون POD.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD/.test(S), '١) البند معلَّم');
ok(!/if \(!existing && isCl && !o\._pod\) throw bad\(/.test(S), '٢) مفيش منع مطلق للتحصيل قبل POD');
// ٣٠/١٢/٢٠٢٦ (DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS): السقف اتغيّر بقرار — ١٠٠٪ من مستحق العميل بدل ٦٠٪ من سعر النقلة
// ٣١/١٢/٢٠٢٦: الحكم اتنقل لدالة واحدة (paygate.collectCapCheck) — السقف جواها = clientTotalDue
const PG = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok(/function collectCapCheck[\s\S]*?clientTotalDue\(o\)/.test(PG), '٣) السقف = ١٠٠٪ من مستحق العميل');
ok(/if \(!_ccNew\.ok\) throw bad\('العملية '/.test(S), '٤) المنع بقى لما التحصيل يعدي السقف');
ok(/أي مبلغ فوق المستحق محتاج تصحيح أو POD/.test(S), '٥) الرسالة بتقول المبلغ فوق المستحق محتاج تصحيح أو POD');
ok(/if \(!existing && isCl && !o\._pod\) \{/.test(S), '٦) الشرط لسه مربوط بغياب POD بس مش بمنع كامل');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
