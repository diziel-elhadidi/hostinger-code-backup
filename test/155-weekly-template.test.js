'use strict';
// ============================================================================
// بند ١٥٥ — مخرج ٣: قالب التقرير الأسبوعي ومؤشرات الأداء (S25)
//
// تبويب «التقرير الأسبوعي» كان موجود في مركز النمو (public/adv.js) وبيجيب أرقام
// الأسبوع من الشاشات، بس مفيش قالب مكتوب معتمد للمؤشرات: كل مؤشر بتعريفه ومصدره
// ومين مسؤول عنه. الاختبار بيحمّل adv.js بمحيط مزيّف ويقرا القالب كبيانات.
//   node test/155-weekly-template.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'adv.js'), 'utf8');

// محيط مزيّف: adv.js بيتحمّل قبل app.js وبيستخدم دوال الواجهة وقت التنفيذ بس
const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids });
const ctx = {
  h, api: async () => ({}), S: { meta: { user: { role: 'admin', manager: true, finance: true }, settings: {} } },
  modal() {}, closeModal() {}, toast() {}, icon: () => ({ tag: 'i' }), fail() {},
  document: { createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }), querySelector: () => null, querySelectorAll: () => [], body: { append() {} } },
  navigator: { clipboard: { writeText: async () => {} } }, window: {}, location: { origin: 'https://test.diziel.app' },
  localStorage: { getItem: () => null, setItem() {} }, setTimeout, console, JSON, Array, Object, String, Number, Math, Promise
};
vm.createContext(ctx);
let ran = true;
try { vm.runInContext(SRC, ctx); } catch (e) { ran = false; ok(false, 'adv.js اتحمّل من غير أخطاء', e.message); }
ok(ran, 'adv.js اتحمّل');
const ADV = ctx.ADV || {};
const T = ADV.WEEKLY_TEMPLATE;

// ---------- ١) القالب موجود وموسوم ----------
ok(!!T, 'قالب التقرير الأسبوعي موجود في adv.js');
if (!T) { console.log('\nFAILED 155 — 1 فحص'); process.exit(1); }
ok(T.code === 'S25', 'القالب موسوم S25 (مخرج ٣)', T.code);
ok(!!T.version && !!T.cadence && !!T.owner, 'فيه إصدار ووتيرة ومسؤول', [T.version, T.cadence, T.owner].join(' · '));
ok(typeof T.intro === 'string' && T.intro.length > 40, 'فيه سطر تعريف بالقالب');

// ---------- ٢) الأقسام والمؤشرات ----------
ok(Array.isArray(T.sections) && T.sections.length >= 5, 'القالب فيه ٥ أقسام أو أكتر', (T.sections || []).length);
const keys = new Set();
let rows = 0;
for (const s of T.sections) {
  ok(!!s.title && Array.isArray(s.rows) && s.rows.length >= 2, 'قسم له عنوان ومؤشرين على الأقل: ' + s.title);
  for (const r of s.rows) {
    rows++;
    ok(!!r.k && !!r.label, 'مؤشر له مفتاح واسم: ' + (r.label || r.k));
    ok(typeof r.def === 'string' && r.def.length > 10, 'المؤشر له تعريف مكتوب: ' + r.label);
    ok(typeof r.src === 'string' && r.src.length > 3, 'المؤشر له مصدر محدد: ' + r.label);
    ok(typeof r.owner === 'string' && r.owner.length > 1, 'المؤشر له مسؤول: ' + r.label);
    ok(!keys.has(r.k), 'مفتاح المؤشر مش مكرر: ' + r.k);
    keys.add(r.k);
  }
}
ok(rows >= 12, 'إجمالي المؤشرات ١٢ أو أكتر', rows);

// ---------- ٣) المؤشرات الأساسية اللي التقرير ما ينفعش يطلع من غيرها ----------
const need = ['signups', 'approved', 'trips', 'late', 'revenue', 'margin', 'collected', 'overdue', 'leads', 'complaints_new', 'decisions'];
for (const k of need) ok(keys.has(k), 'المؤشر الأساسي موجود في القالب: ' + k);

// ---------- ٤) العرض والنسخ ----------
const text = (typeof ADV.weeklyTemplateText === 'function') ? ADV.weeklyTemplateText() : '';
ok(typeof text === 'string' && text.length > 300, 'نص التقرير بيتولّد من القالب');
let allIn = true;
for (const s of T.sections) for (const r of s.rows) if (text.indexOf(r.label) < 0 || text.indexOf(r.src) < 0) allIn = false;
ok(allIn, 'كل مؤشر وتعريفه ومصدره ظاهرين في النص المنسوخ');
const node = (typeof ADV.weeklyTemplateNode === 'function') ? ADV.weeklyTemplateNode() : null;
ok(!!node && node.tag === 'div', 'عرض القالب في الشاشة بيرجّع عقدة');
ok(!!node && (node.kids || []).length >= 4, 'العرض فيه ترويسة + الأقسام + زرار النسخ', node ? node.kids.length : 0);
ok(/weeklyTemplateNode\(\)/.test(SRC) && /tab === 'report'/.test(SRC), 'القالب مركّب على تبويب «التقرير الأسبوعي»');

console.log(fails ? '\nFAILED 155 — ' + fails + ' فحص' : '\nOK 155 — كل الفحوصات نجحت');
process.exit(fails ? 1 : 0);
