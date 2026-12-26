// قرارات محمد ٢٦ ديسمبر ٢٠٢٦ (رسالة 268459738): ٢ قفل وثيقة التأمين منع · ٤ سقف ٤٠ طن · ٨ شرائح التصنيف
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l); } };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ٢) رقم وثيقة التأمين: منع
const BOL = src('bol.js');
ok(/policyGateOn\(\) && !String\(_S0\.pi_policy_no/.test(BOL), '٢) البوليصة بتتقفل من غير رقم وثيقة تأمين الناقل');
ok(/بيلغي INS-POLICY-OPTIONAL/.test(BOL), '٢ب) الإلغاء مسجّل في الكود بالرقمين');

// ٤) سقف الحمولة ٤٠ طن + حد النوع الأقل
const M = require(path.join(ROOT, 'meta.js'));
ok(M.MAX_LOAD_CAP_KG === 40000, '٤) السقف العام ٤٠٠٠٠ كجم');
ok(M.MAX_LOAD_CAP_TON === 40, '٤ب) ٤٠ طن');
ok(M.maxLoadKgFor('دينا') === 40000, '٤ج) نوع max_load_kg = null ياخد ٤٠');
ok(M.maxLoadKgFor('ديل') === 5000, '٤د) نوع حده أقل (ديل ٥ طن) ياخد حده');
ok(M.maxLoadKgFor('تريلا لوبد (معدات ثقيلة)') === 30000, '٤هـ) لوبد ٣٠ طن');
ok(M.maxLoadKgFor('نوع مش موجود') === 40000, '٤و) نوع مجهول = السقف العام');

console.log(`\n${pass} ok · ${fail} ✗`);
process.exit(fail ? 1 : 0);
