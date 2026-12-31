// CLIENT-WALLET-UI-PATHS + BOL-RECEIVER-LINK-UI (٢٩ ديسمبر ٢٠٢٦)
// عطل حقيقي على برود: شاشة المحفظة كانت بتنادي /api/wallet (مش مسموح لدور «بوابة»)
//   فالسيرفر بيرجّع 403 «هذه الشاشة غير متاحة لنوع حسابك «بوابة»» — بانر فوق فورمين شغالين ورصيد مش ظاهر.
// والعيب التاني: الراوت POST /api/bol/<bol_no>/receiver-link موجود في bol.js بس مفيش زر في الشاشة بيناديه.
const fs = require('fs'), path = require('path'), assert = require('assert');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const bol = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

ok(app.indexOf("api('portal/wallet'") >= 0, 'قراءة المحفظة لازم تكون portal/wallet');
ok(!/api\('wallet[\/']/.test(app), 'مفيش نداء على /api/wallet البور');
for (const p of ["api('portal/wallet/topup'", "api('portal/wallet/topup/'", "api('portal/wallet/refund'"])
  ok(app.indexOf(p) >= 0, 'نداء ناقص: ' + p);

ok(app.indexOf("/receiver-link'") >= 0, 'زر رابط المستلم بينادي /receiver-link');
ok(app.indexOf("'رابط المستلم'") >= 0, 'عنوان الزر');
ok(bol.indexOf("p[2] === 'receiver-link'") >= 0, 'راوت bol/<no>/receiver-link موجود');
ok(bol.indexOf("require('./bolrecv').create") >= 0, 'الراوت بيولّد التوكن من bolrecv.create');

console.log('PASS client-wallet-ui-paths (' + n + ' checks)');
