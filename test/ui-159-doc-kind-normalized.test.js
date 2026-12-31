'use strict';
// UI-159: نوع المستند بقى نوع قياسي («رخصه» = «رخصة» = «ترخيص») ومحتاج تاريخ انتهاء زي أنواع البوابة.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
let N; try { N = require(path.join(__dirname, '..', 'docnorm.js')); } catch (e) { N = { canon: () => null, expiryRequired: () => false, normAr: (x) => x, T: {} }; }
t(!!fs.existsSync(path.join(__dirname, '..', 'docnorm.js')), 'وحدة توحيد أنواع المستندات موجودة (docnorm.js)');
const docs = fs.readFileSync(path.join(__dirname, '..', 'docs.js'), 'utf8');
console.log('UI-159 — نوع المستند القياسي');
t(N.canon('رخصه') === N.T.VEH, '«رخصه» بتتحول لترخيص');
t(N.canon('رخصة') === N.T.VEH, '«رخصة» بتتحول لترخيص');
t(N.canon('رخصه قياده') === N.T.DL, '«رخصه قياده» بتتحول لرخصة قيادة (مش ترخيص عربية)');
t(N.canon('رخصة قيادة') === N.T.DL, '«رخصة قيادة» صح');
t(N.canon('بطاقه') === N.T.ID && N.canon('تامين') === N.T.INS, 'البطاقة والتأمين كمان');
t(N.canon('كلام مش نوع') === null, 'النص اللي مش نوع معروف بيرجع null (مايتحسبش غلط)');
t(N.expiryRequired('رخصة') === true && N.expiryRequired('إثبات تسليم') === false, 'تاريخ الانتهاء مطلوب للرخصة/التأمين/البطاقة، ومش مطلوب للإثبات');
t(/require\('\.\/docnorm'\)/.test(docs), 'docs.js بيستخدم التوحيد في تحديد النوع');
t(/canon\(a\.kind, a\.note, a\.name\) === require\('\.\/docnorm'\)\.T\.DL/.test(docs), 'رخصة القيادة بتتطابق بالتوحيد مش بالنص الحرفي');
t(/canon\(a\.kind, a\.note, a\.name\) === require\('\.\/docnorm'\)\.T\.VEH/.test(docs), 'ترخيص العربية بتتطابق بالتوحيد');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
