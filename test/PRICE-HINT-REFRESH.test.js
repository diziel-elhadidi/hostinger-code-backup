'use strict';
// ============================================================================
// PRICE-HINT-REFRESH (١ يناير ٢٠٢٧) — من الفحص: «السعر الاستدلالي ما ظهرش» رغم إن الأماكن
//   والحمولة اتحطوا. السبب: `loadHint` كان بيقرا المتغيّرات المقفول عليها (بتفضل فاضي بعد
//   إعادة بناء الحقول)، وكان بيتنادى مرة واحدة عند أول رسم قبل ما العميل يكتب حاجة.
// الحكم: القراءة من الـDOM بالاسم، وإعادة الحساب لما الأماكن/الحمولة تتغيّر.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ١) القراءة من الـDOM بالاسم
const dvLine = (SRC.match(/const _dv = \(nm, el\) => \{[^\n]*/) || [])[0] || '';
ok(!!dvLine, '١) فيه قارئ من الـDOM بالاسم');
const mk = (list) => new Function('document', 'return ' + dvLine.replace(/^const _dv = /, '').replace(/;$/, '') + ';')({ querySelectorAll: () => list });
const dv = mk([{ value: '' }, { value: 'القاهرة' }]);
const dvEmpty = mk([]);
ok(dv('from_place', { value: '' }) === 'القاهرة', '٢) بياخد آخر عنصر مرئي بالاسم (مش المتغيّر الفاضي)', dv('from_place', { value: '' }));
ok(dvEmpty('x', { value: 'من المتغيّر' }) === 'من المتغيّر', '٣) ولو الـDOM فاضي بيرجع للمتغيّر', dvEmpty('x', { value: 'من المتغيّر' }));
ok(dvEmpty('x', null) === '', '٤) ولو الاتنين فاضيين ⇒ فاضي (مش بيخترع)', dvEmpty('x', null));

// ٥) الشرط اللي بيوقف الحساب بقى بيقرا من نفس المصدر
ok(/const f0 = _dv\('from_place'/.test(SRC) && /_dv\('to_place'/.test(SRC), '٥) f0/t0 من الـDOM مش من w.*');
ok(/_dv\('tons'/.test(SRC), '٦) الحمولة كمان');

// ٧) إعادة الحساب مربوطة بتغيير الأماكن/الحمولة
ok(/__phBound/.test(SRC) && /loadHint\(\); \} catch \(e\) \{ \} \}, 700\)/.test(SRC), '٧) فيه إعادة حساب مؤجّلة عند التغيير');
ok(/'from_place', 'to_place', 'tons'/.test(SRC), '٨) على الحقول التلاتة');

// ٩) التحكم السلبي: النسخة القديمة
const oldLine = "const f0 = (w.from_place && w.from_place.value || '').trim(), t0 = (w.to_place && w.to_place.value || '').trim(), tv = +tons.value;";
ok(!SRC.includes(oldLine), '٩) القراءة القديمة من المتغيّرات اتشالت');

console.log('\nPRICE-HINT-REFRESH: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
