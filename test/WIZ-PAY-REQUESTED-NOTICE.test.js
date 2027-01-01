'use strict';
// ============================================================================
// WIZ-PAY-REQUESTED-NOTICE (١ يناير ٢٠٢٧) — الشاشة كانت بتوحي إن اختيار العميل ملزم.
// الفحص: العميل اختار «كامل عند التسليم» والسيرفر حفظ `advance 10%` — السلوك صح (قاعدة محمد:
//   الديزل بتحدد الشروط الملزمة)، بس الشاشة ماكانتش بتقول ده، فالعميل بيفاجأ.
// الإصلاح واجهة بس: نص جنب اختيار الدفع. صفر تغيير في الفلوس وصفر تغيير في السيرفر.
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// النص موجود في فورم العميل (سطر ميعاد الدفع في requestForm)
const lines = app.split('\n');
const at = lines.findIndex((l) => l.includes("fld('pay_terms', 'ميعاد الدفع"));
const line = at < 0 ? '' : lines.slice(at, at + 4).join(' ');   // الحقل وسطر النص اللي بعده
ok(!!line, '١) سطر «ميعاد الدفع» في فورم العميل موجود', !!line);
ok(!!line && line.includes('اختيارك هنا طلب للعرض'), '٢) النص بيقول إن اختياره طلب للعرض', line && line.slice(0, 120));
ok(!!line && line.includes('ديزل بتحدد الشروط الملزمة'), '٣) النص بيقول مين بيحدد الملزم', line && line.slice(0, 120));
ok(!!line && line.includes('بيظهر لك بعد الإرسال'), '٤) النص بيقول الملزم بيظهر امتى', line && line.slice(0, 120));

// ومفيش نص في نفس السطر بيدّعي إن الاختيار ملزم
ok(!/اختيارك\s+(هو\s+)?الملزم|اختيارك ملزم/.test(line || ''), '٥) مفيش جملة بتقول إن اختيار العميل هو الملزم', line && line.slice(0, 160));

// النص مش في فورم الموظفين (payTermsSel المشترك) — عشان مايظهرش لموظف
const shared = app.split('\n').find((l) => l.includes('const payTermsSel'));
ok(!!shared && !shared.includes('اختيارك هنا طلب للعرض'), '٦) النص مش في الحقل المشترك بتاع الموظفين', shared && shared.slice(0, 90));

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
