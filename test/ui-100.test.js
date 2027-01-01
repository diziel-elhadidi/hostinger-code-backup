'use strict';
// test/ui-100.test.js — بند UI-100: شاشة حملات الدعوة ما تقولش «لا توجد حملات» لما التحميل يفشل.
//
// العيب القديم في pageInvites (public/app.js):
//   ١) `let d = {}; try { d = await fetch(...).json() } catch { d = {} }` — أي ٤٠٣ أو فشل شبكة
//      كان بيطلع «لا توجد حملات بعد»، والفرق بين «مفيش حملات» و«مش قادر أقرأ» كان بيضيع.
//   ٢) تقرير الحملة تحت التفاصيل كان بيعمل نفس الحاجة (تقرير فاضي بدل خطأ).
//   ٣) أخطاء «علّم كمبعوت» كانت بـalert()، وتغيير رقم المستلم كان catch فاضي = بلع صامت.
//   ٤) الأزرار كانت ستايل inline بدل .btn.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('async function pageInvites(main) {');
ok(start > 0, 'UI-100: pageInvites موجودة');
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
ok(body.length > 500, 'UI-100: جسم الشاشة اتقرأ', body.length);

// ١) تحميل القايمة: بيراجع r.ok وبيطلّع سبب الفشل
ok(/if \(!r\.ok\) why =/.test(body), 'UI-100: تحميل القايمة بيراجع r.ok وبيسجّل سبب الفشل');
ok(/catch \(e\) \{ why = 'فشل الاتصال بالسيرفر'; \}/.test(body), 'UI-100: فشل الشبكة بيبقى سبب ظاهر مش قايمة فاضية');

// ٢) «لا توجد حملات بعد» بتيجي بعد التأكد إن التحميل نجح — مش بدل الخطأ
const iEmpty = body.indexOf('لا توجد حملات بعد');
const iGuard = body.indexOf('why || !d');
ok(iGuard > 0 && iEmpty > iGuard, 'UI-100: «لا توجد حملات بعد» بعد نجاح التحميل بس', 'guard=' + iGuard + ' empty=' + iEmpty);

// ٣) زرار «حاول تاني» موجود للقايمة وللتقرير
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): زرار المحاولة اتغيّر من «حاول تاني» لـ«حاول مرة أخرى» مع التحويل. التيست بيدوّر على نص الزرار، فاتحدّث المطلوب للنص الجديد. مفيش منطق اتغيّر.
const retries = (body.match(/حاول مرة أخرى/g) || []).length;
ok(retries >= 2, 'UI-100: «حاول تاني» للقايمة والتقرير', 'عدد: ' + retries);

// ٤) تقرير الحملة تحت التفاصيل ما بيرجعش تقرير فاضي على الفشل
ok(/if \(why \|\| !full\)/.test(body), 'UI-100: فشل تحميل تقرير الحملة بيبان كخطأ مش تقرير فاضي');

// ٥) مفيش alert() في الشاشة
ok(!/alert\(/.test(body), 'UI-100: مفيش alert() — الأخطاء في الصف نفسه');

// ٦) مفيش catch فاضي (بلع صامت)
ok(!/catch\s*\(e\)\s*\{\s*\}/.test(body), 'UI-100: مفيش catch فاضي — تغيير رقم المستلم بيطلّع خطأ');

// ٧) الأزرار بـ.btn مش ستايل inline
ok(!/background:#0e7490/.test(body), 'UI-100: مفيش زرار بستايل inline (background:#0e7490)');
ok((body.match(/class: 'btn/g) || []).length >= 3, 'UI-100: الأزرار بتستخدم class btn', (body.match(/class: 'btn/g) || []).length);

console.log((fail ? 'FAIL' : 'OK') + ' ui-100 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
