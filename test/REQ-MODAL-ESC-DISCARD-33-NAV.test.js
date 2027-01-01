'use strict';
// ============================================================================
// REQ-MODAL-ESC-DISCARD-33 (تنقل) — المودال كان بيعيش فوق الشاشة الجديدة:
//   «طلباتي» من القايمة مش بينقل، و`#/requests` بيسيب المودال مفتوح، ويتمسح بـreload بس.
//   التيست بياخد الدالة الحقيقية من public/app.js ويشغّلها على مودال مزيّف:
//   لازم تقفل المودال (closeModal) وتمسح المحتوى (closeOverlay).
//   node test/REQ-MODAL-ESC-DISCARD-33-NAV.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const i = src.indexOf('function dzCloseModalOnNav()');
ok(i > 0, 'dzCloseModalOnNav موجودة في public/app.js');
const body = i > 0 ? src.slice(i, src.indexOf('\n}', i) + 2) : '';

// نشغّل الدالة الحقيقية على مودال مزيّف — مفيش نسخة موازية
function run(modal) {
  const fn = new Function('modalEl', '_closeOk', 'closeModal', body + '; return dzCloseModalOnNav;');
  const state = { closed: 0 };
  const f = fn(modal, false, function () { state.closed++; });
  f();
  return state;
}
const modal = { tag: 'modal' };
ok(run(modal).closed === 1, 'بالمودال مفتوح: بينادي closeModal');
ok(run(null).closed === 0, 'من غير مودال: مابيعملش حاجة');

// مربوطة بالتنقل الفعلي: hashchange + الضغط على لينكات الهاش
ok(/addEventListener\('hashchange', \(\) => \{ dzCloseModalOnNav\(\); route\(\); \}\)/.test(src), 'hashchange بيقفل المودال قبل route()');
ok(/document\.addEventListener\('click'[\s\S]{0,220}dzCloseModalOnNav\(\)/.test(src), 'الضغط على لينك هاش بيقفل المودال (نفس الهاش كمان)');
ok(/closest\('a\[href\^="#\/"\]'\)/.test(src), 'الضغط مقيّد بلينكات التنقل');

// الحارس بتاع المُدخل غير المحفوظ مااتلغاش
ok(/closeModal\(\)/.test(body), 'بيستخدم closeModal نفسه (بالحارس) مش closeOverlay على طول');
ok(!/_closeOk = true/.test(body), 'مابيتخطاش حارس المُدخل غير المحفوظ');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
