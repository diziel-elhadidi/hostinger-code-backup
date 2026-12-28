'use strict';
// TERMS-ACCEPT-RECORD-V1 (الشاشة) — قرار محمد ٢٨ ديسمبر: قبول شروط الدفع إجباري قبل إرسال الطلب.
// الشاشة لازم: تعرض الشيك بوكس بإصدار الشروط · تقفل زر الإرسال قبل التعليم · تبعت accept_pay_terms.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' :: ' + String(x).slice(0, 160) : '')); } };
let src = '';
try { src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8'); } catch (e) { }
t('TERMS-ACCEPT-SCREEN · ملف الشاشة موجود', !!src, 'public/app.js مش موجود');
t('TERMS-ACCEPT-SCREEN · فيه شيك بوكس «أوافق على شروط الدفع»', /id: 'dz-pay-terms-ok'/.test(src) && /أوافق على شروط الدفع/.test(src), null);
t('TERMS-ACCEPT-SCREEN · الشيك بوكس بيعرض إصدار الشروط الحالي', /PAY-TERMS-v1/.test(src), null);
t('TERMS-ACCEPT-SCREEN · الشيك بوكس عربي وإنجليزي', /I accept the payment terms/.test(src), null);
t('TERMS-ACCEPT-SCREEN · زر الإرسال مقفول قبل التعليم', /const sendBtn = h\('button', \{ class: 'btn', disabled: true, onclick: send \}/.test(src) && /sendBtn\.disabled = !acc\.checked/.test(src), null);
t('TERMS-ACCEPT-SCREEN · الشاشة بتبعت accept_pay_terms مع الطلب', /b\.accept_pay_terms = true/.test(src) && /b\.terms_version = 'PAY-TERMS-v1'/.test(src), null);
const iBody = src.indexOf('b.accept_pay_terms = true');
const iPost = src.indexOf("api('portal/requests', { method: 'POST', body: b })");
t('TERMS-ACCEPT-SCREEN · الحقل داخل نفس جسم الطلب المرسل', iBody > -1 && iPost > iBody, { iBody, iPost });
t('TERMS-ACCEPT-SCREEN · الشيك بوكس مش مخفي', !/dz-pay-terms-ok[^)]*hidden/.test(src) && !/hidden: true[^}]*dz-pay-terms-ok/.test(src), null);
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
