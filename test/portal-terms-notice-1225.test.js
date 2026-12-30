'use strict';
// test/portal-terms-notice-1225.test.js — قرار محمد ٢٥ ديسمبر ١١:٠٤م:
// رد حفظ الطلب بيرجّع الشروط اللي اتحفظت فعلًا (من إعدادات الشركة) + «شروط السداد بتتحدد من ديزل»،
// ومش بيرجّع اللي العميل بعته.
const fs = require('fs'); const path = require('path');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/terms_notice: 'شروط السداد بتتحدد من ديزل'/.test(src), '١) الرد فيه رسالة «شروط السداد بتتحدد من ديزل»');
ok(/pay_terms: out\.pay_terms \|\| null/.test(src), '٢) الرد بيرجّع pay_terms المحفوظ مش المُرسل');
ok(/advance_pct: out\.advance_pct/.test(src) && /pay_method: out\.pay_method/.test(src) && /credit_days: out\.credit_days/.test(src), '٣) الرد فيه advance_pct وpay_method وcredit_days المحفوظين');
ok(/client_payfields_rejected/.test(src), '٤) السيرفر لسه بيسجل الرفض (شبكة أمان)');
ok(!/pay_terms: b\.pay_terms/.test(src), '٥) الرد مابيرجّعش قيمة العميل');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 5/5');
