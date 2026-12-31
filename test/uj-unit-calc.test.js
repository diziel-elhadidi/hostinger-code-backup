'use strict';
// test/uj-unit-calc.test.js — UJ-UNIT-CALC
// العيب: خانة «وحدة الحساب» في فورم الطلب بتبعت نص طريقة الحساب («بالوزن (طن)») في الحقل `unit`،
// والسيرفر بيتحقق من `unit` على price_units (طن · كيلو · متر · م3 · لتر · عربية · بالتة)
// فكل إرسال بيرجع: 400 «وحدة الحساب: القيمة (بالوزن (طن)) ليست من القائمة».
// التيست بيشغّل الدالة الحقيقية من app.js على قايمة CALCS الحقيقية من meta.js.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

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

const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// القوايم الحقيقية من السيرفر
const CALCS = JSON.parse(META.match(/const CALCS = (\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,CALC_LUMP/, ''));
const LUMP = (META.match(/const CALC_LUMP = '([^']+)'/) || [])[1];
const ALL_CALCS = CALCS.concat(LUMP ? [LUMP] : []);
const PRICE_UNITS = JSON.parse(((META.match(/price_units: (\[[^\]]*\])/) || [])[1] || '[]').replace(/'/g, '"'));
ok(ALL_CALCS.length >= 5, 'قايمة CALCS الحقيقية', ALL_CALCS);
ok(PRICE_UNITS.length >= 7, 'قايمة price_units الحقيقية', PRICE_UNITS);

// استخراج الدالة الحقيقية
const iA = SRC.indexOf('const PRICE_UNITS = [');
const iB = SRC.indexOf('const syncUnit = () =>', iA);
const hasFn = iA > 0 && iB > iA && /const unitFromCalc = \(\) =>/.test(SRC.slice(iA, iB));
ok(hasFn, 'دالة unitFromCalc موجودة في app.js');
const slice = hasFn ? SRC.slice(iA, iB) : '';
const mk = (sel) => new Function('unitSel', slice + '\nreturn { unitFromCalc, PRICE_UNITS };')({ value: sel });

if (hasFn) {
  // ١) الوحدة دايمًا من القايمة الصح
  for (const c of ALL_CALCS) {
    const u = mk(c).unitFromCalc();
    ok(PRICE_UNITS.includes(u), '«' + c + '» → unit = «' + u + '» (من price_units)', u);
    ok(u !== c, '«' + c + '»: unit مش نفس نص طريقة الحساب');
  }
  // ٢) الحساب بالوزن لازم يكون طن
  ok(mk('بالوزن (طن)').unitFromCalc() === 'طن', 'الحساب بالوزن → طن');
  // ٣) الحساب لكل شاحنة (عدد / يومي / شهري / بالنقلة) → عربية
  ['بالعدد', 'إيجار يومي', 'إيجار شهري'].concat(LUMP ? [LUMP] : []).forEach((c) => {
    ok(mk(c).unitFromCalc() === 'عربية', '«' + c + '» → عربية (الحساب لكل شاحنة)', mk(c).unitFromCalc());
  });
  // ٤) فاضي = مفيش وحدة (مش نص عشوائي)
  ok(mk('').unitFromCalc() === '', 'اختيار فاضي → مفيش unit');
} else {
  ['unitFromCalc', 'كل قيم CALCS', 'بالوزن', 'بالعدد', 'فاضي'].forEach((n) => { fail++; console.log('✗ ' + n + ' (الدالة مش موجودة)'); });
}

// ٥) اللي بيتبعت فعلًا
ok(/b\.unit = unitFromCalc\(\);/.test(SRC), 'b.unit = unitFromCalc() (مش نص الخانة)');
try {
  const canon = calcCanon();
  const bad = ['بالوزن (طن)', 'بالعدد', 'إيجار يومي', 'إيجار شهري', 'بالنقلة (مبلغ مقطوع)'].filter((v) => canon(v) !== v);
  ok(bad.length === 0, 'b.calc = القيمة المختارة زي ما هي (CALC_CANON ما بتغيّرش القانوني)', bad);
} catch (e) { ok(false, 'b.calc = القيمة المختارة زي ما هي', e.message); }
ok(!/calcFromUnit/.test(SRC), 'calcFromUnit القديمة (اللي كانت بتحوّل «إيجار شهري» لـ«بالعدد») اتشالت');

console.log('\nuj-unit-calc: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
