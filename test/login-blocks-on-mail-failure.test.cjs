'use strict';
// ============================================================================
// test/login-blocks-on-mail-failure.test.cjs — LOGIN-BLOCKS-ON-MAIL-FAILURE
//   العيب: `await CH.send(...)` جوّه /api/login — لو سيرفر الإيميل علّق، طلب الدخول علّق معاه
//   وبعده /api/meta، والتطبيق قعد واقف لحد إعادة التشغيل.
//   الإصلاح: 07c4345 — الإرسال بيتنافس مع مؤقت؛ عدّى السقف ⇒ 503 بدل تعليق، والإرسال بيكمل في الخلفية.
//   الدليل: على fabe3f33 بيفشل، على 07c4345 بيعدي.
//   (فحص مصدر: الدالة جوّه server.js ومش مصدَّرة — السلوك على مستوى الطلب محتاج سيرفر شغّال.)
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

ok(/LOGIN_SEND_TIMEOUT_MS/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: فيه سقف زمني لإرسال كود الدخول', null);
ok(/DIZIEL_LOGIN_SEND_TIMEOUT_MS/.test(SRV) && />=\s*200/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: السقف بيتظبط من البيئة وبحد أدنى ٢٠٠ مللي', null);
ok(/function boundedSend\s*\(/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: boundedSend موجودة', null);
ok(/Promise\.race\(\[run, cap\]\)/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: الإرسال بيتنافس مع مؤقت (مش انتظار مفتوح)', null);
ok(/boundedSend\(\(\) => CH\.send\(u, code, 5\), LOGIN_SEND_TIMEOUT_MS\)/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: مسار الدخول بيستخدم boundedSend على إرسال الكود', null);
ok(!/await CH\.send\(u, code, 5\)(?!.*boundedSend)/.test(SRV.replace(/boundedSend\(\(\) => CH\.send\(u, code, 5\), LOGIN_SEND_TIMEOUT_MS\)/g, '')), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: مفيش await مفتوح على إرسال الكود', null);
ok(/login_otp_send_timeout/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: انتهاء المهلة بيتسجل في التدقيق', null);
ok(/أخد وقت أطول من المسموح/.test(SRV), 'LOGIN-BLOCKS-ON-MAIL-FAILURE: رسالة 503 بتفرّق بين «مهلة» و«فشل إرسال»', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
