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
// WIZ-CALC-CANON (٣١ ديسمبر ٢٠٢٦): التيست كان بيقيس **سطر** `b.calc = String(unitSel.value||'')`.
// الكود بقى يبعت القيمة بعد CALC_CANON (قرار WIZ-CALC-CANON) — فالفحص بقى سلوكي على الدالة الحقيقية:
// كل قيمة من القايمة لازم ترجع زي ما هي (يعني اللي المستخدم اختاره هو اللي بيتبعت).
function calcCanon() {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const i = src.indexOf('const CALC_CANON = (v) => {');
  if (i < 0) throw new Error('CALC_CANON مش موجودة');
  let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { const c = src[k]; if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { j = k; break; } } }
  const body = src.slice(i, j + 1) + '; CALC_CANON;';
  return vm.runInNewContext(body, { String, RegExp, Array, Math, JSON });
}


ok(!/calcFromUnit/.test(SRC), 'calcFromUnit القديمة (اللي كانت بتحوّل شهري/بالنقلة لبالعدد) مش موجودة');
try {
  const canon = calcCanon();
  const bad = ALL.filter((v) => canon(v) !== v);
  ok(bad.length === 0, 'calc بيتبعت زي ما اختاره المستخدم (CALC_CANON ما بتغيّرش أي قيمة من القايمة)', bad);
  ok(canon('') === '', 'والفاضي بيفضل فاضي');
  ok(canon('شحنة سيارة') === 'بالنقلة (مبلغ مقطوع)', 'والصيغة القديمة بتتوحّد للقانوني (مش بتتبعث خام)', canon('شحنة سيارة'));
} catch (e) { ok(false, 'calc بيتبعت زي ما اختاره المستخدم', e.message); }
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
