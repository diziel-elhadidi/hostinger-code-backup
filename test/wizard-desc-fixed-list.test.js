'use strict';
// test/wizard-desc-fixed-list.test.js — WIZ-DESC-LIST (٢٩ ديسمبر ٢٠٢٦، قرار محمد)
// «وصف الشاحنة» اختيار واحد إجباري من قايمة ثابتة: سطحه · براد · جوانب · كنتر صب · لوبد · جامبو — مفيش نص حر.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) القايمة نفسها
const m = SRC.match(/const DESC_LIST = \[([^\]]*)\];/);
ok(!!m, 'WIZ-DESC-LIST: القايمة موجودة');
let list = [];
if (m) { try { list = new Function('return [' + m[1] + '];')(); } catch (e) { } }
const WANT = ['سطحه', 'براد', 'جوانب', 'كنتر صب', 'لوبد', 'جامبو'];
ok(JSON.stringify(list) === JSON.stringify(WANT), 'WIZ-DESC-LIST: الأسماء بالحرف وبالترتيب (سطحه · براد · جوانب · كنتر صب · لوبد · جامبو)', list);

// ٢) المنتقي بياخد من القايمة، مش من أنواع الشاحنات ولا «أخرى»
// SEL-TR-LABEL (١ يناير ٢٠٢٧): الـplaceholder بقى بيمر على tr() — القايمة نفسها لسه DESC_LIST زي ما هي
ok(/const tDescSel = sheetPicker\(\(\) => DESC_LIST, tr\('اختار وصف الشاحنة'\)\)/.test(SRC), 'WIZ-DESC-LIST: المنتقي بيقرا من القايمة الثابتة');
ok(!/sheetPicker\(\(\) => VEHICLES_FOR\(ttSel\.value\)\.concat\(\['أخرى'\]\)/.test(SRC), 'WIZ-DESC-LIST: مابقاش بيدمج أنواع الشاحنات مع «أخرى»');

// ٣) مفيش نص حر
ok(SRC.indexOf('tDescOther') < 0, 'WIZ-DESC-LIST: مفيش خانة نص حر للوصف');
ok(SRC.indexOf('اكتب وصف الشاحنة بنفسك') < 0, 'WIZ-DESC-LIST: مفيش placeholder نص حر');

// ٤) إجباري: الفحص لسه بيمنع الإرسال لو الوصف فاضي
// DOM-NAMED-FIELDS (١ يناير ٢٠٢٧): الفحص بقى بيقرا الحقل باسمه (truck_desc2) بدل المتغيّر المقفول —
// السلوك نفسه: الوصف إجباري وبيوقف الإرسال
ok(/if \(!domV\('truck_desc2', w\.truck_desc2\)\.trim\(\)\) miss\.push\('وصف الشاحنة'\)/.test(SRC), 'WIZ-DESC-LIST: الوصف إجباري في الفحص');

// ٥) قاعدة «الوصف ميساويش نوع الشاحنة» اتشالت
ok(SRC.indexOf('descIsTypeOnly') < 0 && SRC.indexOf('DESC_NORM') < 0, 'WIZ-DESC-LIST: قاعدة المساواة اتشالت');

console.log('\nwizard-desc-fixed-list: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
