'use strict';
// REQ-MODAL-ESC-DISCARD-33 — Escape (وكل إغلاق للمودال) مايرميش مُدخل غير محفوظ من غير تأكيد
//   node test/REQ-MODAL-ESC-DISCARD-33.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const m = /function closeModal\(\) \{([\s\S]*?)\nfunction /.exec(APP + '\nfunction ');
const head = m ? m[1].slice(0, 700) : '';
ok(!!head, '١) closeModal موجودة');
ok(/_modalDirty\(\)/.test(head), '٢) closeModal بيسأل قبل ما يقفل', head.slice(0, 80));
ok(/askConfirm\(/.test(head), '٣) التأكيد بـaskConfirm (نافذة النظام مش نافذة المتصفح)');
ok(/_closeOk/.test(head), '٤) بعد موافقة المستخدم الإغلاق بيكمل (مفيش حلقة)');
const d = /function _modalDirty\(\) \{([\s\S]*?)\n/.exec(APP);
const db = d ? d[1] : '';
ok(!!db, '٥) _modalDirty موجودة');
ok(/input,select,textarea/.test(db), '٦) بتفحص input/select/textarea جوه المودال');
ok(/type === 'file'/.test(db) && /files/.test(db), '٧) ملف مختار = مُدخل');
ok(/type === 'checkbox'/.test(db) && /checked/.test(db), '٨) وتشيك بوكس متعلّم = مُدخل');
ok(/trim\(\) !== ''/.test(db), '٩) والقيمة الفاضية مش مُدخل');
// ١٠) الحراسة في closeModal نفسها — مش في _esc بس (المعالمجين)
ok(!/modalEl\._esc = \(ev\) => \{ if \(ev\.key === 'Escape'\) \{ ev\.preventDefault\(\); if \(_modalDirty/.test(APP), '١٠) الحارس مش محصور في معالج _esc');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
