'use strict';
// UJ-DEP-11 — المقارنة والأقل والأعلى والمتوسط في عروض الموردين على الطلب
const fs = require('node:fs'); const path = require('node:path');
const { compare } = require('../quotecmp');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) الحساب نفسه (ملف نقي)
const a = compare([120, 90, 105]);
ok(a.n === 3, 'عدد العروض المسعّرة = ٣');
ok(a.lowest === 90, 'الأقل ٩٠', String(a.lowest));
ok(a.highest === 120, 'الأعلى ١٢٠', String(a.highest));
ok(a.average === 105, 'المتوسط ١٠٥', String(a.average));
ok(a.median === 105, 'الوسيط ١٠٥', String(a.median));
ok(a.spread === 30 && a.spread_pct === 33.33, 'الفرق ٣٠ = ٣٣٫٣٣٪ فوق الأقل', JSON.stringify({ s: a.spread, p: a.spread_pct }));
const b = compare([100]);
ok(b.n === 1 && b.lowest === 100 && b.highest === 100 && b.average === 100, 'عرض واحد = الأقل والأعلى والمتوسط نفس الرقم');
const z = compare([100, 0, -5, null, undefined, 'x', NaN]);
ok(z.n === 1 && z.lowest === 100, 'القيم الفاضية والسلبية والنص بتتجاهل');
ok(compare([]).lowest === null && compare([]).n === 0, 'مفيش عروض = كل القيم null مش صفر');
ok(compare([100, 133.335]).average === 116.67, 'المتوسط بيتقرب لرقمين', String(compare([100, 133.335]).average));
const u = compare([250.5, 199.9, 310]);
ok(u.lowest === 199.9 && u.highest === 310 && u.average === 253.47, 'أرقام بكسر بتتحسب صح', JSON.stringify(u));

// ٢) مصدر واحد للحساب + استخدامه في الـAPI
const Q = fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8');
ok(/require\('\.\/quotecmp'\)\.compare/.test(Q), 'quotes.js بيستخدم quotecmp (مفيش حساب مكرر)');
ok(/s\.average = CMP\.average/.test(Q) && /s\.highest = CMP\.highest/.test(Q) && /s\.lowest = CMP\.lowest/.test(Q), 'الأقل والأعلى والمتوسط بيوصلوا للـAPI');
ok(/s\.priced_count = CMP\.n/.test(Q), 'عدد العروض المسعّرة بيوصل كمان');

// ٣) الشاشة بتعرضهم
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/'أعلى ', h\('b', \{\}, fmtNum\(s\.highest\)\)/.test(UI), 'الشاشة بتعرض «أعلى»');
ok(/'متوسط ', h\('b', \{\}, fmtNum\(s\.average\)\)/.test(UI), 'الشاشة بتعرض «متوسط»');
ok(/'أقل عرض مورد للشاحنة '/.test(UI), '«الأقل» كان موجود وفضل زي ما هو');

console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
