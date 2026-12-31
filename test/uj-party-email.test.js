'use strict';
// test/uj-party-email.test.js — UJ-PARTY-EMAIL: بريد الطرف في الكارت وفي حساب البوابة.
// العيب: كارت الطرف مفيهوش بريد، وإنشاء حساب بوابة كان بيبعت { party, name, perms } بدون email.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) الحقل موجود في الميتا (مصدر الحقيقة)
const partiesBlk = META.slice(META.indexOf('parties: {'), META.indexOf('parties: {') + 2500);
ok(/F\('email','الإيميل','text'/.test(partiesBlk), 'meta.js: الأطراف فيها حقل email', partiesBlk.indexOf("F('email'"));
const DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok(/ALTER TABLE "parties" ADD COLUMN "email" TEXT/.test(DB), 'db.js: ميجريشن عمود email على parties');

// ٢) الكارت بيعرض البريد
const pp = APP.slice(APP.indexOf('async function pageParty'), APP.indexOf('async function pageParty') + 6000);
const cardLine = (pp.match(/h\('p', \{ class: 'muted' \}, \[p\.phone[^\n]*/) || [''])[0];
// DEF-072 (٣١ ديسمبر ٢٠٢٦): الكود بقى بيستخدم قالب الترجمة trf(' • بريد: {v}') بدل الجمع الحرفي —
// النص الظاهر هو نفسه «• بريد: …»، فالتوقع القديم كان بيقيس شكل الكود مش النتيجة.
ok(/p\.email \? ' • بريد: ' \+ p\.email/.test(cardLine) || /p\.email \? trf\(' • بريد: \{v\}', \{ v: p\.email \}\)/.test(cardLine), 'كارت الطرف بيعرض «بريد: …»', cardLine.slice(0, 140));

// ٣) نموذج حساب البوابة: خانة بريد متعبّاة من الطرف
const acc = APP.slice(APP.indexOf('function portalAccountsBox'), APP.indexOf('function portalAccountsBox') + 4000);
ok(/const em = h\('input', \{ type: 'email', dir: 'ltr', value: p\.email \|\| ''/.test(acc), 'خانة بريد متعبّاة من p.email');
ok(/h\('label', \{\}, 'البريد الإلكتروني للطرف'\), em\)/.test(acc), 'الخانة معروضة في المودال');

// ٤) البريد بيتبعت في الـbody + تحقق قبل الإرسال
ok(/body: \{ party: p\.code, name: nm\.value, email: mail, perms: readPerms\(pr\) \}/.test(acc), 'البريد في جسم POST portal-accounts', (acc.match(/body: \{ party:[^}]*\}/) || [''])[0]);
ok(/if \(!\/\^\[\^@\\s\]\+@\[\^@\\s\]\+\\\.\[\^@\\s\]\{2,\}\$\/\.test\(mail\)\)/.test(acc), 'تحقق من صيغة البريد قبل الإنشاء');
ok(/err\.textContent = 'اكتب بريد صحيح للطرف قبل إنشاء الحساب'/.test(acc), 'رسالة واضحة لو البريد غلط');

// ٥) صيغة البريد نفسها: حالات مقبولة ومرفوضة
const RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
ok(RE.test('ops@alnoor-logistics.com'), 'بريد صحيح مقبول');
ok(!RE.test('ops@') && !RE.test('ops.alnoor.com') && !RE.test('a@b.c') && !RE.test(' a@b.com'), 'أشكال البريد الغلط مرفوضة');

console.log('\nuj-party-email: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
