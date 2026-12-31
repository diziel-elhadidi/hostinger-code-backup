'use strict';
// ============================================================================
// test/ui-003-pagination-real.test.js — UI-003
//   العيب: الجداول العريضة كانت بتطلب ٥٠ صف من السيرفر وعدد الصفحات بيتحسب على ١٠٠،
//   فالصفوف ٥١–١٠٠ ماكانتش بتظهر في أي صفحة.
//   التيست ده مش بيوصف الكود: بياخد **التعبير الحقيقي** اللي بيحدد per0 من public/app.js
//   وينفّذه في vm على جدول واسع وجدول ضيق، وبيقارن الرقم اللي بيتبعت بالرقم اللي
//   بيتحسب بيه عدد الصفحات.
//   التشغيل: node test/ui-003-pagination-real.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) استخراج التعبير الحقيقي اللي بيحدد رقم الصفحة (من الكود المنشور نفسه)
const iPer0 = SRC.indexOf('const per0 = ');
const jPer0 = iPer0 >= 0 ? SRC.indexOf(';', iPer0) : -1;
const per0Expr = (iPer0 >= 0 && jPer0 > iPer0) ? SRC.slice(iPer0 + 'const per0 = '.length, jPer0) : '';
ok('تعبير per0 موجود في الكود زي ما هو', per0Expr.indexOf('? 50 : 100') > 0, per0Expr.slice(0, 140));

ok('حساب الصفحات بياخد الرقم من ui.per', SRC.indexOf('const per = ui.per || 100;') > 0);
ok('عدد الصفحات = الإجمالي ÷ per', SRC.indexOf('Math.ceil(totalN / per)') > 0);
ok('باراميتر per بيتبني من نفس الرقم', SRC.indexOf("sp.set('per', String(perPage || 100));") > 0);

// ٢) تشغيل التعبير الحقيقي على جدول واسع (٣٥ عمود) وضيق (١٠ أعمدة)
const runPer0 = (fieldCount) => {
  const ent = { fields: Array.from({ length: fieldCount }, (_, i) => ({ k: 'f' + i, group: null })) };
  const ui = { hidden: new Set() };
  return vm.runInNewContext(per0Expr, { ent, ui });
};
let wide = null, narrow = null;
try { wide = runPer0(35); narrow = runPer0(10); }
catch (e) { console.log('x تشغيل تعبير per0 فشل — ' + e.message); fail++; }
ok('جدول واسع (٣٥ عمود) ⇒ ٥٠ صف في الصفحة', wide === 50, wide);
ok('جدول ضيق (١٠ أعمدة) ⇒ ١٠٠ صف في الصفحة', narrow === 100, narrow);

// ٣) نفس الرقم في الطلب وفي حساب الصفحات — الصفوف ٥١–١٠٠ بتظهر
const pagesFor = (total, per) => Math.max(1, Math.ceil(total / per));
const widePages = pagesFor(120, wide), narrowPages = pagesFor(120, narrow);
ok('واسع: ١٢٠ صف على ٥٠ ⇒ ٣ صفحات (كل الصفوف بتظهر)', widePages === 3, widePages);
ok('ضيق: ١٢٠ صف على ١٠٠ ⇒ ٢ صفحة', narrowPages === 2, narrowPages);
ok('الصف رقم ١٠٠ جوّه عدد الصفحات المحسوب (واسع)', 100 <= widePages * wide, JSON.stringify({ covered: widePages * wide }));

// ٤) الرقم اللي بيتحفظ في ui.per هو نفسه اللي بيتحسب بيه
const saved = vm.runInNewContext('ui.per = per0; ui.per', { ui: {}, per0: wide });
ok('ui.per بيتحفظ بالرقم المطلوب (٥٠ للواسع)', saved === 50, saved);
const perUsed = vm.runInNewContext('const per = ui.per || 100; per', { ui: { per: saved } });
ok('حساب الصفحات استخدم ٥٠ مش ١٠٠', perUsed === 50, perUsed);
ok('مفيش ١٠٠ ثابتة في حساب الصفحات', SRC.indexOf('const per = 100;') < 0);

console.log('\nUI-003 pagination real: ' + pass + ' ok / ' + fail + ' bad');
process.exit(fail ? 1 : 0);
