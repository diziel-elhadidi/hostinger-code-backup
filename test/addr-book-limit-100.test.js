'use strict';
// test/addr-book-limit-100.test.js — ADDR-BOOK-LIMIT-100-HIDDEN
//
// السيرفر (portal.js:1670): `if (clientBook(party.code).length >= 100) throw bad('وصلت الحد الأقصى (١٠٠ عنصر)')`.
// الواجهة (public/app.js، بانل «عناوين محفوظة») مكانت بتقول السقف ولا بتقفل الزرار — فالعميل
// بيضيف العنصر الـ١٠١ فياخد رفض بعد المحاولة. الرسالة واضحة، بس الحد مش ظاهر قبلها.
//
// الحارس ده بيثبت إن السقف بقى ظاهر في الواجهة ومربوط بنفس رقم السيرفر.
const fs = require('node:fs');
const path = require('node:path');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

// ١) رقم السيرفر — المصدر
const srv = portal.match(/clientBook\(party\.code\)\.length >= (\d+)/);
t(!!srv, 'السيرفر فيه سقف لعناوين العميل');
const SRV_CAP = srv ? Number(srv[1]) : 0;
t(SRV_CAP === 100, 'سقف السيرفر = ١٠٠', String(SRV_CAP));

// ٢) الواجهة بتستخدم نفس الرقم
const uiCap = app.match(/const _cap = (\d+), _full = list\.length >= _cap;/);
t(!!uiCap, 'الواجهة فيها عدّاد للسقف');
t(uiCap && Number(uiCap[1]) === SRV_CAP, 'رقم الواجهة = رقم السيرفر (مش رقم تاني مكتوب بالغلط)', uiCap ? uiCap[1] : '—');

// ٣) السقف ظاهر للمستخدم + الزرار بيتقفل
t(/الحد الأقصى ' \+ _cap \+ ' عنوان — عندك ' \+ list\.length \+ ' من ' \+ _cap/.test(app), 'السقف والعدّاد مكتوبين للمستخدم');
t(/disabled: _full \|\| null/.test(app), 'زرار الإضافة بيتقفل عند السقف بدل ما يرفض بعد المحاولة');
t(/title: _full \? \('وصلت الحد الأقصى \(' \+ _cap \+ ' عنوان\)'\)/.test(app), 'سبب القفل ظاهر في title الزرار');

// ٤) الرسالة بتاعة السيرفر لسه موجودة (ما اتلغتش)
t(/وصلت الحد الأقصى/.test(portal), 'رسالة السيرفر لسه موجودة كخط دفاع أخير');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
