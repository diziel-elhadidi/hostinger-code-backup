'use strict';
// WB-06 — قاعدة «مفيش مكالمة تليفون» (بند الشيت WB-06 · ٣٩١٢)
// القاعدة (قرار main ٢٨ ديسمبر): مفيش أي رابط مكالمة في الدوك — لا tel: ولا بناء tel: من متغير.
// التواصل واتساب أو من داخل المحادثة. الاستثناء الوحيد الموثّق: رقم جهة/عميل في شاشة الأماكن (UI-247).
// الفحص ده بيتأكد من تلات حاجات كانوا فاشلين في الشيت: (١) مفيش tel: بره الاستثناء الموثّق،
//   (٢) قايمة استثناءات الأرقام مفيهاش مدخل مش مستعمل، (٣) شاشة SOS بتعرض رقم السواق كنص مش رابط.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const LINES = APP.split('\n');

// ١) كل tel: لازم يكون عليه تعليق مؤرخ بيوثّق الاستثناء (UI-247 لرقم جهة/عميل)
const telLines = LINES.map((l, i) => ({ n: i + 1, l })).filter((x) => /tel:/.test(x.l) && !/^\s*\/\//.test(x.l));
ok(telLines.length > 0 ? telLines.every((x) => {
  const around = LINES.slice(Math.max(0, x.n - 4), x.n).join('\n');
  return /UI-247/.test(around) || /جهة|عميل/.test(around);
}) : true, 'كل tel: في الكود عليه توثيق استثناء (UI-247 · رقم جهة/عميل)', JSON.stringify(telLines.map((x) => x.n)));

// ٢) مفيش tel: مبني من رقم الشركة أو رقم SOS
const badVars = /tel:\s*'?\s*\+\s*(S\.(emergency_whatsapp|company_phone|sos_phone)|[A-Za-z_$][\w$]*\.sos)/;
ok(!badVars.test(APP), 'مفيش رابط مكالمة مبني من رقم الشركة أو SOS', (APP.match(badVars) || [])[0]);

// ٣) شاشة SOS: الرقم كنص، مش رابط
const sosIdx = APP.indexOf('SOS');
ok(sosIdx >= 0, 'شاشة SOS موجودة في الكود');
const sosBlock = sosIdx >= 0 ? APP.slice(sosIdx, sosIdx + 4000) : '';
ok(!/tel:/.test(sosBlock), 'شاشة SOS مفيهاش رابط مكالمة', (sosBlock.match(/tel:[^\n]{0,60}/) || [])[0]);

// ٤) قايمة استثناءات الأرقام: كل مدخل مستعمل فعلًا
const exFile = path.join(ROOT, 'telguard.js');
if (fs.existsSync(exFile)) {
  const EX = fs.readFileSync(exFile, 'utf8');
  const entries = [...EX.matchAll(/'([a-z_]{3,40})'/g)].map((m) => m[1]).filter((k) => k !== 'use strict');
  const unused = entries.filter((k) => !new RegExp('[.\\[\'"]' + k + '[\'"]?').test(APP) && (EX.split(k).length - 1) < 2);
  ok(unused.length === 0, 'قايمة استثناءات الأرقام مفيهاش مدخل مش مستعمل', JSON.stringify(unused));
} else {
  ok(true, 'مفيش قايمة استثناءات أرقام منفصلة — الشرط مش منطبق');
}

console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
