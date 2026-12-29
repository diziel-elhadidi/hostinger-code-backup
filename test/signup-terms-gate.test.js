'use strict';
// ============================================================================
// أمر-٣٠٥ (٢٤ ديسمبر ٢٠٢٦): بوابة شروط الخدمة عند التسجيل.
// المشكلة: onboard.js كان بيرفض أي تسجيل من غير accept_terms، والتطبيقات المنشورة
// وصفحة المورد مش بتبعته ⇒ التسجيل كله كان هيقف بعد النشر.
// الحل: التسجيل بيمشي، الحساب بيتعلّم terms_need=1، وبوابة في server.js بتطلب
// الموافقة قبل أي خطوة (زي must_change)، و POST /api/terms/accept بيمسحها.
//   node test/signup-terms-gate.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ONB = R('onboard.js'), SERVER = R('server.js'), JOIN = R('public/join.html'),
  PARTNERS = R('public/partners.html'), APP = R('public/app.js'), AGENTJOIN = R('public/agent-join.js');

// ---- ١) السيرفر مبقاش بيرفض التسجيل ----
ok(!/if \(b\.accept_terms !== true\) throw needTerms\(bad\)/.test(ONB), 'onboard.js مبقاش يرمي على غياب accept_terms');
ok(/const _termsOk = \(b\.accept_terms === true\)/.test(ONB), 'الموافقة بقت متغيّر _termsOk مش شرط رفض');
ok(/if \(_termsOk\) recordTerms\(/.test(ONB), 'الموافقة بتتسجل بس لما العميل يبعتها فعلاً');
ok(/UPDATE users SET terms_need=1 WHERE id=/.test(ONB), 'الحساب اللي مبعتش موافقة بيتعلّم terms_need=1');
ok(/\['users', 'terms_need', 'INTEGER'\]/.test(ONB), 'عمود users.terms_need مضاف بالترحيل');

// ---- ٢) البوابة ----
// 2026-12-24 (تعليمات محمد): البوابة بتمنع **إنشاء الطلبات** بس — /api/me والمستندات والرفع لازم تشتغل للمتقدم.
ok(/const _termsBlock = \(Number\(u\.terms_need\) === 1 && method === 'POST'\) && \(\(p\[0\] === 'portal' && p\[1\] === 'requests'\) \|\| \(p\[0\] === 'me' && p\[1\] === 'requests'\)\)/.test(SERVER), 'البوابة بتمنع إنشاء الطلب على المسارين: portal/requests وme/requests (طلب المتقدم)');
ok(!/Number\(u\.terms_need\) === 1 && p\[0\] !== 'terms'/.test(SERVER), 'البوابة مش على كل نداء — مفيش شرط p[0] !== terms القديم');
ok(/u\.must_change,u\.terms_need,u\.prefs,/.test(SERVER), 'terms_need بيوصل مع المستخدم في الجلسة (sessUser) — من غيره البوابة كود ميت');
ok(/const _termsBlock = /.test(SERVER) && /'legal', 'terms'/.test(SERVER), 'terms/accept مسموح لكل الأدوار (بما فيها بوابة وسائق ووكيل)');
ok(/need_terms_accept: true/.test(SERVER), 'رد البوابة فيه need_terms_accept عشان العميل يعرف يفتح شاشة الشروط');
ok(/terms_version: require\('\.\/onboard'\)\.TERMS_VERSION/.test(SERVER), 'رد البوابة فيه إصدار الشروط');

// ---- ٣) مسار الموافقة ----
ok(/p\[0\] === 'terms' && p\[1\] === 'accept' && method === 'POST'/.test(ONB), 'POST /api/terms/accept موجود');
ok(/UPDATE users SET terms_need=0 WHERE id=\?/.test(ONB), 'الموافقة بتمسح terms_need');
ok(/module\.exports = \{ TERMS_VERSION, TERMS_URL/.test(ONB), 'TERMS_VERSION وTERMS_URL متصدّرين');

// ---- ٤) مسارات التسجيل الأربعة: مين بيبعت الموافقة ومين لأ ----
ok(/accept_terms: \$\('terms'\)\.checked/.test(JOIN), 'صفحة التسجيل /join بتبعت accept_terms (مش هتتأثر)');
ok(!/accept_terms/.test(PARTNERS), 'صفحة المورد /partners مش بتبعت accept_terms — السيرفر بيقبلها دلوقتي');
// ٢٩ ديسمبر ٢٠٢٦ (بند SIGNUP-TERMS-NOT-SENT): التطبيق بقى يبعت الموافقة والسيرفر بيسجلها
ok(/accept_terms: v\.accept_terms/.test(APP), 'تسجيل التطبيقات (app.js) بيبعت accept_terms');
ok(/v\.accept_terms !== true/.test(APP), 'والتطبيق بيرفض التسجيل من غير موافقة صريحة على الشروط');
ok(/if \(_termsOk\) recordTerms\(/.test(ONB), 'والسيرفر بيسجل الموافقة على الحساب الجديد (recordTerms)');
ok(/accept_terms: \(v\.accept_terms/.test(AGENTJOIN), 'صفحة الوكيل /agent-join بتبعت accept_terms في الجسم (مش هتتأثر)');

// ---- ٥) وظيفيًا على قاعدة دريل: العمود موجود والعلامة بتتقلب ----
try {
  const drill = require('./_drill').mk('termsgate');
  process.env.DATA_DIR = drill;
  process.env.NODE_ENV = 'test';
  const D = require('../db');
  require('../onboard');   // الترحيل بيعمل عمود users.terms_need مع تحميل الموديول (زي البوت)
  const cols = new Set(D.db.prepare('PRAGMA table_info(users)').all().map((r) => r.name));
  ok(cols.has('terms_need'), 'users.terms_need موجود على قاعدة مبنية من الكود');
  const h = D.hashPw('pw-termsgate');
  D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,terms_need) VALUES(?,?,?,?,?,1,0,1)').run('termsgate', 'tg', 'client', h.salt, h.hash);
  const before = D.db.prepare('SELECT terms_need FROM users WHERE username=?').get('termsgate');
  ok(Number(before && before.terms_need) === 1, 'الحساب بيتعلّم 1 زي ما البوابة بتتوقع');
  D.db.prepare('UPDATE users SET terms_need=0 WHERE username=?').run('termsgate');
  const after = D.db.prepare('SELECT terms_need FROM users WHERE username=?').get('termsgate');
  ok(Number(after && after.terms_need) === 0, 'الموافقة بتصفّر العلامة');
} catch (e) {
  ok(false, 'فحص قاعدة الدريل', e && e.message);
}

console.log('signup-terms-gate: ' + (fails ? fails + ' فشل' : 'كله نجح'));
process.exit(fails ? 1 : 0);
