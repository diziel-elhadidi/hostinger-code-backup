'use strict';
// test/ui-113-pay-reminder-send-path.test.js — UI-113
// العيب: زرار «سجّل إرسال» في تذكيرات السداد كان بيعلّم التذكير «اتبعت» من غير ما يوري
// النص اللي اتولد ولا أي طريق فعلي للعميل (واتساب/كارت)، والتاريخ الافتراضي كان يوم UTC
// (بين ١٢ و٢ فجر القاهرة الشاشة بتفتح على إمبارح).
// المطلوب: النص يتعرض ويتنسخ، رابط واتساب للعميل لو رقمه معروف، وتأكيد صريح قبل تسجيل الإرسال،
// والتاريخ الافتراضي يوم القاهرة.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'payremind.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('async function pagePayReminders(main) {');
const b = SRC.indexOf('// ---------- #/route-index', a);
const page = a > 0 && b > a ? SRC.slice(a, b) : '';
ok(page.length > 500, 'شاشة تذكيرات السداد موجودة', { a, b });

ok(/const date = h\('input', \{ type: 'date', value: todayISO\(\) \}\)/.test(page), 'التاريخ الافتراضي = يوم القاهرة (todayISO) مش يوم UTC');
ok(!/new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/.test(page), 'مفيش يوم UTC في الشاشة');
ok(/body_ar/.test(page), 'النص العربي اللي اتولد بيتعرض');
ok(/dzCopy\(/.test(page), 'النص بيتنسخ بزرار');
ok(/waLink\(/.test(page) && /client_phone/.test(page), 'رابط واتساب للعميل لما رقمه معروف');
ok(/openReminder/.test(page), 'الإرسال بقى من نافذة فيها النص مش بضغطة على السطر');
const iAsk = page.indexOf("'أيوه، اتبعت'"), iPost = page.indexOf("pay-reminders/sent");
ok(iPost > 0 && iAsk > 0, 'زرار التسجيل موجود بعد عرض النص');
ok(page.indexOf("pay-reminders/sent") > page.indexOf('const openReminder'), 'التسجيل جوه نافذة العرض مش في خلية الجدول');
ok(/onclick: \(\) => openReminder\(p\)/.test(page), 'خلية الجدول بتفتح نافذة العرض مش بتسجل إرسال مباشر');

ok(/client_phone/.test(SRV), 'السيرفر بيرجّع رقم العميل مع التذكير (pendingRows)');
ok(/FROM parties/.test(SRV), 'الرقم بيتجاب من parties');

console.log('\nui-113: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
