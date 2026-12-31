'use strict';
// CLIENT-TRUCK-DECIDE (٣٠ ديسمبر): الزرار بينادي نفس الراوت — مفيش مسار تاني.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const ca = fs.readFileSync(path.join(ROOT, 'clientapprove.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
ok(app.indexOf("client-approvals/' + encodeURIComponent(row.code) + '/onbehalf'") >= 0, 'زرار الموافقة بينادي client-approvals/<code>/onbehalf');
ok(app.indexOf("client-approvals/' + encodeURIComponent(row.code) + '/reject-onbehalf'") >= 0, 'زرار الرفض بينادي client-approvals/<code>/reject-onbehalf');
ok(!/approve-truck|truck-approve|client-approvals[^'"`]*\/approve['"]/.test(app), 'مفيش راوت جديد مخترع في الواجهة');
ok(/String\(row\.client_ok \|\| ''\) === 'بانتظار موافقة العميل'/.test(app), 'الزرار بيظهر بس لما client_ok = بانتظار');
ok(/p\[2\] === 'reject-onbehalf'/.test(ca) && /p\[2\] === 'onbehalf'/.test(ca) && /p\[0\] !== 'client-approvals'/.test(ca), 'الراوت موجود في clientapprove.js تحت نفس البوابة');
ok(/function rejectOnBehalf/.test(ca) && /function staffOnBehalf/.test(ca), 'الدالتين موجودين');
ok(/client_approve_on_behalf/.test(ca) && /client_truck_reject_onbehalf/.test(ca), 'التدقيق للاتنين موجود');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
