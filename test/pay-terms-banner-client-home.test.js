'use strict';
// ============================================================================
// test/pay-terms-banner-client-home.test.js — PAY-TERMS-ACCEPT-AT-ORDER (٢٩ ديسمبر ٢٠٢٦)
//
//   اللي كان: البانر وشيت «شروط الدفع» موجودين في الكود، بس متركّبين في الهوم العام
//   (portalHome) — وهوم العميل الحالي هو portalHomeClient، وكان بيرسم portalShell
//   من غير termsBox ⇒ العميل مكانش بيشوف البانر ولا يقدر يوافق من الرئيسية.
//
//   اللي هنا: (١) البانر متركّب في هوم العميل الحالي، (٢) الإرسال بيتوقف قبل نداء
//   portal/requests لو فيه قبول مطلوب غير مسجل، وبيعرض شروط الدفع بنفس نص الرفض.
//   القرار نفسه (مين محتاج يوافق) من السيرفر: GET /api/pay-terms → accepted.
//   node test/pay-terms-banner-client-home.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ---- ١) هوم العميل الحالي ----
const at = SRC.indexOf('function portalHomeClient()');
ok(at > 0, 'portalHomeClient موجودة');
let body = '';
if (at > 0) {
  const end = SRC.indexOf('\nfunction ', at + 10);
  body = SRC.slice(at, end > at ? end : at + 60000);
}
ok(body.indexOf("api('pay-terms')") > -1, 'الهوم بيقرا حالة القبول من السيرفر');
ok(body.indexOf('payTermsSheet(') > -1, 'والشيت بتفتح من جوه الهوم');
ok(body.indexOf("portalShell('home', termsBox,") > -1, 'والبانر (termsBox) متركّب في portalShell للهوم الحالي');
ok(!/portalShell\('home', \.\.\.\(reviewBar/.test(body), 'مفيش نسخة قديمة من النداء من غير termsBox');

// ---- ٢) الإرسال بيتوقف قبل القبول ----
const iSend = SRC.indexOf('const send = async () => {');
const iGuard = SRC.indexOf("if (_pt && _pt.accepted === false)");
const iPost = SRC.indexOf("api('portal/requests'", iSend > 0 ? iSend : 0);
ok(iSend > 0, 'دالة إرسال الطلب موجودة');
ok(iGuard > iSend, 'بوابة القبول جوه دالة الإرسال');
ok(iPost > iGuard, 'والبوابة قبل نداء portal/requests', JSON.stringify([iSend, iGuard, iPost]));
ok(SRC.indexOf("err.textContent = tr('لازم توافق على شروط الدفع قبل إرسال الطلب") > iGuard, 'وبتكتب نص الرفض في مكان الخطأ');
ok(SRC.indexOf('payTermsSheet(_pt)') > iGuard, 'وبتفتح شروط الدفع للموافقة');

// ---- ٣) الشيت نفسه لسه بيبعت الموافقة للسيرفر ----
ok(SRC.indexOf('function payTermsSheet(') > -1, 'شيت شروط الدفع موجود');
ok(SRC.indexOf("api('pay-terms/accept'") > -1, 'والشيت بيبعت الموافقة للسيرفر');

console.log('\npay-terms-banner-client-home: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
