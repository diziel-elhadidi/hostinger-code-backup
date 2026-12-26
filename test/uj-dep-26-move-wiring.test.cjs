// UJ-DEP-26 — بوابة الديبوزيت قبل التحرك (مرحلة ٥). بوابة بتمنع، مش بتخصم: صفر حركة فلوس تلقائية.
const fs = require('node:fs'); const path = require('node:path');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const PG = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
const SG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const SV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');   // 2026-12-24: المسار التاني لبوابة التحميل

// ١) البوابة نفسها
ok(/const MOVE_KEY = 'move_pay_gate_mode'/.test(PG), 'مفتاح وضع مستقل لبوابة التحرك (move_pay_gate_mode)');
ok(/function moveMode\(\)/.test(PG), 'moveMode موجودة');
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد — عبر main): الافتراضي **block** للبوابتين. ده القرار الحاكم؛
// أمر-٢٦٨ في paygate.js هو اللي بيطبّقه، وقرار warn الأقدم (224344404) اتلغى. القرار ده مرجعه
// كلام محمد نفسه النهاردة، والكود مالمسناهوش — التيست هو اللي كان بيدّعي عكس القرار.
ok(/const MODES = \['warn', 'block', 'off'\];/.test(PG) && /const DEF_MODE = 'block';/.test(PG), 'الوضع الافتراضي block — مفيش تحرك قبل العربون ومفيش تحميل قبل المستحق (قرار محمد ٢٥ ديسمبر)');
// ٢٦ ديسمبر ٢٠٢٦: requiredDeposit اتشالت في DEAD-GUARDS-NEVER-WIRED — كانت نسخة حرفية من requiredMove بصفر نداءات.
// المعنى واحد فالتوجيه على requiredMove (نفس PS.pcts()[0]، مفيش نسبة مكتوبة في الكود).
ok(/function requiredMove\(comp, opCode\)/.test(PG) && /PS\.pcts\(\)\[0\]/.test(PG), 'المستحق قبل التحرك = العربون من جدول السداد (مفيش نسبة مكتوبة في الكود)');
ok(/function checkMove\(opCode, comp\)/.test(PG), 'checkMove موجودة (قراءة بس)');
ok(/function guardMove\(opCode, u, input, comp\)/.test(PG), 'guardMove موجودة');
ok(/e\.code = 'MOVE_PAY_GATE'/.test(PG), 'خطأ البوابة له كود MOVE_PAY_GATE');
ok(/move_pay_gate_warn/.test(PG) && /move_pay_gate_override/.test(PG), 'التحذير والاستثناء بيتسجلوا في التدقيق');
ok(/moneyBoss\(u\)/.test(PG), 'الاستثناء لمسؤول مالي بس');
ok(/why\.length >= 5/.test(PG), 'الاستثناء محتاج سبب مكتوب');
ok(/module\.exports = \{[^}]*guardMove/.test(PG) && /module\.exports = \{[^}]*checkMove/.test(PG), 'الدوال مصدّرة');

// ٢) التوصيل في مسار المرحلة — المسارين (السواق + المكتب)
ok((SG.match(/guardMove\(o\.code, u, b\)/g) || []).length === 2, 'البوابة متوصلة في تسجيل المرحلة ٥ في المسارين', String((SG.match(/guardMove\(o\.code, u, b\)/g) || []).length));
ok((SG.match(/st === NUM\.MOVE_LOAD\)[^\n]{0,140}guardMove/g) || []).length === 2, 'التوصيل مشروط بـNUM.MOVE_LOAD في المسارين');
// 2026-12-24: المسارين مش في نفس الملف — مسار المراحل في stages.js بنداء (o.code, u, b)،
// ومسار تعديل النقلة في server.js بنداء (existing.code, u, input). الاتنين لازم يكونوا موجودين.
ok((SG.match(/require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/g) || []).length === 3, 'بوابة التحميل (٨) متوصلة في التلات مسارات المراحل (stages.js: 228 · 282 · 286)');
ok((SV.match(/require\('\.\/paygate'\)\.guard\(existing\.code, u, input\)/g) || []).length === 1, 'بوابة التحميل (٨) متوصلة في مسار تعديل النقلة');

// ٣) صفر فلوس: مفيش خصم ولا تعديل على الحسابات من البوابة
ok(!/INSERT INTO ledger|UPDATE ledger|INSERT INTO payments|UPDATE payments|UPDATE balance|deduct\(/i.test(PG), 'البوابة مبتكتبش أي قيد أو خصم على الحسابات — بتمنع وخلاص');
ok(/صفر خصم وصفر حركة فلوس/.test(PG), 'القاعدة مكتوبة صريح في الكود: صفر خصم وصفر حركة فلوس تلقائية');
ok(!/D\.update\(/.test(PG), 'البوابة مبتعدلش أي صف في قاعدة البيانات');

// ٤) الحالة تعرض بوابة التحرك
ok(/move_mode: moveMode\(\)/.test(PG), 'شاشة حالة البوابة بتعرض وضع التحرك');
ok(/move_warns_7d/.test(PG) && /move_overrides_7d/.test(PG), 'عدّادات التحذيرات والاستثناءات لبوابة التحرك');
ok(/p\[1\] === 'move-check'/.test(PG), 'راوت فحص بوابة التحرك للمالية');

console.log('\n' + (f ? f + ' ✗' : '0 ✗') + ' — ' + (f ? 'FAIL' : 'ALL OK'));
process.exit(f ? 1 : 0);
