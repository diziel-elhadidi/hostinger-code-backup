'use strict';
// test/CLIENT-PRICE-APPROVAL-NO-UI.test.js — زرار «اعتماد سعر العميل» في الواجهة.
// البند: المسار موجود على السيرفر (offers/<كود>/price-approve) ومفيش زرار في الواجهة،
// فالطلبات كانت تقف على 400 «سعر العميل لسه ماوافقش عليه مدير الحساب».
// قرار محمد ٢٩ ديسمبر ٢٠٢٦: الاعتماد لـacc_mgr وadmin، ومفيش أي تغيير في قواعد القراءة.
const fs = require('fs'), path = require('path');
let okc = 0, bad = 0;
const ok = (c, m, x) => { if (c) { okc++; console.log('✓ ok ' + m); } else { bad++; console.log('✗ FAIL ' + m + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const PA = R('priceapprove.js'), APP = R('public/app.js');

ok(/const ROLES = \['acc_mgr', 'admin'\]/.test(PA), '١) أدوار الاعتماد: مدير الحسابات + مدير النظام');
ok(/const canApprove = \(u\) =>/.test(PA) && /ROLES\.includes/.test(PA), '٢) الحارس canApprove بيقرا من ROLES');
ok(/if \(!canApprove\(u\)\)/.test(PA), '٣) مسار POST بيرفض غير المعتمدين');
ok(/price-approve/.test(PA), '٤) المسار offers/<كود>/price-approve');
ok(/INSERT INTO offer_price_approvals\(offer, price, unit_price, by, at, note\)/.test(PA), '٥) الاعتماد بيتكتب صف في offer_price_approvals (by · at · note)');

ok(/const canApprovePrice = \(u\) =>/.test(APP), '٦) دالة الواجهة canApprovePrice موجودة');
ok(/\['admin', 'acc_mgr'\]\.includes\(String\(u\.role/.test(APP), '٧) الواجهة بتظهر الزرار لـadmin وacc_mgr');
ok(/key === 'offers' && canApprovePrice\(me_\)/.test(APP), '٨) الزرار على صف الطلب لما المستخدم يقدر يعتمد');
ok(/offers\/' \+ encodeURIComponent\(row\.code\) \+ '\/price-approve'/.test(APP), '٩) الزرار بينادي مسار الاعتماد بنفس كود الطلب');
ok(/method: 'POST', body: \{ note \}/.test(APP), '١٠) الاعتماد بيتبعت POST بالملاحظة');
ok(/if \(s\.approved\)/.test(APP), '١١) لو معتمد بالفعل بيقول مين وامتى بدل ما يعتمد تاني');
ok(/CLIENT-PRICE-APPROVAL-NO-UI/.test(APP), '١٢) البند موثّق في الكود');
console.log('\nCOUNTER ok=' + okc + ' bad=' + bad);
process.exit(bad ? 1 : 0);
