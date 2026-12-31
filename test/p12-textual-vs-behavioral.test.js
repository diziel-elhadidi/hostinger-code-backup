'use strict';
// p12-textual-vs-behavioral.test.js — بند الشيت TESTS-70PCT-TEXTUAL (P12)
// البند بيقول: ~٧٠٪ من التيستات نصية (regex على الكود) مش سلوكية.
// التيست ده بيقيس النسبة بطريقة واحدة قابلة للتكرار بدل التقدير: أي ملف بيقرا مصدر منتج
// (readFileSync على ../) ومابيستوردش أي موديول منتج = نصي بحت. واللي بيستورد موديول = بيتنفّذ.
// مفيش عتبة عشوائية: التيست بيطبع الأرقام ويتحقق إن التصنيف نفسه سليم (أمثلة مزروعة) وإن المجموع مضبوط.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

const SRC_READ = /readFileSync\(\s*path\.join\(__dirname,\s*'\.\.'/;
const PROD_REQ = /require\(\s*['"]\.\.\//;

// ١) الكلاسيفاير على أمثلة مزروعة
ok(SRC_READ.test("const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');") && !PROD_REQ.test("const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');"), '١) مثال «نصي بحت» بيتصنّف نصي');
const beh = "const L = require('../loadboard'); const r = L.matchTruck(a, b);";
ok(PROD_REQ.test(beh), '٢) مثال «بيستورد موديول» بيتصنّف سلوكي');

// ٢) الأرقام الحقيقية
const files = fs.readdirSync(__dirname).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f) && f !== path.basename(__filename));
let sourceOnly = 0, requiresProd = 0, other = 0;
for (const f of files) {
  let s = ''; try { s = fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { other++; continue; }
  const r = SRC_READ.test(s), c = PROD_REQ.test(s);
  if (r && !c) sourceOnly++; else if (c) requiresProd++; else other++;
}
const pct = Math.round(100 * sourceOnly / files.length);
console.log('   ملفات التيست: ' + files.length + ' — نصي بحت: ' + sourceOnly + ' (' + pct + '%) — بيستورد موديول منتج: ' + requiresProd + ' — لا ده ولا ده: ' + other);
ok(sourceOnly + requiresProd + other === files.length, '٣) التصنيف بيغطي كل الملفات (المجموع = العدد)', { sourceOnly, requiresProd, other, total: files.length });
ok(requiresProd > 0, '٤) فيه تيستات سلوكية فعلًا (' + requiresProd + ' ملف)', requiresProd);
console.log('   ملاحظة للشيت: النسبة المقاسة ' + pct + '% مش ٧٠٪ — الرقم في البند محتاج إعادة اشتقاق بنفس التعريف.');

console.log('\np12-textual-vs-behavioral: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
