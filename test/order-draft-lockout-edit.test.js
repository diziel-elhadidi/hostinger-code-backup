'use strict';
// ITEM: ORDER-DRAFT-LOCKOUT
// test/order-draft-lockout-edit.test.js — «تعديل بيانات الطلب» يفتح شاشة التعديل فعلًا.
// العيب الأصلي: اللينك بيبني #/requests/CODE/edit (جمع) والراوتر كان بيقبل 'request' (مفرد)
// فالتعديل بيرجع لقايمة الطلبات بصمت، وأحيانًا بيفتح معالج طلب جديد فاضي.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/#\/requests\/' \+ encodeURIComponent\(code\) \+ '\/edit'/.test(SRC), 'لينك التعديل في «طلباتي» بصيغة الجمع (requests)');
ok(/\(k === 'request' \|\| k === 'requests'\) && parts\[1\] && parts\[2\] === 'edit'/.test(SRC), 'الراوتر بيقبل الصيغتين للـedit');
ok(/return await portalReqEdit\(decodeURIComponent\(parts\[1\]\)\)/.test(SRC), 'شاشة التعديل portalReqEdit بتتنادى فعلًا');

// الحقول بتحمّل من رد السيرفر مش فاضية: القيم جاية من r[key]
const i = SRC.indexOf('async function portalReqEdit(code)');
const seg = SRC.slice(i, i + 4000);
ok(/r = await api\('portal\/requests\/' \+ encodeURIComponent\(code\)\)/.test(seg), 'شاشة التعديل بتقرا الطلب من السيرفر');
ok(/r\[k\] == null \? '' : String\(r\[k\]\)/.test(seg), 'قيم الحقول بتتعبا من بيانات الطلب');

console.log('\norder-draft-lockout-edit: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
