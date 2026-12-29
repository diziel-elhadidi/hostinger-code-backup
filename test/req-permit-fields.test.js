'use strict';
// ============================================================================
// test/req-permit-fields.test.js — REQ-PERMIT-FIELDS (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: فورم طلب العميل ناقصه «رقم التصريح» و«صلاحية التصريح» — موجودين في فورم التشغيل بس.
//   (اتنقلوا لفورم التشغيل بقرار UI-127، والتصريح بيتصدر للعميل نفسه فطلبُه كان بينزل ناقص.)
//   اللي الفحص بيثبته:
//     (١) الحقلين موجودين في فورم طلب العميل
//     (٢) التحقق بيرفض الطلب لو «تصريح مطلوب» والرقم/الصلاحية ناقصين
//     (٣) السيرفر بيقبل الحقلين ويحفظهم على الطلب (قايمة حقول البوابة)
//     (٤) فورم التشغيل لسه فيه الحقلين (مفيش حاجة اتشالت)
//   node test/req-permit-fields.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

// ---------- ١) الحقلين في فورم العميل ----------
ok(/fld\('permit_no', 'رقم التصريح'/.test(app), '١) فورم طلب العميل فيه «رقم التصريح»');
ok(/fld\('permit_exp', 'صلاحية التصريح'/.test(app), '١) فورم طلب العميل فيه «صلاحية التصريح»');
ok(!/رقم وصلاحية التصريح اتنقلوا لفورم التشغيل/.test(app), '١) التعليق اللي كان بيقول إنهم في التشغيل بس اتشال');

// ---------- ٢) التحقق ----------
ok(/if \(w\.permit_req && w\.permit_req\.value === 'مطلوب'\)/.test(app), '٢) التحقق بيتفعّل لما التصريح مطلوب');
ok(/miss\.push\('رقم التصريح'\)/.test(app) && /miss\.push\('صلاحية التصريح'\)/.test(app), '٢) الرقم والصلاحية بيدخلوا قايمة الناقص');
ok(!/if \(!w\.permit_no && !w\.permit_exp\) return miss;/.test(app), '٢) البوابة القديمة اللي كانت بتتخطى الفحص اتشالت');

// ---------- ٣) السيرفر بيقبل الحقلين ----------
const lists = (portal.match(/'permit_no',\s*\n\s*'permit_exp'/g) || []).length;
ok(lists >= 2, '٣) قوايم حقول البوابة (قراءة/كتابة) فيها permit_no وpermit_exp', 'matches=' + lists);

// ---------- ٤) فورم التشغيل لسه فيه الحقلين ----------
ok(/fld\('permit_no', \(\) => txt\('permit_no'\)\)/.test(app), '٤) فورم التشغيل لسه فيه رقم التصريح');
ok(/fld\('permit_exp', \(\) => \(w\.permit_exp = h\('input', \{ type: 'date' \}\)\)\)/.test(app), '٤) فورم التشغيل لسه فيه صلاحية التصريح');

console.log('\nREQ-PERMIT-FIELDS: ' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
