'use strict';
// RECEIPT-LANG-RULES (سلوك) — الإيصال يطبع بلغة العميل: عربي للعميل العربي، والاتنين لو طلب إنجليزي،
// والملغى بيطبع بكلمة «ملغى». البند مابيتقفلش بدليل نصي (grep) — الفحص ده بينادي الدوال فعلاً.
const RT = require('../receipttext.js');
const UI = require('../public/depositreceipts-ui.js');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok RECEIPT-LANG-RULES(سلوك): ' + l); } else { fail++; console.log('x RECEIPT-LANG-RULES(سلوك): ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };

const arRow = { code: 'DR-2026-000001', party_name: 'شركة النيل', amount: '1,234.50', currency: 'EGP', status: 'معتمد', received_at: '2026-12-28' };
const arVoid = { code: 'DR-2026-000002', party_name: 'شركة النيل', amount: '500', currency: 'EGP', status: 'ملغى', void_reason: 'خطأ في التحصيل' };
const enRow = { code: 'DR-2026-000003', party_name: 'Acme Logistics', amount: '900', currency: 'EGP', status: 'approved' };

const ar = RT.render(arRow, { kind: 'deposit', party: 'ar' });
ok('عميل عربي ⇒ عربي بس', ar.join(' ').indexOf('إيصال') > -1 && !/Receipt|Client:|Amount:/.test(ar.join(' ')), ar.join(' | '));
ok('عميل عربي: المبلغ زي ما جه من غير تقريب', ar.join(' ').indexOf('1,234.50 EGP') > -1, ar.join(' | '));
ok('الملغى بيطبع «ملغى» + السبب', RT.render(arVoid, { kind: 'deposit', party: 'ar' }).join(' ').indexOf('ملغى') > -1 && RT.render(arVoid, { kind: 'deposit', party: 'ar' }).join(' ').indexOf('خطأ في التحصيل') > -1);
const en = RT.render(enRow, { kind: 'deposit', party: 'en' });
ok('عميل إنجليزي ⇒ عربي + إنجليزي', /ديبوزيت/.test(en.join(' ')) && /Deposit receipt/.test(en.join(' ')) && /Client:/.test(en.join(' ')), en.join(' | '));
ok('الملغى بالإنجليزي Void', RT.render({ status: 'void', code: 'X' }, { kind: 'deposit', party: 'en' }).join(' ').indexOf('Void') > -1);
ok('مفيش لغة على العميل ⇒ عربي (الافتراضي)', RT.render(arRow, { kind: 'deposit' }).join(' ').indexOf('إيصال') > -1 && !/Receipt/.test(RT.render(arRow, { kind: 'deposit' }).join(' ')));
ok('paymentreceipts بيعرض text()', typeof require('../paymentreceipts.js').text === 'function');
ok('depositreceipts بيعرض text()', typeof require('../depositreceipts.js').text === 'function');

// الشاشة بنفس القاعدة
const uiAr = UI.receiptLines(arRow, 'ar');
ok('الشاشة: عربي بس للعميل العربي', uiAr.join(' ').indexOf('إيصال ديبوزيت') > -1 && !/Deposit receipt/.test(uiAr.join(' ')), uiAr.join(' | '));
const uiEn = UI.receiptLines(enRow, 'en');
ok('الشاشة: الاتنين للعميل الإنجليزي', /إيصال ديبوزيت/.test(uiEn.join(' ')) && /Deposit receipt/.test(uiEn.join(' ')), uiEn.join(' | '));
ok('الشاشة: الملغى بكلمة «ملغى»', UI.receiptLines({ code: 'D2', status: 'ملغاة', void_reason: 'سبب' }, 'ar').join(' ').indexOf('ملغى') > -1);

console.log('RECEIPT-LANG-RULES(سلوك): ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
