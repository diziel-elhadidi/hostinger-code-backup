'use strict';
// test/price-approval-deadlock-1230.test.js — PRICE-APPROVAL-DEADLOCK (٣٠ ديسمبر ٢٠٢٦)
// العيب: التسعير كان مرفوض لحد approval='معتمد'، والاعتماد الوحيد (offers-accept) بيرفض لو price<=0
// ⇒ أي عرض اتعمل من غير سعر مالوش أي مسار يتسعّر. القرار (محمد ٣٠/١٢، عبر main):
//   التسعير قبل الاعتماد مسموح لأي حد عنده صلاحية كتابة على العروض، والاعتماد يتحقق من السعر مش العكس.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) pass++; else fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); };

const OF = fs.readFileSync(path.join(ROOT, 'orderflow.js'), 'utf8');
const i = OF.indexOf('function pricingBlocker(');
const body = i >= 0 ? OF.slice(i, OF.indexOf('\n}', i) + 2) : '';
ok('دالة pricingBlocker موجودة', !!body);
ok('التسعير مابقاش بيشترط approval=معتمد', !/approval[^\n]*!==\s*APPROVED/.test(body), body.match(/approval[^\n]*APPROVED/g));
ok('الشرط القديم (رسالة «مفيش تسعير قبل الاعتماد») اتشال', OF.indexOf('مفيش تسعير قبل الاعتماد') === -1);
ok('القرار مكتوب في الكود بالتاريخ', /PRICE-APPROVAL-DEADLOCK/.test(OF) && /٣٠ ديسمبر ٢٠٢٦/.test(OF));
ok('بوابة توزيع المبيعات لسه بتشترط الاعتماد (اتسعير ≠ توزيع)', /مفيش توزيع مبيعات قبل الاعتماد/.test(OF));
ok('بوابة وثائق العميل لسه في التسعير', /DOCS_PASSED/.test(body));
ok('التسعير لسه بيتطلب موزّع مبيعات', /sales_emp/.test(body));

const AC = fs.readFileSync(path.join(ROOT, 'offers-accept.js'), 'utf8');
ok('الاعتماد لسه بيتحقق من السعر (price>0)', /Number\(_pr && _pr\.price\) > 0/.test(AC));
ok('الاعتماد لسه بيكتب approval=معتمد في مكان واحد', (AC.match(/approval='معتمد'/g) || []).length === 1);

console.log('PRICE-APPROVAL-DEADLOCK pass=' + pass + ' fail=' + fails.length);
for (const f of fails) console.log('x ' + f);
process.exit(fails.length ? 1 : 0);
