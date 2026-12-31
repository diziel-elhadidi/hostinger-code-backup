'use strict';
// test/ui-328.test.js — بند UI-328: inputmode="latin" قيمة مش موجودة، وصفحة التحقق مش بتقرا ?code=
//
// العيب القديم: خانة كود التحقق في verify.html وpod-verify.html كانت inputmode="latin" — قيمة
// مش معرّفة في HTML، فالمتصفح بيتجاهلها ويفتح كيبورد افتراضي. وصفحة verify.html كانت بتتجاهل
// ?code= اللي جاي من الرسالة/الـQR، فالزائر بيكتب الكود بإيده.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ٣١ ديسمبر ٢٠٢٦: سكربت الصفحتين انتقل لملفات inline منفصلة (public/_inline/…)، والفحص كان
//   بيقرا الـHTML لوحده فكان بيدوّر على كود مش هناك. بنقرا الصفحة + سكربتها الـinline مع بعض.
const _rd = (f) => { try { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch (e) { return ''; } };
const V = _rd('public/verify.html') + '\n' + _rd('public/_inline/public--verify-1.js');
const P = _rd('public/pod-verify.html') + '\n' + _rd('public/_inline/public--pod-verify-1.js');
const VALID = ['none', 'text', 'tel', 'url', 'email', 'numeric', 'decimal', 'search'];

ok(!/inputmode="latin"/.test(V + P), 'UI-328: مفيش inputmode="latin" (قيمة غير معرّفة)');
const m = /<input id="code"[^>]*inputmode="([^"]+)"/.exec(V);
ok(!!m && VALID.includes(m[1]), 'UI-328: inputmode في verify.html قيمة معرّفة', m ? m[1] : 'none');
const m2 = /<input id="code"[^>]*inputmode="([^"]+)"/.exec(P);
ok(!!m2 && VALID.includes(m2[1]), 'UI-328: inputmode في pod-verify.html قيمة معرّفة', m2 ? m2[1] : 'none');

ok(/new URLSearchParams\(location\.search\)\.get\('code'\)/.test(V), 'UI-328: verify.html بتقرا ?code= من الرابط');
ok(/code\.value = q;\s*go\.click\(\)/.test(V), 'UI-328: الكود اللي في الرابط بيتحط ويتحقق منه أوتوماتيك');
ok(/new URLSearchParams\(location\.search\)\.get\('code'\)/.test(P), 'UI-328: pod-verify.html لسه بتقرا ?code=');

console.log((fail ? 'FAIL' : 'OK') + ' ui-328 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
