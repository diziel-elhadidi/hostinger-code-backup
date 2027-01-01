'use strict';
// test/CLIENT-NOTIF-PAGE-ROUTE.test.js — ZERO-CLIENT-NOTIFICATIONS (٢ يناير ٢٠٢٧)
// العيب: جرس العميل في الهيدر بيفتح نافذة فيها زر «صفحة الإشعارات» بيحوّل على #/notifications.
//   الراوتر `portalRoute` مالوش فرع للراوت ده، وقايمة المسارات المسموحة للبوابة (whitelist)
//   في `enterApp` مافيهاش `notifications` — فالراوت بيقع على شاشة الرئيسية في صمت.
//   النتيجة اللي شافها الفحص: العميل عنده عدّاد بس ميقدرش يفتح قايمة الإشعارات.
// الإصلاح: فرع في الراوتر بيرسم `pageNotifications` جوه شل البوابة + الراوت في القايمة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) الراوتر
const iA = SRC.indexOf('async function portalRoute()');
const iB = SRC.indexOf('\n}', iA);
const route = iA > 0 ? SRC.slice(iA, iB) : '';
ok(iA > 0, 'دالة portalRoute موجودة');
ok(/k === 'notifications'/.test(route), 'الراوتر بيعرف #/notifications (كان بيرجع للرئيسية)');
ok(/pageNotifications\(/.test(route), 'الراوتر بيرسم صفحة الإشعارات نفسها اللي بشتغل في تطبيق الموظفين');
ok(/portalShell\(\s*'notifications'/.test(route), 'الصفحة بتترسم جوه شل البوابة (مش شل الموظفين)');

// ٢) القايمة المسموحة للبوابة — قبل كده أي هاش بره القايمة كان بيتمسح لـ#/home
const wl = SRC.match(/else if \(!\/\^#\\\/\(([^)]*)\)\(\\\/\|\$\)\/\.test\(location\.hash\)\)/);
ok(!!wl, 'لقيت قايمة المسارات المسموحة للبوابة');
ok(wl && /notifications/.test(wl[1]), 'notifications مضافة في قايمة مسارات البوابة', wl && wl[1]);

// ٣) سجل الصفحة نفسه: تعليم كمقروء + قايمة + علّم الكل (اللي طلبه محمد: جرس + قايمة + تعليم كمقروء)
const pA = SRC.indexOf('async function pageNotifications(');
const pB = SRC.indexOf('\n}', pA);
const page = pA > 0 ? SRC.slice(pA, pB) : '';
ok(pA > 0, 'دالة pageNotifications موجودة');
ok(/notify\/read/.test(page), 'فيها تعليم كمقروء (POST notify/read)');
ok(/notify\/list/.test(page), 'فيها قراءة القايمة (GET notify/list)');
ok(/notify\/delete/.test(page), 'فيها مسح الإشعار');

// ٤) الجرس نفسه بيتعرض للعميل في شل البوابة (مش بس الموظفين)
const shell = SRC.slice(SRC.indexOf('function portalShell('), SRC.indexOf('function portalShell(') + 4000);
ok(/ntfBell\(\)/.test(shell), 'الجرس موجود في هيدر شل البوابة');

console.log((fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
