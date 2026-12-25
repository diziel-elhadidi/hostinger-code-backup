'use strict';
// test/uj-grw-01-growth-money-scope.test.js — UJ-GRW-01 (٢٥ ديسمبر ٢٠٢٦)
// البند: «إعدادات النمو: التبويب بيرمي خطأ money is not defined ومش بيفتح».
// السبب: بلوك النمو في public/adv.js كان بيستخدم money() وهو في IIFE تاني مالوش وصول
// لتعريف money اللي في أول الملف. الإصلاح: تعريف محلي جوه بلوك النمو.
// الاختبار بيتأكد إن كل استخدام لـmoney() جوه ملف adv.js ليه تعريف في نفس البلوك قبله.
const H = require('./_ujops');
H.boot('grw01');
const t = H.harness();

const SRC = H.read('public/adv.js');
const DEF = /const\s+money\s*=/g;
const USE = /\bmoney\s*\(/g;

const idxs = (re) => { const out = []; let m; re.lastIndex = 0; while ((m = re.exec(SRC))) out.push(m.index); return out; };
const defs = idxs(DEF), uses = idxs(USE);

console.log('== فيه تعريف محلي جوه بلوك النمو ==');
t.ok('تعريف money موجود في adv.js', defs.length >= 1, { defs: defs.length });
t.ok('فيه أكتر من تعريف (واحد لكل بلوك) — يعني بلوك النمو معرّف لنفسه', defs.length >= 2, { defs: defs.length });
t.ok('تعريف بلوك النمو معلَّم بالبند', /UJ-GRW-01/.test(SRC) && /money is not defined/.test(SRC));

console.log('== كل استخدام بيتغطّى بتعريف قبله في نفس الـIIFE ==');
const IIFE_END = '})();';
const uncovered = uses.filter((u) => {
  const before = defs.filter((d) => d < u);
  if (!before.length) return true;
  const d = before[before.length - 1];
  return SRC.slice(d, u).includes(IIFE_END);   // قفل البلوك بين التعريف والاستخدام = تعريف بره البلوك
});
t.ok('مفيش أي money() من غير تعريف في نفس البلوك', uncovered.length === 0, uncovered.map((i) => 'pos ' + i + ': ' + SRC.slice(Math.max(0, i - 40), i + 20).replace(/\n/g, ' ')));
t.ok('عدد الاستخدامات اللي اتفحصت', uses.length > 0, { uses: uses.length });

console.log('== الشكل: التعريف بيفرّق بين null ورقم ==');
const body = (SRC.match(/const\s+money\s*=\s*\(v\)\s*=>[^\n]*/) || [''])[0];
t.ok('التعريف بيرجّع شرطة للقيمة الفاضية وبيفورمِت الرقم', /v\s*==\s*null/.test(body) && /toLocaleString/.test(body), body.slice(0, 120));

console.log('== بلوك النمو نفسه (اللي كان بيرمي) ==');
const growth = SRC.indexOf('مركز النمو');
t.ok('بلوك «مركز النمو» موجود', growth > 0);
const firstUseInGrowth = uses.find((u) => u > growth);
const defInGrowth = defs.find((d) => d > growth && d < (firstUseInGrowth == null ? SRC.length : firstUseInGrowth));
t.ok('أول استخدام لـmoney في بلوك النمو ليه تعريف قبله جوه نفس البلوك', defInGrowth != null && firstUseInGrowth != null, { defInGrowth, firstUseInGrowth });

t.done();
