'use strict';
// test/lists-cargo-kinds-qty-units.test.js — LISTS-CARGO-KINDS-QTY-UNITS-INCOMPLETE
// العيب (٢٨ ديسمبر ٢٠٢٦): قايمة qty_units في i18n.js كانت ناقصة وحدات مستخدمة فعلًا في النظام
// (متر · م3 · لتر · عربية · بالتة موجودة في meta.js price_units ومستخدمة في حساب الكمية والسعر)،
// فالواجهة الإنجليزية كانت بتعرض عربي مخلوط في خانة الوحدة.
// الإصلاح: كل وحدة في price_units لازم يكون لها مدخل في qty_units بكود إنجليزي واسم إنجليزي بحروف لاتينية.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8');
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) نستخرج price_units من meta.js — دي الوحدات اللي النظام بيحسب بيها فعلًا
const m = META.match(/price_units:\s*\[([^\]]+)\]/);
ok(!!m, 'price_units موجودة في meta.js');
const units = m ? m[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : [];
ok(units.length >= 5, 'price_units فيها ٥ وحدات على الأقل (' + units.length + ')', units);

// ٢) نستخرج qty_units من i18n.js
const blk = SRC.match(/qty_units:\s*\{([\s\S]*?)\n  \},/);
ok(!!blk, 'qty_units موجودة في i18n.js');
const body = blk ? blk[1] : '';
const entries = [...body.matchAll(/'([^']+)':\s*\[\s*'([^']+)'\s*,\s*'([^']+)'\s*\]/g)]
  .map(x => ({ ar: x[1], code: x[2], en: x[3] }));
ok(entries.length >= 5, 'qty_units فيها ٥ مداخل على الأقل (' + entries.length + ')');
ok(entries.length === new Set(entries.map(e => e.ar)).size, 'مفيش وحدة مكررة في qty_units');

// ٣) الاختبار الحقيقي: كل وحدة في price_units لها مدخل
const have = new Set(entries.map(e => e.ar));
const missing = units.filter(u => !have.has(u));
ok(missing.length === 0, 'كل وحدة في price_units لها مدخل في qty_units', missing);

// ٤) وكل مدخل بكود واسم إنجليزي لاتيني
const badCode = entries.filter(e => !/^[A-Z0-9]{2,8}$/.test(e.code));
const badEn = entries.filter(e => !/[A-Za-z]/.test(e.en));
ok(badCode.length === 0, 'كل وحدة لها كود إنجليزي ثابت', badCode.map(e => e.ar));
ok(badEn.length === 0, 'كل وحدة لها اسم إنجليزي بحروف لاتينية', badEn.map(e => e.ar));

// ٥) الوحدات اللي البند سماها بالتحديد
for (const u of ['لتر', 'بالتة', 'متر', 'م3', 'عربية']) {
  ok(have.has(u), 'الوحدة «' + u + '» موجودة في qty_units');
}

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
