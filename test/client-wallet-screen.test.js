'use strict';
// ============================================================================
// CLIENT-WALLET — المحفظة كميزة في البوابة (الشاشة والمدخل)
//
//   - عنصر «المحفظة» في تنقل العميل، وبيظهر بس لما السيرفر يقول المحفظة متاحة.
//   - راوت #/wallet بيروح لشاشة المحفظة (مش شاشة تانية).
//   - الشاشة بتقرا من نفس المسارات (wallet · wallet/topup · wallet/refund) وبتحذّر إن الرصيد
//     مايتحركش قبل تأكيد الحسابات.
//   - مفيش فيزا في اختيارات الشحن على الشاشة (قرار محمد).
//
// التشغيل: node test/client-wallet-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

ok('عنصر المحفظة في التنقل', /items\.push\(\['wallet', 'المحفظة'/.test(app), 'missing nav');
ok('العنصر مربوط بعلامة السيرفر (hm.wallet.available)', /hm\.wallet && hm\.wallet\.available/.test(app), 'missing guard');
ok('راوت #/wallet للعميل', /k === 'wallet' && hm\.kind === 'client'\) return await portalWallet\(\)/.test(app), 'missing route');
ok('شاشة المحفظة موجودة', /async function portalWallet\(\)/.test(app), 'missing function');
// المسار بقى تحت بادئة البوابة (/api/portal/wallet — portal.js:1707)، والفحص كان بيدوّر على المسار القديم.
ok('الشاشة بتقرا من /wallet', /api\('portal\/wallet'\)/.test(app), 'missing api call');
ok('الشحن بيروح wallet/topup', /api\('portal\/wallet\/topup'/.test(app), 'missing topup call');
ok('الاسترجاع بيروح wallet/refund', /api\('portal\/wallet\/refund'/.test(app), 'missing refund call');
ok('تحذير إن الرصيد بعد تأكيد الحسابات', /بعد تأكيد الحسابات/.test(app), 'missing warning');
ok('مفيش فيزا في الشاشة', !/فيزا/.test(app.slice(app.indexOf('async function portalWallet'), app.indexOf('async function portalWallet') + 6000)), 'visa found');

console.log('\nCLIENT-WALLET: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
