'use strict';
// ============================================================================
// بند ٤١٩ — صفحة الطلب: خانة الشروط الخاصة + طباعتها على عرض السعر والبوليصة
//
// الموجود قبل الشغل: الخانة في نموذج الطلب (public/app.js) + طباعتها على البوليصة (bol.js).
// الناقص: عرض السعر المطبوع (private/snt-quote.html — الـ٤ صفحات A4) كان مش بياخد الشروط
// الخاصة خالص، فكانت بتتكتب على الطلب وتضيع من العرض اللي بيتبعت للعميل.
//
// الاختبار بيشغّل ريندر عرض السعر فعليًا (بـ DOM مزيّف) ويتأكد إن الشروط بتظهر لما تكون
// موجودة، وبتغيب (hidden) لما تكون فاضية، وإن النص بيتعمله escape.
//   node test/419-special-terms.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BOL = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const QH = fs.readFileSync(path.join(ROOT, 'private', 'snt-quote.html'), 'utf8');

// ---------- ١) خانة الطلب: الحقل موجود وبيتبعت مع الطلب ----------
ok(/شروط خاصة على الطلب/.test(APP), 'خانة «شروط خاصة على الطلب» موجودة في نموذج الطلب');
ok(/b\.special_terms = st\.slice\(0, 300\)/.test(APP), 'قيمة الخانة بتتبعت مع الطلب (special_terms)');
ok(/'special_terms'/.test(fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8')), 'السيرفر بيخزّن special_terms على الطلب');

// ---------- ٢) عرض السعر: البيانات بقت بتوصّل الشروط للصفحة المطبوعة ----------
const iS = APP.indexOf('function sntQuote(f)');
ok(iS > 0, 'دالة عرض السعر (sntQuote) موجودة');
const snt = APP.slice(iS, APP.indexOf('\n}', iS) + 2);
ok(/special: String\(f\.special_terms \|\| ''\)\.trim\(\)/.test(snt), 'عرض السعر بياخد الشروط الخاصة من العرض');

// ---------- ٣) البوليصة: الشروط في السنابشوت وفي الطباعة ----------
ok(/special_terms: String\(trip\.special_terms \|\| ''\)\.trim\(\)/.test(BOL), 'البوليصة بتاخد الشروط الخاصة في السنابشوت');
ok(/\$\{s\.special_terms \?/.test(BOL), 'البوليصة بتطبع سطر الشروط الخاصة');

// ---------- ٤) الريندر الفعلي لعرض السعر (DOM مزيّف) ----------
const m = QH.match(/<script>([\s\S]*?)<\/script>/);
ok(!!m, 'سكربت عرض السعر اتقرا من الصفحة');
ok(/<div class="note" id="q-special" hidden><\/div>/.test(QH), 'حاوية الشروط الخاصة موجودة في الصفحة (مخفية افتراضيًا)');

const els = new Map();
const mkEl = (id) => ({ id: id || '', textContent: '', innerHTML: '', hidden: false, style: {}, dataset: {}, children: [],
  setAttribute() {}, getAttribute() { return null; }, appendChild(c) { this.children.push(c); return c; },
  replaceChildren() {}, querySelector() { return null; }, querySelectorAll() { return []; },
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } });
const document = {
  getElementById(id) { if (!els.has(id)) els.set(id, mkEl(id)); return els.get(id); },
  querySelector() { return mkEl('note'); },
  querySelectorAll() { return []; },
  createElement(tag) { return mkEl(tag); }
};
const ctx = { document, localStorage: { getItem() { return null; }, setItem() {} }, location: { search: '' }, window: { print() {} }, setTimeout, console, JSON, Array, String, Number, Math };
vm.createContext(ctx);
let ran = true;
try { vm.runInContext(m[1], ctx); } catch (e) { ran = false; ok(false, 'السكربت اشتغل من غير أخطاء', e.message); }
ok(ran, 'سكربت عرض السعر اشتغل');
ok(typeof ctx.renderQuote === 'function', 'دالة الريندر متاحة');

if (typeof ctx.renderQuote === 'function') {
  ctx.renderQuote({ code: 'SNT-Q-TEST', special: 'ممنوع التفريغ بعد ٦ مساءً — والتأمين على العميل' });
  const sp = els.get('q-special');
  ok(sp && sp.hidden === false, 'الشروط موجودة → الحاوية ظاهرة');
  ok(sp && /شروط خاصة على الطلب/.test(sp.innerHTML), 'العنوان مطبوع على عرض السعر');
  ok(sp && /ممنوع التفريغ بعد ٦ مساءً/.test(sp.innerHTML), 'نص الشروط مطبوع زي ما اتكتب');

  ctx.renderQuote({ code: 'SNT-Q-TEST', special: '   ' });
  ok(els.get('q-special').hidden === true, 'شروط فاضية (مسافات) → مفيش سطر مطبوع');
  ok(els.get('q-special').textContent === '', 'مفيش بقايا نص قديم');

  ctx.renderQuote({ code: 'SNT-Q-TEST', special: 'شرط <خطر> & خاص' });
  const html = els.get('q-special').innerHTML;
  ok(html.indexOf('<خطر>') < 0 && html.indexOf('&lt;خطر&gt;') >= 0, 'النص بيتعمله escape قبل الطباعة', html.slice(0, 80));
}

console.log(fails ? '\nFAILED 419 — ' + fails + ' فحص' : '\nOK 419 — كل الفحوصات نجحت');
process.exit(fails ? 1 : 0);
