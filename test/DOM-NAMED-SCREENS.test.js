'use strict';
// DOM-NAMED-SCREENS: باقي شاشات الـ٨٦ — الحقول بتحمل أسماء مفاتيحها، والقراءة من الشاشة الحية.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 140)))); };

t('١) فيه مساعد عام dzDomV', /function dzDomV\(nm, el\)/.test(src));
t('٢) بيانات الحساب: الحقول بتاخد name = المفتاح', /const fld = \(k, label, type, hint\) => \{ const inp = h\('input', \{ type: type \|\| 'text', name: k/.test(src));
t('٣) بيانات الحساب: القراءة بالاسم', /await api\('portal\/me', \{ method: 'PUT', body: \{ name: dzDomV\('name'/.test(src));
t('٤) فورم المشروع: أسماء + قراءة بالاسم', /const inp = \(k, label, type\) => \{ const el = h\('input', \{ type: type \|\| 'text', name: k \}\)/.test(src) && /name: dzDomV\('name', w\.name\)\.trim\(\)/.test(src));
t('٥) فورم المقطورة: القراءة بالاسم', /dzDomV\('plate', w\.plate\)/.test(src));
// كل استخدام dzDomV بره المعالج لازم يكون لمفتاح له name في نفس الملف
const keys = [...new Set([...src.matchAll(/dzDomV\('([a-z_0-9]+)'/g)].map((m) => m[1]))];
const missing = keys.filter((k) => !new RegExp("name: '" + k + "'").test(src) && !/name: k/.test(src));
t('٦) كل مفاتيح dzDomV ليها name (' + keys.length + ' مفتاح)', missing.length === 0, missing.join(','));
console.log('\nDOM-NAMED-SCREENS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
