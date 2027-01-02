'use strict';
// DEF-001 — الواجهة كانت بتقول «جاهز للإرسال» والسيرفر يرفض بسبب حالة الحساب.
// الإصلاح: راوت قراءة بنفس الحراس + الواجهة بتفحص قبل الإرسال. الحراس ما اتغيّروش.
const fs = require('node:fs'); const path = require('node:path');
let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const rd = (f) => { try { return fs.readFileSync(path.join(R, f), 'utf8'); } catch (e) { return ''; } };
const po = rd('portal.js'), app = rd('public/app.js');

console.log('\n=== ١) الراوت موجود وبيرجّع blockers');
ok(/method === 'GET' && p\[1\] === 'request-readiness'/.test(po), 'GET portal/request-readiness معرّف');
ok(/ok: blockers\.length === 0, blockers: blockers/.test(po), 'الرد فيه ok + blockers');
ok(/kind: 'collect', code: Number\(e\.status\) \|\| 400/.test(po), 'المتأخرات ⇒ blocker من نوع collect بالكود');
ok(/kind: 'legal', code: 403/.test(po), 'النصوص القانونية ⇒ blocker legal ٤٠٣');
ok(/kind: 'perm', code: 403/.test(po), 'الصلاحية ⇒ blocker perm ٤٠٣');

console.log('\n=== ٢) نفس حراس السيرفر — مفيش نسخة تانية من المنطق');
ok(/require\('\.\/collect'\)\.guardOrThrow\(xr\.p\.code, u, \{\}\)/.test(po), 'بيستخدم collect.guardOrThrow نفسه');
ok(/firstRequestLegalGate\(u\)/.test(po), 'بيستخدم firstRequestLegalGate نفسه');
ok(/OT\.permsForAccount\(u, xr\)\.request !== true/.test(po), 'بيستخدم permsForAccount نفسه');

console.log('\n=== ٣) مسار الإنشاء ما اتغيّرش (مفيش تخفيف)');
ok(/catch \(e\) \{ if \(e && e\.status === 400\) throw bad\(e\.message\); throw e; \}/.test(po), 'الإنشاء لسه بيرمي على المتأخرات');
ok(/if \(fl == null \|\| fg == null\) throw bad\('حدد نقطة التحميل على الخريطة — إجبارية\.'\)/.test(po), 'شرط نقطة الخريطة زي ما هو');
ok((po.match(/function firstRequestLegalGate/g) || []).length === 1, 'firstRequestLegalGate نسخة واحدة');

console.log('\n=== ٤) الواجهة بتفحص قبل الإرسال');
const iReady = app.indexOf("api('portal/request-readiness')");
const iPost = app.indexOf("api('portal/requests', { method: 'POST'");
ok(iReady > 0, 'الواجهة بتنادي راوت الجهوزية');
ok(iReady > 0 && iPost > 0 && iReady < iPost, 'النداء قبل POST فعلاً', { iReady, iPost });
ok(/_bl\.length/.test(app) && /return;/.test(app.slice(iReady, iReady + 900)), 'لو فيه مانع بيوقف الإرسال');
ok(/مش هينفع نرسل الطلب دلوقتي/.test(app), 'رسالة واضحة للعميل مش شريط فاضي');
ok(/b\.href \? h\('a'/.test(app), 'كل مانع معاه لينك حل');
ok(/تعذّر الفحص ⇒ نكمل: السيرفر لسه الحارس/.test(app), 'لو الفحص نفسه فشل ⇒ مفيش منع كاذب');

console.log('\n' + (FAILS.length ? '✗ فشل ' + FAILS.length + ' / نجح ' + PASS : '✓ كله نجح — ' + PASS + ' فحص'));
process.exit(FAILS.length ? 1 : 0);
