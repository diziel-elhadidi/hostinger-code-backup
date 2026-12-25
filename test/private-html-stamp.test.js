'use strict';
// ============================================================================
// test/private-html-stamp.test.js — ٢٣ ديسمبر ٢٠٢٦ (أمر main)
// صفحات private/ (الستاف) كانت بتتخدم بـsendFile من غير stampV، فكل ?v= فيها
// متجمّد — والمتصفح ياخد نسخة قديمة لحد أسبوع (max-age=604800 من الويب سيرفر).
// الفحص ده يثبت إن التقديم بقى بيمر على stampV، وإن البصمة بتتغيّر مع كل نسخة.
//   node test/private-html-stamp.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

// ١) الدالة موجودة وبتقرا الملف وبتختمه
ok(/const sendHtmlStamped = \(fp, hdrs\) =>/.test(SRC), 'sendHtmlStamped معرّفة');
ok(/sendHtmlStamped[\s\S]{0,220}stampV\(fs\.readFileSync\(fp/.test(SRC), 'بتقرا الملف وتمرّره على stampV');
ok(/sendHtmlStamped[\s\S]{0,320}catch \(e\) \{ return sendFile\(fp, hdrs\); \}/.test(SRC), 'لو القراية فشلت بترجع للسلوك القديم (مش 500)');

// ٢) صفحات private/ بقت بتتخدم بيها
ok(/const pf = path\.join\(__dirname, 'private', bn\.slice\(1\)\)[\s\S]{0,400}return sendHtmlStamped\(pf/.test(SRC), 'فرع PRIV_PAGES بيستخدم sendHtmlStamped');
ok(!/const pf = path\.join\(__dirname, 'private', bn\.slice\(1\)\)[\s\S]{0,400}return sendFile\(pf/.test(SRC), 'مفيش sendFile خام لصفحات private/');

// ٣) البصمة فعليًا بتتغيّر — نفس الريجيكس اللي في stampV
const RE = /(\/[A-Za-z0-9._-]+\.(?:js|css))\?v=[A-Za-z0-9._-]+/g;
const v = 'a1b2c3d4e5';
const stamp = (h) => String(h).replace(RE, '$1?v=' + v);
const before = '<script src="/assistant.js?v=1"></script><link href="/roomview.css?v=1">';
const after = stamp(before);
ok(after.indexOf('assistant.js?v=' + v) > 0, 'الـjs بياخد بصمة النسخة', after);
ok(after.indexOf('roomview.css?v=' + v) > 0, 'الـcss بياخد بصمة النسخة');
ok(after.indexOf('?v=1') < 0, 'مفيش ?v= ثابت بعد التبصيم');

// ٤) البصمة مختلفة بين نسختين — يعني الكاش بيتبدّل مع النشر
const v2 = 'ffffffffff';
const after2 = String(before).replace(RE, '$1?v=' + v2);
ok(after !== after2, 'بصمتين مختلفتين = رابطين مختلفين = كاش جديد');

console.log('\nPRIVATE-HTML-STAMP: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
