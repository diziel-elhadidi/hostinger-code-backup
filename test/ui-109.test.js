'use strict';
// test/ui-109.test.js — بند UI-109: شاشة الفواتير.
//
// العيب القديم في pageInvoices (public/app.js):
//   ١) `let list = []; try { list = (await api(...)).invoices || [] } catch (e) { }` — فشل التحميل
//      كان بيظهر «لا توجد فواتير مسجلة» كأن الجدول فاضي فعلاً.
//   ٢) خطأ الحفظ كان بيتكتب في سطر تحت الجدول بعيد عن صف الفاتورة اللي بتحفظها.
//   ٣) مفيش بحث ولا فلتر حالة ولا إجمالي.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('async function pageInvoices(main) {');
ok(start > 0, 'UI-109: pageInvoices موجودة');
let body = '';
if (start > 0) {
  const open = APP.indexOf('{', start);
  let depth = 0, end = -1;
  for (let k = open; k < APP.length; k++) {
    const ch = APP[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) { end = k + 1; break; } }
  }
  body = APP.slice(start, end);
}
ok(body.length > 500, 'UI-109: جسم الشاشة اتقرأ', body.length);

// ١) فشل التحميل مفصول عن «مفيش فواتير»
ok(/let list = \[\], loadWhy = '';/.test(body), 'UI-109: في متغيّر سبب فشل للتحميل');
ok(/catch \(e\) \{ loadWhy =/.test(body), 'UI-109: فشل التحميل بيسجّل سببه');
ok(!/catch \(e\) \{ \}/.test(body), 'UI-109: مفيش catch فاضي على تحميل الفواتير');
const iEmpty = body.indexOf('لا توجد فواتير مسجلة');
const iGuard = body.indexOf('list.length ?');
ok(iGuard > 0 && iEmpty > iGuard, 'UI-109: «لا توجد فواتير مسجلة» جوّه فرع النجاح بس', 'guard=' + iGuard + ' empty=' + iEmpty);
ok(/loadWhy[\s\S]{0,400}حاول تاني/.test(body), 'UI-109: فرع الفشل فيه «حاول تاني»');

// ٢) خطأ الحفظ في الصف نفسه
ok(/const rowErr = h\('span'/.test(body), 'UI-109: لكل صف مكان خطأ خاص');
// UI-109-STALE-SOURCE (٣١ ديسمبر ٢٠٢٦): الكود بقى بيسكت أخطاء الشبكة عبر dzSilent قبل ما يكتب الرسالة
// (`rowErr.textContent = dzSilent(e) ? '' : tr(e.message)`). الشرط المقصود — الخطأ بيتكتب في صف الفاتورة
// مش تحت الجدول — لسه قايم، فالفحص بقى يقبل الغلاف.
ok(/catch \(e\) \{ rowErr\.textContent = (?:dzSilent\(e\) \? '' : )?tr\(e\.message\); \}/.test(body), 'UI-109: خطأ الحفظ بيتكتب في صف الفاتورة');
ok(!/err\.textContent = e\.message/.test(body), 'UI-109: مفيش خطأ حفظ بيتكتب في سطر تحت الجدول');

// ٣) بحث + فلتر + إجمالي
ok(/type: 'search'/.test(body), 'UI-109: خانة بحث');
ok(/فلتر الحالة/.test(body), 'UI-109: فلتر حالة');
ok(/إجمالي المعروض/.test(body), 'UI-109: إجمالي المعروض');
ok(/addEventListener\('input', apply\)/.test(body) && /addEventListener\('change', apply\)/.test(body), 'UI-109: البحث والفلتر بيرسموا الجدول من جديد');

console.log((fail ? 'FAIL' : 'OK') + ' ui-109 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
