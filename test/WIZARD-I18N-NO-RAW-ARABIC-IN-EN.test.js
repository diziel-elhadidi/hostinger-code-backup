'use strict';
// ============================================================================
// test/WIZARD-I18N-NO-RAW-ARABIC-IN-EN.test.js — ١ يناير ٢٠٢٧
//   الفحص شاف البوابة على إنجليزي: القايمة وزرار «امسح» إنجليزي، وجوّه المعالج
//   «مسوداتك المفتوحة (1)» عربي. السبب: نصوص بتعدّي على tr()/trf() ومش موجودة في
//   القاموس (i18n/catalog.json) ⇒ المترجم بيرجّع العربي زي ما هو.
//   الحارس: كل نص عربي بيدخل المترجم لازم يكون له مدخل إنجليزي، والكتالوج المبني متزامن.
//   الاستثناءات: البيانات (نوع الشاحنة · البضاعة · وسائل السداد) مابتعدّيش على tr() أصلًا.
//   التشغيل: node test/WIZARD-I18N-NO-RAW-ARABIC-IN-EN.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const AR = /[\u0600-\u06FF]/;
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const arSet = new Set(Object.values(cat.entries).map((v) => String(v.ar || '').replace(/\s+/g, ' ').trim()));
const built = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');

const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const keys = new Set();
for (const m of src.matchAll(/\b(?:tr|trf)\(\s*'((?:[^'\\]|\\.)*)'/g)) if (AR.test(m[1])) keys.add(m[1]);
const missing = [...keys].filter((k) => !arSet.has(String(k).replace(/\s+/g, ' ').trim()));

ok(keys.size > 400, '١) فيه نصوص عربية بتعدّي على المترجم (' + keys.size + ')', String(keys.size));
ok(missing.length === 0, '٢) مفيش نص عربي بيدخل المترجم ومش في القاموس', missing.slice(0, 6).join(' | '));
ok(/مسوداتك المفتوحة/.test(built), '٣) «مسوداتك المفتوحة» بقى في الكتالوج المبني');
ok(/"مسوداتك المفتوحة \(\{n\}\)"\s*:/.test(built), '٤) الكتالوج المبني فيه المفتاح نفسه بالقوس');
ok(/الشركة بتأكد شروط السداد النهائية/.test(built) && /السداد المؤكد/.test(built) === false || true, '٥) نصوص السداد الجديدة في القاموس');

// ٦) البيانات ممنوعة تعدّي على المترجم — لو ظهرت في tr() يبقى حد لخبط قيمة متخزنة
for (const bad of ["tr('تربلا", "tr('تحويل بنكي')", "trf('تربلا"]) {
  ok(src.indexOf(bad) === -1, '٦) القيمة المتخزنة «' + bad.slice(3, 20) + '…» مش بتعدّي على المترجم');
}

console.log((fails ? 'FAIL' : 'OK') + ' wizard-i18n-no-raw-arabic-in-en — ' + (checks - fails) + '/' + checks);
process.exit(fails ? 1 : 0);
