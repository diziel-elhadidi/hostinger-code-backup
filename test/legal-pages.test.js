'use strict';
// ============================================================================
// UJ-LEGAL-AUTOCHECK (2026-12-22) — فحص آلي لصفحات الشروط/الخصوصية/حذف الحساب
// الحاجة اللي اتكررت من المراجعة القانونية بقت كود: scripts/check-legal-pages.js
// الاختبار بيحرس إن الفاحص نفسه شغال: بيمسك صفحة بايظة، وبيسيب صفحة سليمة،
// وبينجح على صفحات الريبو الحالية.
//   node test/legal-pages.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { check } = require('../scripts/check-legal-pages.js');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');

const GOOD = '<html><body><h1>سياسة الخصوصية</h1><p>آخر تحديث: ٢١ ديسمبر ٢٠٢٦ — الإصدار ١.١</p><p>شركة الشبكة العنكبوتية للنقل البري (ديزل). للتواصل: <a href="mailto:info@diziel.app">info@diziel.app</a></p><p>طلب حذف الحساب من هنا.</p></body></html>';
const BAD_PLACEHOLDER = GOOD.replace('شركة الشبكة', '__ADDR__ شركة الشبكة');
const BAD_PREP = GOOD.replace('آخر تحديث', 'جاري التجهيز للنشر — آخر تحديث');
const BAD_NO_DATE = GOOD.replace('آخر تحديث: ٢١ ديسمبر ٢٠٢٦ — الإصدار ١.١', 'الإصدار ١.٠');
const BAD_NO_CONTACT = GOOD.replace(/<a href="mailto:info@diziel.app">info@diziel.app<\/a>/, '');

const g = check(GOOD);
ok(g.fail.length === 0, 'صفحة سليمة: مفيش FAIL', g.fail.join(' · '));
ok(check(BAD_PLACEHOLDER).fail.some((x) => x.indexOf('__ADDR__') > 0), 'بيمسك placeholder زي __ADDR__');
ok(check(BAD_PREP).fail.some((x) => x.indexOf('جاري التجهيز') > 0), 'بيمسك «جاري التجهيز للنشر»');
ok(check(BAD_NO_DATE).fail.some((x) => x.indexOf('تاريخ آخر تحديث') > 0), 'بيمسك غياب تاريخ آخر تحديث');
ok(check(BAD_NO_CONTACT).fail.some((x) => x.indexOf('طريقة تواصل') > 0), 'بيمسك غياب طريقة التواصل');
ok(check(GOOD.replace('طلب حذف الحساب من هنا.', '')).fail.some((x) => x.indexOf('حذف الحساب') > 0), 'بيفشل لو مفيش بند/رابط حذف الحساب (متطلب جوجل بلاي)');
ok(check('<html><p>آخر تحديث: ٢١ ديسمبر ٢٠٢٦ — الإصدار ١.١</p><p>info@diziel.app · طلب حذف الحساب</p></html>').fail.some((x) => x.indexOf('مش ظاهر') > 0), 'بيفشل لو اسم الشركة القانوني مش مكتوب');

const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-legal-pages.js'), '--local'], { encoding: 'utf8' });
ok(r.status === 0, 'الفحص المحلي على صفحات الريبو نجح (exit 0)', (r.stdout || '').split('\n').filter((l) => l.indexOf('FAIL') > 0).join(' | '));
ok((r.stdout || '').indexOf('النتيجة:') > 0, 'الفحص بيطبع تقرير لكل صفحة');

const S = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
for (const p of ['/terms', '/privacy', '/terms/ar', '/privacy/ar']) {
  ok(S.indexOf("'" + p + "'") > 0, 'server.js فيه مسار ' + p + ' (هدف الفحص الحي)');
}

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
