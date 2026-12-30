'use strict';
// ============================================================================
// UI-021 / UI-022 / UI-024 (2026-12-22) — صفحات عامة: أسعار استرشادية وحاسبة مقفولة وتتبع
//   UI-021: /calculator بتعرض رقم واحد بدل «من X إلى Y» (السعر استرشادي)
//   UI-022: لما الحاسبة مقفولة كانت بتطبع سعر مكتوب باليد كأنه سعر معلن
//   UI-024: /w/<token> و /track/<code> بيتقدّموا من private/trackpub.html — والملف كان بره git
//   node test/ux-021-024.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const APP = rd('public/app.js');

// UI-021 — نطاق
ok(/q\.low !== undefined && q\.high !== undefined && \+q\.low !== \+q\.high/.test(APP), 'UI-021: الحاسبة بتفحص q.low/q.high قبل العرض');
ok(/من \$\{pcMoney\(q\.low\)\} إلى \$\{pcMoney\(q\.high\)\} جنيه/.test(APP), 'UI-021: النص المعروض «من X إلى Y جنيه»');

// UI-022 — مفيش سعر مكتوب باليد لما الحاسبة مقفولة
ok(!/مثال معلن: القاهرة ← أسيوط/.test(APP), 'UI-022: السعر المكتوب باليد اتشال من صفحة الحاسبة');
ok(/الحاسبة مش متاحة دلوقتي/.test(APP), 'UI-022: رسالة «الحاسبة مش متاحة دلوقتي»');
ok(/href: '\/quote'/.test(APP), 'UI-022: زرار/لينك «اطلب عرض سعر» على /quote');

// UI-024 — trackpub.html داخل git
ok(fs.existsSync(path.join(ROOT, 'private/trackpub.html')), 'UI-024: private/trackpub.html موجود في الشجرة');
// محدّث 22/12 — أمر محمد 052: public/trackpub.html اتحذف (كان منشور للعامة)، فالمطلوب غيابه مش تطابقه.
ok(!fs.existsSync(path.join(ROOT, 'public', 'trackpub.html')), 'UI-024: public/trackpub.html مش موجود (اتنقل لـprivate بأمر 052)');
ok(fs.statSync(path.join(ROOT, 'private', 'trackpub.html')).size > 5000, 'UI-024: private/trackpub.html فيه محتوى حقيقي (مش ملف فاضي)');
const SRV = rd('server.js');
ok(/path\.join\(__dirname, 'private', 'trackpub\.html'\)/.test(SRV), 'UI-024: السيرفر بيقدّم من private/trackpub.html (المسار اللي بقى موجود)');


// UI-023 — /join?c= فيه خطوة كود حقيقية (كان بيقول «اكتب الكود» من غير خانة)
const JOIN = rd('public/join.html');
ok(/id="otpcode"/.test(JOIN), 'UI-023: خانة كود ٦ أرقام في صفحة الدعوة');
ok(/id="otpgo"/.test(JOIN) && /id="otpresend"/.test(JOIN), 'UI-023: زرار «أكّد» و«ابعته تاني»');
ok(/api\/login/.test(JOIN) && /otp: v/.test(JOIN), 'UI-023: التأكيد بينادي /api/login بالكود');
ok(/api\/signup\/resend/.test(JOIN), 'UI-023: «ابعته تاني» بينادي /api/signup/resend');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
