'use strict';
// M20 ثابت: التحويل والمخالصة بيرجّعوا الرد المحفوظ لنفس Idempotency-Key (والإيصال portal/payments كان عنده idem.once أصلًا).
const fs = require('fs'), path = require('path'); const fail = [];
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const [f, ep] of [['paytransfer.js', 'portal/transfer'], ['linking.js', 'links/settlement']]) { const s = rd(f); if (!new RegExp("prior\\(u\\.id, '" + ep + "'").test(s) || !new RegExp("save\\(u\\.id, '" + ep + "'").test(s)) fail.push(f + ': idem ناقص'); }
if (!/_IDMp\.once\(_ikp, 'portal\/payment'/.test(rd('portal.js'))) fail.push('الإيصال فقد idem.once');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK m20 3 static checks');
