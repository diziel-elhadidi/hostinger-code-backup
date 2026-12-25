'use strict';
// test/11b-ui-088-custody-with-trip.test.js — UI-088 (دفعة ١١ب) — حارس انحدار
// العيب الأصلي: «الرحلة بتتفتح بطلب والعهدة بطلب تاني؛ لو العهدة فشلت الرحلة بتفضل مفتوحة من غير عهدة».
// الكود الحالي بيعمل الاتنين في نفس المعاملة (PH-07-F16) — التيست ده بيثبت الترتيب والتراجع.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf("const cust = e === 'operations' && b.custody_new");
const line = i > 0 ? SRC.slice(i, SRC.indexOf('\n', i)) : '';
ok(i > 0, 'السيرفر بيقرا custody_new مع إنشاء النقلة');
ok(/delete b\.custody_new/.test(line), 'custody_new مابيتحفظش كعمود على العملية');
ok(/if \(cust \&\& !M\.entities\.custody\.create\.includes\(u\.role\)\) throw forbid/.test(SRC), 'صلاحية العهدة بتتراجع قبل الإنشاء');

const txA = SRC.indexOf('const code = D.tx(() => {');
const txB = SRC.indexOf('if (e === \'trucks\') NT.newTruck', txA);
const tx = txA > 0 ? SRC.slice(txA, txB) : '';
ok(txA > 0, 'إنشاء البند جوه D.tx');
ok(/if \(cust\) \{ const pc = prepare\('custody'/.test(tx), 'العهدة بتتجهز جوه نفس المعاملة');
ok(/D\.insert\('custody'/.test(tx), 'العهدة بتتكتب جوه نفس المعاملة');
const iTrip = tx.indexOf("D.insert(e, out, u.username)"), iCust = tx.indexOf("D.insert('custody'");
ok(iTrip > 0 && iCust > iTrip, 'العهدة بعد إنشاء النقلة في نفس المعاملة (فشلها يرجّع الاتنين)');
ok(!/try \{[^}]*D\.insert\('custody'/.test(tx), 'مفيش try حوالين كتابة العهدة (الفشل بيطلع ويتراجع)');

console.log('\n11b-ui-088: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
