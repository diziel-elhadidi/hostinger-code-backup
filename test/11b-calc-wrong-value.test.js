'use strict';
// test/11b-calc-wrong-value.test.js — CALC-WRONG-VALUE (دفعة ١١-ب) — حارس انحدار
// العيب الأصلي: «إيجار شهري» و«بالنقلة» كانوا بيتحفظوا «بالعدد» (calcFromUnit القديمة) — عيب صامت في بيانات فلوس.
// الكود الحالي سليم (UJ-UNIT-CALC)، والتيست ده بيثبت السلوك الصح باسم البند عشان لو رجع تبان.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const CALCS = JSON.parse(META.match(/const CALCS = (\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,CALC_LUMP/, ''));
const LUMP = (META.match(/const CALC_LUMP = '([^']+)'/) || [])[1];
const ALL = CALCS.concat(LUMP ? [LUMP] : []);

ok(!/calcFromUnit/.test(SRC), 'calcFromUnit القديمة (اللي كانت بتحوّل شهري/بالنقلة لبالعدد) مش موجودة');
// ٣١ ديسمبر ٢٠٢٦: القيمة بقت canonical (WIZ-CALC-CANON) — CALC_CANON(unitSel.value) — مش نص الخانة الخام.
// الفحص بقى: الشاشة بتبعت اختيار المستخدم عبر CALC_CANON، ومخرجات CALC_CANON كلها من قايمة السيرفر.
ok(/b\.calc = CALC_CANON\(unitSel\.value\)/.test(SRC), 'calc بيتبعت من اختيار المستخدم عبر CALC_CANON');
const _canon = (SRC.match(/const CALC_CANON = \(v\) => \{([\s\S]{0,1200}?)\n  \};/) || [])[1] || '';
const _outs = [..._canon.matchAll(/return "([^"]+)"/g)].map((m) => m[1]);
ok(_outs.length > 0 && _outs.every((x) => ALL.includes(x)), 'مخرجات CALC_CANON كلها من قايمة السيرفر', _outs.filter((x) => !ALL.includes(x)));
ok(/b\.unit = unitFromCalc\(\);/.test(SRC), 'unit بيتشتق من القايمة الصح');

const iA = SRC.indexOf('const PRICE_UNITS = [');
const iB = SRC.indexOf('const syncUnit = () =>', iA);
const fn = new Function('unitSel', SRC.slice(iA, iB) + '\nreturn { unitFromCalc, PRICE_UNITS };')({ value: '' });
for (const c of ALL) {
  const u = new Function('unitSel', SRC.slice(iA, iB) + '\nreturn unitFromCalc;')({ value: c })();
  ok(u !== c, '«' + c + '»: الوحدة مش نص طريقة الحساب', u);
  ok(fn.PRICE_UNITS.includes(u), '«' + c + '»: الوحدة من price_units', u);
}
ok(new Function('unitSel', SRC.slice(iA, iB) + '\nreturn unitFromCalc;')({ value: 'إيجار شهري' })() === 'عربية', '«إيجار شهري» → عربية (مش «بالعدد»)');
ok(new Function('unitSel', SRC.slice(iA, iB) + '\nreturn unitFromCalc;')({ value: LUMP })() === 'عربية', '«بالنقلة (مبلغ مقطوع)» → عربية (مش «بالعدد»)');

console.log('\n11b-calc-wrong-value: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
