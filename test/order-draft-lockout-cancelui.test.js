'use strict';
// ITEM: ORDER-DRAFT-LOCKOUT — «إلغاء» المسودة لازم يبان في الواجهة (cancelInfo)، مش بس في مسار الـPOST.
// ITEM: PRICE-BASIS-STEP — تحقق «أساس السعر» لازم يكون في خطوة ٤ (مكان الحقل) مش خطوة ٢.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('function cancelInfo(');
ok(i > 0, 'cancelInfo موجودة');
const seg = SRC.slice(i, i + 1400);
ok(/resolveStatusKey\(f\.status\)\.key === 'draft'\) return \{ can_cancel: true, cancel_left: '0:00' \}/.test(seg), 'cancelInfo بترجّع can_cancel للمسودة');
const iDraft = seg.indexOf("=== 'draft') return { can_cancel: true");
const iWindow = seg.indexOf('const left = t0 + CANCEL_MIN');
ok(iDraft > 0 && iWindow > 0 && iDraft < iWindow, 'استثناء المسودة قبل فحص نافذة السماح');

ok(!/if \(n === 2\) \{\s*if \(!String\(basisSel\.value \|\| ''\)\)/.test(APP), 'فحص «أساس السعر» اتشال من خطوة ٢');
ok(/if \(n === 4\) \{[\s\S]{0,200}basisSel\.value[\s\S]{0,80}miss\.push\('أساس السعر'\)/.test(APP), 'فحص «أساس السعر» بقى في خطوة ٤');
ok(/for \(const n of \[1, 2, 4\]\)/.test(APP), 'الإرسال النهائي بيفحص خطوة ٤ كمان');
ok(/شامل = شامل مصروفات الطريق/.test(APP), 'النص المساعد تحت الحقل موجود');
ok(/4: \[[^\]]*'أساس السعر'\]/.test(APP), '«أساس السعر» في STEP_WORDS[4]');

console.log('\norder-draft-lockout-cancelui: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
