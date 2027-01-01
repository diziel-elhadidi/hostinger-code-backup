'use strict';
// ============================================================================
// TRUCK-LENGTH-LABEL (١ يناير ٢٠٢٧) — عيب من الفحص على البناء:
//   حقل «طول الشاحنة» كان بيقول تلات حاجات متضاربة في نفس اللحظة:
//   عنوان بنجمة («طول الشاحنه *» عربي في واجهة إنجليزي) + الخانة مكتوب عليها «— Optional —»
//   + المنع بيقول «Required for the selected vehicle type: Truck length». نجمة + اختياري + منع.
// الحكم: العلامة والخانة من نفس الشرط (needsLen)، والعنوان بيمر على tr().
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const line = (SRC.match(/const syncJumboLbl = \(\) => \{ try \{[\s\S]{0,600}?\} catch \(e\) \{\} \};/) || [])[0] || '';
ok(!!line, '١) لقيت syncJumboLbl');
const make = () => new Function('needsLen', 'jumboLbl', 'jumboSel', 'tr', line + '\nreturn syncJumboLbl;');
const lbl = () => ({ textContent: '' });
const tr = (s) => 'EN:' + s;

// ---------- ٢) النوع اللي الطول بيفرق فيه: نجمة + خانة بتطلب الطول ----------
{
  const L = lbl(), sel = { options: [lbl()] };
  make()(() => true, L, sel, tr)();
  ok(/\*$/.test(L.textContent), '٢) النوع اللي محتاج طول ⇒ العنوان بنجمة', L.textContent);
  ok(L.textContent === 'EN:طول الشاحنة *', '٣) والعنوان بيمر على الترجمة (مش عربي خام)', L.textContent);
  ok(sel.options[0].textContent === 'EN:— اختار الطول —', '٤) والخانة بتطلب الطول (مش «اختياري»)', sel.options[0].textContent);
  ok(!/اختياري|Optional/i.test(sel.options[0].textContent), '٥) مفيش «اختياري» مع النجمة');
}

// ---------- ٣) نوع مش محتاج طول: من غير نجمة والخانة اختيارية ----------
{
  const L = lbl(), sel = { options: [lbl()] };
  make()(() => false, L, sel, tr)();
  ok(!/\*/.test(L.textContent), '٦) نوع مش محتاج طول ⇒ مفيش نجمة', L.textContent);
  ok(sel.options[0].textContent === 'EN:— اختياري —', '٧) والخانة اختيارية', sel.options[0].textContent);
}

// ---------- ٤) مفيش تعارض: الحالتين مش بيجتمعوا ----------
{
  const L = lbl(), sel = { options: [lbl()] };
  make()(() => true, L, sel, tr)();
  const starred = /\*/.test(L.textContent), optionalPh = /اختياري|Optional/i.test(sel.options[0].textContent);
  ok(!(starred && optionalPh), '٨) مستحيل: نجمة + «اختياري» في نفس اللحظة');
}

// ---------- ٥) النص الجديد موجود في القاموس ----------
const cat = JSON.parse(fs.readFileSync(path.join(R, 'i18n', 'catalog.json'), 'utf8'));
const hit = Object.values(cat.entries).find((x) => x && x.ar === '— اختار الطول —');
ok(!!hit && !!hit.en, '٩) «— اختار الطول —» لها إنجليزي في القاموس', hit);
ok(fs.readFileSync(path.join(R, 'public', 'i18n-en.js'), 'utf8').includes(hit.en), '١٠) والملف المولّد فيه الترجمة');

console.log('\nTRUCK-LENGTH-LABEL: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
