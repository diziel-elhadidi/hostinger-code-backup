'use strict';
// test/SW-JS-404-ON-PROD.test.js — ZERO-CLIENT-NOTIFICATIONS (٢ يناير ٢٠٢٧)
// العيب المقاس على برود: GET https://dashboard.diziel.app/sw.js = 404 («Not found»).
//   عامل الخدمة اتنقل من public/sw.js لـtemplates/sw.js (PROD-STATIC-BYPASS-SW-INDEX)،
//   بس فحص الوجود في server.js لسه بيبص على public/sw.js — فبيرجع 404 قبل ما يوصل لهاندلر
//   /sw.js خالص (الكود بقى ميت). النتيجة: مفيش service worker ⇒ مستحيل أي جهاز يشترك في
//   Web Push ⇒ push_subs = صفر في برود وتيست.
// الاختبار بيثبت: الهاندلر بيتنفذ **قبل** فحص الوجود، وبيقرا من templates/sw.js.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const iSw = SRC.indexOf("if (f === '/sw.js')");
const iGate = SRC.indexOf('if (!full.startsWith(PUB) || !fs.existsSync(full)');
ok(iSw > 0, 'هاندلر /sw.js موجود');
ok(iGate > 0, 'فحص وجود الملف موجود');
ok(iSw > 0 && iGate > 0 && iSw < iGate, 'الهاندلر بيتنفذ قبل فحص الوجود (كان بعده = 404 دايمًا)', { iSw, iGate });

const body = iSw > 0 ? SRC.slice(iSw, iSw + 900) : '';
ok(/templates['"]?\s*,\s*['"]sw\.js|templates\/sw\.js/.test(body) || /path\.join\(__dirname, 'templates', 'sw\.js'\)/.test(body), 'بيقرا القالب من templates/sw.js');
ok(/swcache/.test(body), 'اسم الكاش بيتحسب من محتوى الملف (swcache.render)');
ok(/Service-Worker-Allowed/.test(body), 'بيرجّع هيدر Service-Worker-Allowed: /');
ok(/try\s*\{/.test(body), 'القراءة ملفوفة في try (لو القالب مش موجود ميكسرش السيرفر)');

// الملف نفسه موجود في المستودع
ok(fs.existsSync(path.join(ROOT, 'templates', 'sw.js')), 'templates/sw.js موجود في المستودع');

console.log((fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
