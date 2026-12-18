'use strict';
// test/itperms-157.test.cjs — بند ١٥٧: منح الأقسام المقفولة لأدمن بعينه (itperms.js).
// الدليل القديم كان grep فقط (وجود النص 'admin_grants' في الكود) — صفر منح مسجّلة فعليًا وقت الفحص.
// هنا فحص تشغيلي حقيقي: يمنح قسم فعليًا لأدمن حقيقي عبر itperms.grant()، ويتحقق إن itperms.has()
// بيرجع نتيجة مختلفة قبل/بعد المنحة — مرورًا بالمسار الحقيقي (caps.grant، مش كتابة مباشرة في admin_grants).
// شرط الفشل: لو itperms.has(admin,'backup') فضل false بعد منحة صريحة، أو لو قسم 'mail' (owner-only) قبل منحة
// بالمخالفة للقاعدة، أو لو revoke() ما قفلش الوصول تاني — الاختبار يفشل.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', '.testdata-itperms157');
const OWN = !process.env.DATA_DIR;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const IT = require('../itperms');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ---- تجهيز: أدمن عادي (مش مالك) ----
D.db.prepare("INSERT INTO users(username,name,role,active,created_at) VALUES('admin1','أدمن واحد','admin',1,?)").run(new Date().toISOString());
const admin1 = { username: 'admin1', role: 'admin' };

// بما إن مفيش حساب مالك مسجل، ownerNames() فاضية و isOwner(admin1) = false — admin1 يمر بمسار caps العادي فعليًا
ok(!IT.isOwner(admin1), 'admin1 مش مالك (مفيش حساب مالك مسجّل)');

// ---- قبل أي منحة: القسم مقفول ----
ok(IT.has(admin1, 'backup') === false, 'قبل المنحة: has(admin1,"backup") = false');
ok(typeof IT.need(admin1, 'backup') === 'string' && IT.need(admin1, 'backup').includes('مقفول'), 'need() بيرجع رسالة رفض واضحة قبل المنحة');

// ---- منح فعلي عبر itperms.grant (المسار الحقيقي اللي بينادي caps.grant داخليًا) ----
const g = IT.grant('owner-test', 'admin1', 'backup');
ok(g && g.ok === true && typeof g.expires_at === 'string', 'grant() رجع ok مع تاريخ انتهاء', JSON.stringify(g));

// ---- بعد المنحة: لازم يبقى مسموح فعليًا (مش مجرد صف في admin_grants) ----
ok(IT.has(admin1, 'backup') === true, 'بعد المنحة: has(admin1,"backup") = true (عبر caps.can الحقيقية)', 'كان ' + IT.has(admin1, 'backup'));
ok(IT.need(admin1, 'backup') === null, 'need() بيرجع null بعد المنحة (مفيش رفض)');

// ---- المنحة لا تمتد لقسم تاني لم يُمنح ----
ok(IT.has(admin1, 'actlog') === false, 'المنحة على "backup" ما بتفتحش قسم تاني ("actlog") لسه مقفول');

// ---- قسم owner-only (mail) ممنوع المنح حتى لو حاولنا ----
const gm = IT.grant('owner-test', 'admin1', 'mail');
ok(gm && gm.err, 'grant() على قسم owner-only ("mail") يرفض بـ err', JSON.stringify(gm));
ok(IT.has(admin1, 'mail') === false, 'has(admin1,"mail") تفضل false حتى بعد محاولة منح مرفوضة');

// ---- السحب (revoke): لازم يقفل الوصول فورًا ----
const rows = IT.list().rows.filter(r => r.username === 'admin1' && r.section === 'backup' && r.active);
ok(rows.length === 1, 'فيه صف منحة واحد فعّال مسجّل في admin_grants', JSON.stringify(rows));
const rv = IT.revoke('owner-test', rows[0].id);
ok(rv && rv.ok === true, 'revoke() نجح', JSON.stringify(rv));
ok(IT.has(admin1, 'backup') === false, 'بعد السحب: has(admin1,"backup") رجعت false فورًا (caps.revoke اتنفذ فعليًا)');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
