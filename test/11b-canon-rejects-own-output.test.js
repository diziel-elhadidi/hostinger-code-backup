'use strict';
// test/11b-canon-rejects-own-output.test.js — CANON-REJECTS-OWN-OUTPUT (دفعة ١١-ب) — حارس انحدار
// العيب الأصلي: PD.canon بتحوّل المفردات القديمة لقيمة القايمة، والفاليديتور كان بيرفضها لأن قايمة الحقل
// كانت المفردات القديمة. الكود الحالي سليم (UJ-POLDELIV-VOCAB) — التيست ده بيثبت إن ناتج canon دايمًا مقبول.
const fs = require('node:fs'), path = require('node:path');
const PD = require('../poldeliv');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(PD.VALUES.length === 3, 'تلات قيم للبوليصة');
for (const v of PD.VALUES) ok(PD.canon(v) === v, 'قيمة القايمة بتعدي زي ما هي: ' + v);
for (const [old, nowV] of Object.entries(PD.LEGACY)) {
  const c = PD.canon(old);
  ok(c === nowV, 'المفردة القديمة «' + old + '» بتتحول لـ«' + nowV + '»', c);
  ok(PD.VALUES.includes(c), 'وناتج التحويل مقبول في القايمة (مش بيترفض)', c);
}
ok(PD.canon('أي كلام') === null && PD.canon('') === null, 'القيم الغريبة والفاضي مرفوضين');

// الفاليديتور بيقرا القايمة من نفس المصدر
ok(/F\('unload_papers'[^;]{0,200}opts:require\('\.\/poldeliv'\)\.VALUES/.test(META), 'حقل unload_papers في meta قايمته من poldeliv.VALUES');
ok(!/unload_papers'[^;]{0,200}opts:\s*\['أوراق ورقية'/.test(META), 'مفيش قايمة مفردات قديمة محروقة في الحقل');

console.log('\n11b-canon: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
