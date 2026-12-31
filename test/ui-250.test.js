'use strict';
// test/ui-250.test.js — بند UI-250: فورم «باقة جديدة» بخانات بلا ليبل، دورة نص حر، وأخطاء toast بس.
//
// العيب القديم: كل الخانات placeholder بس (مفيش label)، والدورة input نص حر (أي قيمة بتتبعت)،
// والأخطاء toast لحظي بيختفي. الإصلاح: ليبل لكل خانة، الدورة select بقيمتين، والخطأ inline في الفورم
// مع تحقق قبل الإرسال.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('const newPkg = () => {');
const end = APP.indexOf('const sub = (pkg) => {');
const body = APP.slice(start, end > start ? end : start + 4000);

ok(start > 0 && end > start, 'UI-250: فورم الباقة موجود');
ok(!/placeholder: 'الدورة \(شهري\/سنوي\)'/.test(body), 'UI-250: الدورة بقت مش نص حر');
ok(/h\('select', \{ class: 'inp' \}, h\('option', \{ value: 'شهري' \}, 'شهري'\), h\('option', \{ value: 'سنوي' \}, 'سنوي'\)\)/.test(body), 'UI-250: الدورة select بقيمتين (شهري/سنوي)');
const labels = body.match(/fld\('/g) || [];
ok(labels.length >= 7, 'UI-250: كل الخانات ليها ليبل', String(labels.length));
['كود الباقة', 'السعر (إلزامي)', 'الدورة', 'الأولوية (١ = الأعلى)'].forEach((t) => ok(body.includes("fld('" + t + "'"), 'UI-250: ليبل «' + t + '»'));
ok(/const err = h\('div', \{ class: 'err', style: 'display:none' \}\)/.test(body), 'UI-250: فيه مكان خطأ inline في الفورم');
ok(/err\.textContent = dzSilent\(e\) \? '' : tr\(e\.message\); err\.style\.display = 'block';/.test(body), 'UI-250: خطأ السيرفر بيظهر في الفورم مش toast بس (وبيسكت على الإلغاء)');
ok(!/catch \(e\) \{ toast\(e\.message, true\); \}/.test(body), 'UI-250: مفيش catch بيرمي الخطأ في toast لوحده');
ok(/if \(!String\(code\.value \|\| ''\)\.trim\(\)\)/.test(body), 'UI-250: تحقق من الكود قبل الإرسال');
ok(/String\(price\.value \|\| ''\)\.trim\(\) === '' \|\| !\(Number\(price\.value\) >= 0\)/.test(body), 'UI-250: تحقق من السعر قبل الإرسال');

console.log((fail ? 'FAIL' : 'OK') + ' ui-250 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
