'use strict';
// فحص القاموس المرجعي الواحد: تكامل الملف، وواجهة التشغيل، والحارس.
// التشغيل: node test/i18n-catalog.test.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CAT = path.join(ROOT, 'i18n', 'catalog.json');

let pass = 0;
let fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; return; }
  fail++;
  console.log('NO — ' + name + (extra ? ' :: ' + extra : ''));
}

const cat = JSON.parse(fs.readFileSync(CAT, 'utf8'));
const entries = cat.entries || {};
const ids = Object.keys(entries);

ok(ids.length > 6000, 'القاموس فيه أكتر من ٦٠٠٠ مفتاح', ids.length);

let badAr = 0;
let badEn = 0;
for (const id of ids) {
  const e = entries[id] || {};
  if (!e.ar || !String(e.ar).trim()) badAr++;
  if (e.src !== 'enum' && (!e.en || !String(e.en).trim())) badEn++;
}
ok(badAr === 0, 'كل مفتاح ليه نص عربي', badAr);
ok(badEn === 0, 'كل مفتاح (غير قوائم النظام) ليه نص إنجليزي', badEn);

const idShape = /^(err|ui)\.\d{4,}$|^enum\.[A-Z0-9_]+\.[A-Z0-9_]+$/;
const badShape = ids.filter((id) => !idShape.test(id));
ok(badShape.length === 0, 'شكل المفاتيح ثابت (err.NNNN / ui.NNNN / enum.CAT.CODE)', badShape.slice(0, 5).join(','));

// النص العربي مش مفتاح: مفيش مفتاحين بنفس النص (غير قوائم النظام)
const seen = new Map();
let dupes = 0;
for (const id of ids) {
  const e = entries[id];
  if (!e || e.src === 'enum') continue;
  if (seen.has(e.ar)) dupes++;
  else seen.set(e.ar, id);
}
ok(dupes === 0, 'مفيش نص عربي متكرر بمفتاحين', dupes);

const T = require(path.join(ROOT, 'i18n', 'index.js'));
ok(T.t('err.0001') && T.t('err.0001', 'en'), 't() بترجع عربي وإنجليزي');
ok(T.idOf(T.t('err.0001')) === 'err.0001', 'idOf() بترجع نفس المفتاح من النص العربي');
ok(T.t('nope.9999') === null, 'مفتاح مش موجود بيرجع null');

const ET = require(path.join(ROOT, 'errtext.js'));
ok(ET.en('غير موجود') === 'Not found', 'errtext.en من القاموس', ET.en('غير موجود'));
ok(ET.en('حساب مراجعة للقراءة فقط — ممنوع أي تعديل') === 'Review account — read-only. Changes are not allowed',
  'رسالة من سجل الأخطاء الحقيقي', ET.en('حساب مراجعة للقراءة فقط — ممنوع أي تعديل'));
ok(ET.en('رسالة مش في القاموس خالص') === null, 'رسالة مش في القاموس بترجع null');

// القوالب: رسائل فيها متغيّر
ok(ET.en('مكان التحميل: الكود 7 غير موجود') === 'Loading place: code 7 does not exist',
  'قالب رسالة فيها كود', ET.en('مكان التحميل: الكود 7 غير موجود'));
const cap = ET.en('السقف المالي للمنح ٥٠٠٠ جنيه: القيد ده 6000. الاعتماد فوق السقف لمدير الحسابات أو مدير النظام.');
ok(cap && cap.indexOf('5000 EGP') > -1, 'قالب بأرقام عربية-هندية بيتحول للاتيني', cap);
ok(ET.en('BOL_ROUTE_MISSING') === null, 'كود API خام مش رسالة — مفيش ترجمة له');


// الحارس: مع خط الأساس لازم يعدي
let guardOk = true;
let guardOut = '';
try {
  guardOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-guard.js')], { encoding: 'utf8', timeout: 120000 });
} catch (e) {
  guardOk = false;
  guardOut = String((e.stdout || '') + (e.stderr || ''));
}
ok(guardOk, 'الحارس بيعدي مع خط الأساس', guardOut.slice(0, 300));

// البناء متزامن: مفيش تعديل يدوي في الكتالوج من غير بناء
let buildOk = true;
let buildOut = '';
try {
  buildOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-build.js'), '--check'], { encoding: 'utf8', timeout: 120000 });
} catch (e) {
  buildOk = false;
  buildOut = String((e.stdout || '') + (e.stderr || ''));
}
ok(buildOk, 'i18n/catalog.json و public/i18n-en.js متزامنين مع المصادر', buildOut.slice(0, 300));

console.log('i18n-catalog: ' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
