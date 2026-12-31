'use strict';
// test/BRAND-PAGE-PARITY.test.js — بند «تجهيز المنصة للتأجير» (علامة الشركة في الصفحات)
//   node test/BRAND-PAGE-PARITY.test.js
//
// اللي بيتأكد منه:
//   ١) شركة ديزل (الافتراضية): **كل** صفحة HTML في public/ بترجع نفس البايتات — صفر أثر.
//   ٢) شركة تانية: اسمها بيحل محل اسم ديزل، وسطور الكيان القانوني ما بتتلمسش.
//   ٣) الصفحة القانونية تفضل باسم ديزل كمالك + يتضاف بند المشغّل المرخّص باسم المستأجر.
//   ٤) الهوك موجود في التلات مسارات اللي بتخدم HTML في server.js.
//   ٥) مفيش أي قيمة مالية في الطبقة.

const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const BP = require('../brandpage');

const OTHER = {
  id: 'acme', brand: { name_ar: 'أكمي للنقل', name_en: 'Acme Freight', domains: ['acme.diziel.app'], support_email: 'care@acme.test', colors: {} },
};

// ١) ديزل: كل صفحة HTML في public/ ترجع زي ما هي بالبايت
const pages = [];
(function walk(d) {
  let ents = [];
  try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
  for (const e of ents) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!['app', 'download', 'site-preview', 'site-preview-v1', 'partner-preview', 'staff-preview'].includes(e.name)) walk(p); continue; }
    if (e.isFile() && /\.html?$/i.test(e.name)) pages.push(p);
  }
})(path.join(ROOT, 'public'));
ok(pages.length > 100, 'عدد صفحات الواجهة المقروء', pages.length);
let same = 0;
for (const f of pages) {
  const body = fs.readFileSync(f, 'utf8');
  if (BP.render(body, { env: '', path: path.relative(ROOT, f) }) === body) same++;
}
ok(same === pages.length, 'كل صفحة بترجع نفس البايتات لديزل (' + same + '/' + pages.length + ')');

// ٢) شركة تانية: الاسم بيتغير، والكيان القانوني ما بيتلمسش
const sample = '<title>ديزل — نقل</title>\n<p>ديزل وسيط نقل</p>\n<p>ديزل، شركة الشبكة — سجل تجاري ١٢٣</p>';
const out = BP.render(sample, { tenant: OTHER, path: 'public/x.html' });
ok(out.indexOf('أكمي للنقل — نقل') > -1, 'اسم الشركة التانية حل محل ديزل في العنوان');
ok(out.indexOf('أكمي للنقل وسيط نقل') > -1, 'الاسم في نص الصفحة اتغير');
ok(out.indexOf('ديزل، شركة الشبكة') > -1, 'سطر الكيان القانوني ما اتلمسش');
ok(out.indexOf('سجل تجاري ١٢٣') > -1, 'السجل التجاري زي ما هو');

// ٣) الصفحة القانونية
const legal = '<html><body><h1>الشروط</h1><p>ديزل، شركة الشبكة</p></body></html>';
const lo = BP.render(legal, { tenant: OTHER, path: 'public/terms/index.html' });
ok(lo.indexOf('ديزل، شركة الشبكة') > -1, 'اسم ديزل فضل في صفحة الشروط');
ok(lo.indexOf('أكمي للنقل') > -1, 'بند المشغّل المرخّص فيه اسم المستأجر');
ok(/المسؤولة عن بيانات عملائها/.test(lo), 'البند بيقول مين المسؤول عن بيانات العملاء');
const lodef = BP.render(legal, { env: '', path: 'public/terms/index.html' });
ok(lodef === legal, 'صفحة الشروط عند ديزل زي ما هي (مفيش بند مشغّل)');

// ٤) الهوك في التلات مسارات
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/brandpage'\)\.needsRender/.test(srv), 'serveStatic العام بيفحص الحاجة للتقديم قبل التقديم');
ok(/sendHtmlStamped[\s\S]{0,260}brandpage'\)\.render/.test(srv), 'مسار sendHtmlStamped بيفدّم الرموز كمان');
ok(/body != null && require\('\.\/brandpage'\)\.needsRender/.test(srv), 'مسار sendFile بيفدّم الرموز كمان');

// ٥) الرموز (للاستخدام المستقبلي) + مفيش فلوس
ok(BP.render('{{brand.ar}}', { env: '' }) === 'ديزل', 'الرمز ar بيرجع ديزل');
ok(BP.render('{{brand.unknown}}', { env: '' }) === '{{brand.unknown}}', 'الرمز المجهول بيتساب زي ما هو');
const src = fs.readFileSync(path.join(ROOT, 'brandpage.js'), 'utf8');
ok(!/require\(\s*['"]\.\/db['"]\s*\)/.test(src), 'brandpage.js مش بيحمّل db.js');
ok(!/(commission|vat|insurance|premium|fee|price)/i.test(Object.keys(BP.TOKENS).join(' ')), 'مفيش رمز فلوس في الطبقة');

console.log((fails ? '✗ فشل ' : '✓ نجح ') + (checks - fails) + ' · فشل ' + fails);
process.exit(fails ? 1 : 0);
