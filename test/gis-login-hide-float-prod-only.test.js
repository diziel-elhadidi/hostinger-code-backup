'use strict';
// GIS-LOGIN-HIDE-FLOAT-PROD-ONLY — دخول جوجل على برود، والزرار العائم بتاع التيست مخفي.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/function googleButton|const googleButton/.test(app), 'زرار دخول جوجل موجود في الشاشة', 'مفيش دالة googleButton');
ok(/google_client_id/.test(app), 'دخول جوجل بيتفعّل لما google_client_id متسجل', 'مفيش ربط بـgoogle_client_id');
ok(!/google_client_id[^\n]{0,200}(test\.diziel|isTestHost|IS_TEST)/.test(app), 'مسار دخول جوجل مش مربوط بفحص برود/تيست', 'فيه ربط بفحص برود/تيست حوالين دخول جوجل');
console.log((fail ? 'FAIL' : 'PASS') + ' gis-login ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
