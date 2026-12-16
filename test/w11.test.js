'use strict';
// W11: فورم «طلب نقل جديد» ما يبعتش حقول السيرفر بيرفضها («حقول مش معروفة في الطلب»).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const BAD = ['custody_amount', 'settle_amount', 'pay_notes', 'from_point_name', 'to_point_name'];
const fail = [];
for (const k of BAD) { if (new RegExp('\\bb\\.' + k + '\\s*=').test(src)) fail.push('الفورم لسه بيحط ' + k + ' في جسم الطلب'); if (new RegExp("b\\[\\s*'" + k + "'\\s*\\]\\s*=").test(src)) fail.push('الفورم لسه بيحط b[' + k + ']'); }
if (!/api\('portal\/requests', \{ method: 'POST', body: b \}\)/.test(src)) fail.push('مسار الإرسال مش موجود زي ما متوقع (portal/requests)');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK w11', BAD.length, 'fields absent from request body');
