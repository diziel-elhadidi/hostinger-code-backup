'use strict';
// UI-192: أزرار الطلب بتفتح نموذج الطلب من غير حساب (/quote.html) — مش إنشاء حساب إجباري.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
console.log('UI-192 — طلب من غير حساب');
t(/href: '\/quote\.html' \}, 'اطلب رحلة — من غير حساب'/.test(app), 'زرار «اطلب رحلة» بيفتح نموذج /quote.html');
t(/style: 'width:100%', href: '\/quote\.html' \}, 'اطلب الرحلة — من غير حساب'/.test(app), 'زرار «اطلب الرحلة» في الحاسبة كذلك');
t(/href: '\/quote\.html' \}, SITE \? 'اطلب رحلة — من غير حساب'/.test(app), 'الهيدر فيه لينك مباشر للنموذج');
t(/أو اعمل حساب عميل/.test(app), 'إنشاء الحساب لسه متاح كخيار جنبه (مفيش ميزة اتشالت)');
t(/showSignup\('client'\)/.test(app), 'دالة إنشاء الحساب لسه شغالة');
const n = (app.match(/href: '\/quote\.html'/g) || []).length;
t(n >= 3, 'النموذج متربط من أكتر من مكان (' + n + ')');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
