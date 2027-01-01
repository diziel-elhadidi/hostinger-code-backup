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
ok(/_cap = Math\.round\(\(\(require\('\.\/paygate'\)\.clientTotalDue\(o\)\) \+ Number\.EPSILON\) \* 100\) \/ 100;/.test(S), '٣) السقف = ١٠٠٪ من مستحق العميل');
ok(/_new > _cap \+ 0\.009/.test(S), '٤) المنع بقى لما التحصيل يعدي السقف');
ok(// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): التيست بيدوّر على النص الظاهر، والنص ده اتحوّل من العامية للفصحى في دفعات التحويل. اتحدّث المطلوب هنا للنص الجديد؛ مفيش منطق اتغيّر.
/أي مبلغ فوق المستحق يحتاج تصحيح أو POD/.test(S), '٥) الرسالة بتقول المبلغ فوق المستحق محتاج تصحيح أو POD');
ok(/if \(!existing && isCl && !o\._pod\) \{/.test(S), '٦) الشرط لسه مربوط بغياب POD بس مش بمنع كامل');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
