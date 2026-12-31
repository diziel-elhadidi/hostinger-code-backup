'use strict';
// DEF-278 (UJ-RF-4.1) — «شرط إن النقلة مقفولة ماليًا» قبل نقل العربية لوكيل تاني.
// إيه اللي العميل/المالك بيشوفه غلط لو الشرط مش موجود: عربية بتتنقل لوكيل جديد وفيه مستحقات
// مفتوحة للوكيل القديم ⇒ فلوس بتضيع ومحدش مسؤول.
// الكود موجود على برود (linking.js): قرار طلب النقل بيرفض بـ409 لو فيه صافي مستحقات ومفيش مخالصة
// موقّعة من الطرفين. التيست بيقفل الشرط ده ومنع الرجوع الصامت.
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const L = fs.readFileSync(path.join(ROOT, 'linking.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-278 — بوابة المخالصة قبل نقل العربية');

// ١) البوابة موجودة وبترفض بـ409 (مش 400 ومش تمرير صامت)
ok('في رفض صريح عند المستحقات المفتوحة', /مستحقات مفتوحة/.test(L));
ok('الرفض بـ409', /مستحقات مفتوحة \(' \+ amount \+ ' ج\.م\)[\s\S]{0,120}status: 409/.test(L));
ok('الشرط: مبلغ ≠ صفر ومفيش مخالصة بحالة «مخالصة»', /if \(ok && amount !== 0 && \(!signed \|\| signed\.status !== 'مخالصة'\)\)/.test(L));

// ٢) المخالصة لازم تكون على نفس الطلب وموقّعة من الطرفين
ok('المخالصة مربوطة بالطلب والعربية والوكيل', /String\(stl\.truck\) !== String\(r\.truck\) \|\| String\(stl\.agent_party\) !== String\(r\.old_supplier\)/.test(L));
// الشرط مكتوب بالنفي: لو أي توقيع ناقص ⇒ رفض
ok('توقيع الطرفين إجباري', /!sg\.includes\('owner'\) \|\| !sg\.includes\('agent'\)/.test(L));
ok('في توقيع مسجّل باسم كل طرف', /!stl\.owner_signed_by/.test(L) && /agent_signed_by/.test(L));

// ٣) القرار ما بيعملش تحديث جزئي: الجداول بتتحدث في معاملة واحدة
ok('التحديث في معاملة واحدة (tx)', /D\.tx\(\(\) => \{[\s\S]{0,400}UPDATE truck_agent_links/.test(L));
ok('مفيش catch بيبلع فشل التحديث', !/catch[\s\S]{0,40}\{\s*\}\s*\/\/.*supplier_change/.test(L));

// ٤) صافي المستحقات محسوب ومتخزّن مع الطلب (snapshot) — يعني القرار بيقارن رقم مش تخمين
ok('صافي المستحقات بيتخزن مع الطلب', /settle_snapshot/.test(L) && /settle_required/.test(L));

// ٥) طلب النقل نفسه بيسجل المبلغ
ok('طلب النقل بيرجّع settle_required', /settle_required: net\.amount !== 0/.test(L));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
