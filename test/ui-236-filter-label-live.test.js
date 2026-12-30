'use strict';
// test/ui-236-filter-label-live.test.js — UI-236
// العيب: خانة الفلتر في الجداول كانت بتطبّق على onchange (لازم Enter أو تسيب الخانة) بينما البحث العام
// بيطبّق وانت بتكتب — سلوكين مختلفين في نفس الجدول — والخانة ليبلها placeholder «بحث» بس.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const a = SRC.indexOf('function searchField(');
const b = SRC.indexOf('async function pagePriceLog(', a);
const fn = a > 0 && b > a ? SRC.slice(a, b) : '';
ok(fn.length > 200, 'دالة خانة البحث المشتركة موجودة', fn.length);

// السلوك: تطبيق وانت بتكتب (oninput) مش onchange
ok(/oninput:/.test(fn), 'التطبيق وانت بتكتب (oninput) مش بعد ما تسيب الخانة');
ok(!/onchange:/.test(fn), 'مفيش onchange في خانة البحث');
ok(/clearTimeout\(inp\._t\)/.test(fn) && /setTimeout\(/.test(fn), 'التطبيق مؤجّل (debounce) فمش بيضرب السيرفر مع كل حرف');
ok(/document\.querySelector\('input\[data-sf="/.test(fn), 'التركيز بيرجع للخانة بعد الرسم من جديد');

// الليبل: ظاهر ومقروء، مش placeholder بس
ok(/h\('label', \{ class: 'dz-searchf'/.test(fn), 'الخانة جوه label ظاهر');
ok(/'aria-label': label/.test(fn), 'الخانة لها aria-label من نفس الليبل');
ok(/'data-sf': key/.test(fn), 'كل خانة لها معرّف لرجوع التركيز');

// الخانات القديمة بقت كلها على الدالة المشتركة
ok(!/type: 'search'[^}]*onchange:/.test(SRC), 'مفيش خانة بحث فاضلة بتطبق على onchange');
const uses = (SRC.match(/searchField\(\{/g) || []).length;
ok(uses >= 5, 'كل خانات البحث بقت على نفس السلوك', uses);
for (const p of ['بحث بالخط أو الطرف أو البضاعة أو كود الطلب…', 'بحث باسم العميل أو رقم العرض أو الخط…', 'بحث بالاسم أو الكود…', 'بحث بالحساب أو الطرف أو كود الرحلة أو البيان…']) {
  ok(SRC.indexOf("h('input', { type: 'search', placeholder: '" + p) === -1, 'الخانة القديمة اتشالت: ' + p.slice(0, 22) + '…');
}
for (const l of ['بحث في سجل الأسعار', 'بحث في عروض الأسعار', 'بحث في التقييم', 'بحث في اليومية', 'بحث في الجدول']) {
  ok(SRC.indexOf("label: '" + l + "'") > -1, 'ليبل ظاهر: «' + l + '»');
}

// السلوك الأصلي محفوظ: كل خانة لسه بتحدّث ui.q وبتعيد الرسم
ok((SRC.match(/onInput: \(v\) => \{ ui\.q = v/g) || []).length >= 5, 'كل خانة لسه بتحدّث ui.q');
ok(/ui\.q = v\.trim\(\); route\(\);/.test(SRC) && /ui\.q = v; draw\(\);/.test(SRC), 'كل شاشة لسه بتعيد الرسم/النداء زي الأول');

console.log('\nui-236: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
