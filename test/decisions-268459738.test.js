// قرارات محمد ٢٦ ديسمبر ٢٠٢٦ (رسالة 268459738): ٢ قفل وثيقة التأمين منع · ٤ سقف ٤٠ طن · ٨ شرائح التصنيف
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l); } };
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ٢) رقم وثيقة التأمين: منع
const BOL = src('bol.js');
ok(!/_INS\.policyGateOn/.test(BOL), '٢) وثيقة التأمين اختيارية — مفيش منع (قرار 268471157 بيلغي 268459738)');
ok(/INS-POLICY-OPTIONAL/.test(BOL), '٢ب) قرار الاختياري لسه في الكود');

// ٤) سقف الحمولة ٤٠ طن + حد النوع الأقل
const M = require(path.join(ROOT, 'meta.js'));
ok(M.MAX_LOAD_CAP_KG === 40000, '٤) السقف العام ٤٠٠٠٠ كجم');
ok(M.MAX_LOAD_CAP_TON === 40, '٤ب) ٤٠ طن');
ok(M.maxLoadKgFor('دينا') === 40000, '٤ج) نوع max_load_kg = null ياخد ٤٠');
ok(M.maxLoadKgFor('ديل') === 5000, '٤د) نوع حده أقل (ديل ٥ طن) ياخد حده');
ok(M.maxLoadKgFor('تريلا لوبد (معدات ثقيلة)') === 30000, '٤هـ) لوبد ٣٠ طن');
ok(M.maxLoadKgFor('نوع مش موجود') === 40000, '٤و) نوع مجهول = السقف العام');

// 8) شرائح التصنيف + SLA + الجزاء
const KA = require(path.join(ROOT, "keyaccounts.js"));
ok(!!KA.KA_DEFAULTS, "8) افتراضيات التصنيف موجودة");
ok(KA.KA_DEFAULTS.criteria.A.min_trips === 15 && KA.KA_DEFAULTS.criteria.B.min_trips === 5 && KA.KA_DEFAULTS.criteria.C.min_trips === 1, "8ب) 3 شرائح بالنقلات 15/5/1");
ok(KA.KA_DEFAULTS.sla.A.resp_hours === 24 && KA.KA_DEFAULTS.sla.A.urgent_hours === 4, "8ج) SLA 24 ساعة عادي و4 عاجل");
ok(KA.KA_DEFAULTS.penalty_pct === 5, "8د) جزاء 5%");
const SRV = src("server.js");
ok(/حمولة أنواع العربيات للمالك فقط/.test(SRV), "4ز) مفاتيح حدود الحمولة للمالك فقط");
console.log(`\n${pass} ok · ${fail} ✗`);
process.exit(fail ? 1 : 0);
