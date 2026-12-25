'use strict';
// test/11b-ui-077-status-confirm.test.js — UI-077 (دفعة ١١-ب)
// العيب: تغيير حالة النقلة (حتى «ملغاة» أو «تم التسليم») كان بيتنفذ فورًا بإفلات الكارت أو اختيار من القائمة
// من غير أي تأكيد — إفلات غلط = نقلة اتنقلت. السيرفر بيسأل سبب بس في حالات معينة.
// الإصلاح: تأكيد صريح (askConfirm) قبل أي نقل من الكانبان/القائمة، وبيتخطى في إعادة المحاولة بسبب مكتوب.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('  async function move(o, to, extra) {');
const iB = SRC.indexOf('const base = (o) =>', iA);
ok(iA > 0 && iB > iA, 'دالة move موجودة');
const body = iA > 0 ? SRC.slice(iA, iB) : '';

ok(/if \(!extra\) \{/.test(body), 'التأكيد بيحصل في المحاولة الأولى بس');
ok(/await askConfirm\(`تنقل \$\{o\.code\} من «\$\{o\[cfg\.st\]\}» إلى «\$\{to\}»؟`\)/.test(body), 'رسالة التأكيد بتقول النقلة والحالتين');
ok(/if \(!okm\) \{ draw\(\); return; \}/.test(body), 'إلغاء التأكيد بيرجع الكارت لمكانه من غير أي نداء للسيرفر');
const iAsk = body.indexOf('askConfirm'), iApi = body.indexOf('await api(`${key}/');
ok(iAsk > 0 && iApi > iAsk, 'التأكيد قبل نداء السيرفر (مش بعده)');

// نفس المسار مستخدم من الإفلات والقائمة
ok(/ondrop: \(e\) => \{ e\.preventDefault\(\); e\.currentTarget\.classList\.remove\('over'\); const o = rows\.find\(x => x\.code === e\.dataTransfer\.getData\('text\/plain'\)\); if \(o\) move\(o, s\); \}/.test(SRC), 'الإفلات بيمر على move (فبقى عليه تأكيد)');
ok(/onchange: \(e\) => \{ const v = e\.target\.value; e\.target\.value = ''; move\(o, v\); \}/.test(SRC), 'اختيار «نقل إلى…» بيمر على move (فبقى عليه تأكيد)');

console.log('\n11b-ui-077: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
