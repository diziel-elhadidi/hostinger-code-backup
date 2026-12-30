'use strict';
// test/ui-122-approval-opens-review.test.js — UI-122
// العيب: في شاشة الموافقات، زرار الاعتماد كان بيفتح نافذة مراجعة للعميل/العربية بس،
// وأي نوع تاني (عروض، نقلات، أطراف…) كان بيعتمد على طول بعد askConfirm من غير ما يفتح الطلب للمراجعة.
// المطلوب: الاعتماد يفتح الطلب للمراجعة دايماً (بياناته + مين أضافه) وبعدين المستخدم يعتمد من جوّه النافذة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('const approve = async (r) => {');
const j = SRC.indexOf('const reject = async (r) =>', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 100, 'دالة الاعتماد موجودة');
ok(!/if \(!role\) \{ if \(await askConfirm/.test(fn), 'مفيش مسار بيعتمد على طول من غير نافذة مراجعة');
ok(/modal\(/.test(fn), 'الاعتماد بيفتح نافذة');
ok(/r\.label/.test(fn) && /r\.sub/.test(fn), 'النافذة بتعرض بيانات الطلب');
ok(/r\.by|r\.created_by|r\.added_by|r\.who/.test(fn), 'النافذة بتعرض مين أضاف الطلب');
ok(/decide\(r, 'approve'/.test(fn), 'الاعتماد لسه بينفّذ من النافذة');
const iModal = fn.indexOf('modal('), iDec = fn.indexOf("decide(r, 'approve'");
ok(iModal > 0 && iDec > iModal, 'التنفيذ جوه النافذة (بعد فتحها)');

console.log('\nui-122: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
