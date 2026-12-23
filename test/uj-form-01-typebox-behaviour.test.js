'use strict';
// ============================================================================
// test/uj-form-01-typebox-behaviour.test.js — UJ-FORM-01 (سلوك، مش نص)
// التيست القديم (uj-form-01-typebox-keep) بيسأل عن **شكل** الكود (`const keep = {}`،
// `if (keep[f.k] != null) el.value = keep[f.k];`) — فبيفشل على كود سليم مكتوب بشكل تاني.
// ده بيثبت السلوك نفسه: بنستخرج بلوك paintTypeBox/tfKeep/tfPut من `public/app.js`
// ونشغّله على DOM مزيّف، ونتأكد إن القيم بتفضل بعد إعادة البناء.
//   node test/uj-form-01-typebox-behaviour.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = src.indexOf('  let tfDraft = null;');
const end = src.indexOf('  };\n  const tDescSel = sheetPicker');
ok(start > 0 && end > start, 'بلوك paintTypeBox موجود في app.js', [start, end]);
const code = src.slice(start, end + 4);

// ---- DOM مزيّف ----
const el = (tag, attrs) => ({ tagName: tag.toUpperCase(), value: '', attrs: attrs || {}, style: {}, children: [], append(...k) { this.children.push(...k); } });
const h = (tag, attrs) => el(tag, attrs);
const sel = (list) => { const e = el('select'); e.options = (list || []).map((v) => ({ value: v })); return e; };
const fld = (l, e) => e;
const TYPE_FIELDS = (t) => (t === 'تريلا' ? [{ k: 'axles', l: 'محاور' }, { k: 'cap', l: 'حمولة' }]
  : t === 'دينا' ? [{ k: 'axles', l: 'محاور' }] : []);
const typeBox = { style: {}, replaceChildren() { this.cleared = (this.cleared || 0) + 1; }, append() {} };
const tfIn = {};
const tDescSel = { value: 'تريلا' };

const mk = new Function('TYPE_FIELDS', 'tDescSel', 'h', 'fld', 'sel', 'typeBox', 'tfIn', code + '\n return { paintTypeBox, tfKeep, tfPut };');
const api = mk(TYPE_FIELDS, tDescSel, h, fld, sel, typeBox, tfIn);

// ١) أول رسم + المستخدم كتب قيم
api.paintTypeBox();
ok(tfIn.axles && tfIn.cap, 'أول رسم: الحقول اتبنت', Object.keys(tfIn));
tfIn.axles.value = '3'; tfIn.cap.value = '25';
// ٢) إعادة بناء (زي كل حرف في «نوع الشاحنة»)
api.paintTypeBox();
ok(tfIn.axles.value === '3', 'بعد إعادة البناء: «محاور» رجعت قيمتها', tfIn.axles.value);
ok(tfIn.cap.value === '25', 'بعد إعادة البناء: «حمولة» رجعت قيمتها', tfIn.cap.value);
// ٣) تغيير النوع لحقل مالوش المفتاح التاني
tDescSel.value = 'دينا';
api.paintTypeBox();
ok(tfIn.axles.value === '3', 'نوع تاني فيه نفس المفتاح: القيمة رجعت', tfIn.axles.value);
ok(!tfIn.cap, 'المفتاح اللي مش في النوع الجديد اتشال من المسودة', Object.keys(tfIn));
// ٤) رجوع للنوع الأول: الذاكرة بترجّع القيمة
tDescSel.value = 'تريلا';
api.paintTypeBox();
ok(tfIn.cap.value === '25', 'رجوع للنوع الأول: القيمة القديمة رجعت من الذاكرة', tfIn.cap.value);
// ٤-ب) تغيير النوع مرتين ورا بعض: القيم بتفضل صح في كل مرة
tDescSel.value = 'دينا'; api.paintTypeBox();
tDescSel.value = 'تريلا'; api.paintTypeBox();
ok(tfIn.axles.value === '3' && tfIn.cap.value === '25', 'تغيير النوع مرتين ورا بعض: القيمتين رجعوا', { axles: tfIn.axles.value, cap: tfIn.cap.value });
tDescSel.value = 'دينا'; api.paintTypeBox(); tDescSel.value = 'تريلا'; api.paintTypeBox();
ok(tfIn.axles.value === '3', 'تغيير متكرر: مفيش قيمة ضاعت أو اتلخبطت', tfIn.axles.value);

// ٥) الـselect بيرجّع بس قيمة موجودة في خياراته
const s1 = sel(['4 متر', '6 متر']); s1.value = '4 متر';
const keep = { k1: '4 متر', k2: '99 متر' };
const s2 = sel(['4 متر', '6 متر']);
api.tfPut(s2, keep.k1); api.tfPut(s1, keep.k2);
ok(s2.value === '4 متر', 'select: قيمة موجودة في الخيارات بتترجع', s2.value);
ok(s1.value === '4 متر', 'select: قيمة مش في الخيارات مابتتحطش (فضل زي ما هو)', s1.value);

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
