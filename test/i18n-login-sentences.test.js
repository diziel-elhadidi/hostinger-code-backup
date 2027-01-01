'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «شاشة الدخول» (trail_space)
//
// المشكلة: «الرمز صالح — باقي » + ٤٥ + « ثانية» بتتعرض عربي مقطّع، وبالإنجليزي
// بتفضل عربي لأن الترجمة بتدور على الجملة كاملة. الحل: قالب واحد بمتغيّر
// (trf) بيتترجم كامل وبعدها القيمة بتتحقن.
//
// التيست بيشتغل على دالة trf نفسها (سلوك الاستبدال) + على عقد القاموس
// (قالب عربي/إنجليزي بنفس المتغيّر)، مش على وجود نص في الملف.
//   node test/i18n-login-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));

// ---- ١) سلوك trf: بيستبدل المتغيّر ويسيب القالب سليم ----
const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
ok(!!m, 'دالة trf موجودة في public/app.js');
let trf = null;
if (m) {
  // بنشغّل الدالة الحقيقية من الملف مع قاموس إنجليزي مصغّر — سلوكها، مش نصها
  const EN = { 'الرمز صالح — باقي {n} ثانية': 'Code valid — {n}s left', 'الرقم {n}': 'Digit {n}' };
  const trStub = (s) => (EN[s] === undefined ? s : EN[s]);
  trf = new Function('tr', m[0] + '\nreturn trf;')(trStub);
}
if (trf) {
  ok(trf('الرمز صالح — باقي {n} ثانية', { n: 45 }) === 'Code valid — 45s left', 'إنجليزي: القالب بيتترجم كامل والقيمة بتتحقن', trf('الرمز صالح — باقي {n} ثانية', { n: 45 }));
  ok(trf('الرقم {n}', { n: 3 }) === 'Digit 3', 'إنجليزي: aria-label بيتترجم كامل', trf('الرقم {n}', { n: 3 }));
  const trAr = (s) => s;
  const trfAr = new Function('tr', m[0] + '\nreturn trf;')(trAr);
  ok(trfAr('الرمز صالح — باقي {n} ثانية', { n: 7 }) === 'الرمز صالح — باقي 7 ثانية', 'عربي: نفس القالب بيرجّع الجملة كاملة', trfAr('الرمز صالح — باقي {n} ثانية', { n: 7 }));
  ok(trfAr('الرقم {n}', {}) === 'الرقم {n}', 'متغيّر ناقص بيسيب الشكل {n} بدل ما يطبع undefined', trfAr('الرقم {n}', {}));
} else { checks += 4; fails += 4; }

// ---- ٢) عقد القاموس: كل قالب عربي له إنجليزي بنفس المتغيّرات ----
const byAr = new Map();
for (const [id, v] of Object.entries(CAT.entries)) if (v && v.ar) byAr.set(v.ar, { id, ...v });
for (const tpl of ['الرمز صالح — باقي {n} ثانية', 'الرقم {n}']) {
  const e = byAr.get(tpl);
  ok(!!e, 'القالب في القاموس: ' + tpl);
  if (e) {
    const vars = (t) => (String(t).match(/\{\w+\}/g) || []).join(',');
    ok(!!e.en && vars(e.en) === vars(tpl), 'القالب الإنجليزي بنفس المتغيّرات: ' + tpl + ' → ' + e.en, vars(e.en || ''));
  } else { checks++; fails++; }
}

// ---- ٣) الكود مبقاش بيلزق النص ----
ok(APP.indexOf("'الرمز صالح — باقي ' +") === -1, 'شاشة الدخول: مفيش لزق «الرمز صالح — باقي » + رقم');
ok(APP.indexOf("'الرقم ' + (i + 1)") === -1, 'شاشة الدخول: مفيش لزق «الرقم » + ترتيب الخانة');
ok(/trf\('الرمز صالح — باقي \{n\} ثانية'/.test(APP), 'شاشة الدخول: عدّاد الرمز بيستخدم القالب الكامل');
ok(/trf\('الرقم \{n\}'/.test(APP), 'شاشة الدخول: aria-label بيستخدم القالب الكامل');

// ---- ٤) المخرج المولّد متزامن مع القاموس ----
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
ok(ENJS.indexOf('Code valid') > -1, 'public/i18n-en.js فيه الترجمة الإنجليزية الجديدة (مولّد من القاموس)');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
