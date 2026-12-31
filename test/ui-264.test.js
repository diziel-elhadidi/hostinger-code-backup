'use strict';
// test/ui-264.test.js — بند UI-264: إلغاء نافذة كلمة المرور مش فشل حفظ.
//
// العيب القديم: dzReauth كانت بترمي Error('اتلغى: لازم كلمة المرور') زي أي خطأ، فالفورم اللي
// نادى العملية كان بيكتبها أحمر كأن الحفظ فشل — والمستخدم لغى بنفسه.
// الإصلاح: الخطأ بيتعلّم cancelled، وdzSilent(e) بتخلي كل مكان بيعرض رسالة خطأ يسكت على الإلغاء.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الإلغاء بيتعلّم
const dz = /async function dzReauth\(reason, errMsg\) \{([\s\S]*?)\nconst REAUTH_WHY/.exec(APP);
ok(!!dz, 'UI-264: dzReauth موجودة');
const dzBody = dz ? dz[1] : '';
ok(/er\.cancelled = true/.test(dzBody), 'UI-264: الإلغاء بيرمي خطأ معلَّم cancelled');
ok(/if \(!pw\)/.test(dzBody), 'UI-264: الشرط على رجوع null من النافذة');

// ٢) الدالة المساعدة موجودة وسلوكها صح
const helper = /const dzSilent = \(e\) => !!\(e && e\.cancelled\);/.exec(APP);
ok(!!helper, 'UI-264: dzSilent معرّفة');
if (helper) {
  const box = {};
  vm.runInNewContext('out = [f({cancelled:true}), f({}), f(null), f({cancelled:false})]', Object.assign(box, { f: (e) => !!(e && e.cancelled) }));
  const [a, b, c, d] = box.out;
  ok(a === true && b === false && c === false && d === false, 'UI-264: dzSilent بترجع true للإلغاء بس', JSON.stringify(box.out));
}

// ٣) كل مكان بيعرض خطأ بقى بيسكت على الإلغاء
// ٢٠٢٦-١٢-٣١ (DEF-053): الفحص القديم كان بيعدّ شكل واحد بس (`err.textContent = tr(e.message)`) في app.js.
//   المطلوب كل أشكال عرض الخطأ في كل ملفات public — أي `X.textContent = tr(v.message)` أو `toast(tr(v.message))`
//   من غير حماية إلغاء. الحماية المقبولة: dzSilent(v) في app.js، أو (v && v.cancelled) في الملفات اللي مفيهاش dzSilent.
const PUB = path.join(__dirname, '..', 'public');
const pubFiles = fs.readdirSync(PUB).filter((f) => f.endsWith('.js'));
const leftTC = [], leftToast = [];
for (const f of pubFiles) {
  const src = fs.readFileSync(path.join(PUB, f), 'utf8');
  const parked = src.replace(/[A-Za-z_$][\w.$]*\.textContent = (?:dzSilent\(\w+\)|\(\w+ && \w+\.cancelled\)) \? '' : tr\(\w+\.message\)/g, '');
  for (const m of (parked.match(/[A-Za-z_$][\w.$]*\.textContent = tr\(\w+\.message\)/g) || [])) leftTC.push(f + ': ' + m.slice(-40));
  const parked2 = src.replace(/(?:dzSilent\(\w+\)|\(\w+ && \w+\.cancelled\)) \|\| toast\(tr\(\w+\.message\)/g, '');
  for (const m of (parked2.match(/toast\(tr\(\w+\.message\)/g) || [])) leftToast.push(f);
}
ok(leftTC.length === 0, 'DEF-053: مفيش أي textContent = tr(…message) غير محمي في public', JSON.stringify(leftTC.slice(0, 5)) + ' — باقي ' + leftTC.length);
ok(leftToast.length === 0, 'DEF-053: مفيش toast(tr(…message)) غير محمي في public', 'باقي ' + leftToast.length);
const unguardedErr = (APP.match(/err\.textContent = tr\(e\.message\)/g) || []).length;
const unguardedRaw = (APP.match(/err\.textContent = e\.message/g) || []).length;
const unguardedToast = (APP.match(/(?<!dzSilent\(e\) \|\| )toast\(tr\(e\.message\)\)/g) || []).length;
ok(unguardedErr === 0, 'UI-264: مفيش err.textContent = tr(e.message) غير محمي', 'باقي: ' + unguardedErr);
ok(unguardedRaw === 0, 'UI-264: مفيش err.textContent = e.message غير محمي', 'باقي: ' + unguardedRaw);
ok(unguardedToast === 0, 'UI-264: مفيش toast(tr(e.message)) غير محمي', 'باقي: ' + unguardedToast);
const guarded = (APP.match(/dzSilent\(e\) \? '' : tr\(e\.message\)/g) || []).length;
ok(guarded >= 100, 'UI-264: مواضع عرض الخطأ بقت محمية', 'عدد: ' + guarded);

// ٤) زرار «إلغاء» في نافذة كلمة المرور بيرجع null (مش بيرمي)
const ask = /function askPassword\(reason, errMsg\) \{[\s\S]*?\n/.exec(APP);
ok(!!ask && /fin\(null\)/.test(APP.slice(APP.indexOf('function askPassword'), APP.indexOf('async function dzReauth'))), 'UI-264: «إلغاء» بيرجع null');

console.log((fail ? 'FAIL' : 'OK') + ' ui-264 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
