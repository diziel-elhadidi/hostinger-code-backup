'use strict';
// ============================================================================
// test/owner-recovery-8cols.test.js — بند OWNER-RECOVERY-8COLS
//
// المشكلة: جدول owner_recovery_requests في schema.sql ليه شكل تاني (reference/cookie_digest/…)،
// ومسار استرجاع حساب المالك (ownerrecovery.js) بيستخدم ٨ أعمدة مش موجودة فيه
// (id · method · code_id · activate_at · status · ip · finished_at · note) ⇒ ٥٠٠ على المسار الحقيقي.
// الإصلاح: جدول جديد باسم مختلف owner_recovery_requests_v2 بأعمدة كاملة، من غير ALTER على جدول id مش أساسي فيه.
//
// الفحص بيعدي على المسار الحقيقي بالـHTTP: POST /api/owner-recovery/start → ٢٠٠،
// و POST /api/owner-recovery/finish قبل الـ٢٤ ساعة → رد مفهوم مش ٥٠٠، و GET /api/owner-recovery للمالك.
//
// التشغيل: node test/owner-recovery-8cols.test.js
// ============================================================================
// 2026-12-25 (PROOF-HARNESS-EXIT): بيئة التيست محمية ببوابة staging (server.js:stagingGate) والقفل مقصود.
// البوابة بتشتغل لما DATA_DIR يحتوي test.diziel.app — والهارنس بيحط بياناته جوه شجرة الكود،
// فكل طلبات التيست كانت بترجع 401 «البيئة دي مقفولة» والمسار يبان عطلان.
// الحل: مجلد بيانات دريل بره اسم الـdeployment، فالتيست بيقيس المسار مش بوابة النشر.
{
  const _fs = require('node:fs'), _os = require('node:os'), _p = require('node:path');
  process.env.DATA_DIR = _fs.mkdtempSync(_p.join(_os.tmpdir(), 'dz-test-ownerrec-'));
}
const H = require('./_evharness').boot('ownerrec');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };

const OR = require('../ownerrecovery');

// ---------- ٠) شكل العيب: الجدول القديم فعلًا ناقص الأعمدة التمانية ----------
const colsOld = new Set(H.db.prepare('PRAGMA table_info("owner_recovery_requests")').all().map((r) => r.name));
ok(colsOld.size > 0, '(٠) الجدول القديم موجود في المخطط (زي برود)', [...colsOld].join(','));
const missing = ['id', 'method', 'code_id', 'activate_at', 'status', 'ip', 'finished_at', 'note'].filter((c) => !colsOld.has(c));
ok(missing.length === 8, '(٠) والجدول القديم ناقص ٨ أعمدة بالظبط', missing);
let oldErr = null;
try { H.db.prepare('INSERT INTO owner_recovery_requests(method,code_id,requested_at,activate_at,status,ip) VALUES(?,?,?,?,?,?)').run('code', 1, 'x', 'y', 'pending', '-'); } catch (e) { oldErr = e; }
ok(!!oldErr && /no column|has no column/i.test(String(oldErr.message)), '(٠) والإدخال في الجدول القديم بيفشل — ده كان سبب الـ٥٠٠', oldErr && oldErr.message);

// ---------- ١) الجدول الجديد فيه كل الأعمدة ----------
OR.ensure();
const colsNew = new Set(H.db.prepare('PRAGMA table_info("owner_recovery_requests_v2")').all().map((r) => r.name));
const need = ['id', 'method', 'code_id', 'requested_at', 'activate_at', 'status', 'ip', 'activated_at', 'finished_at', 'note'];
const lack = need.filter((c) => !colsNew.has(c));
ok(lack.length === 0, '(١) owner_recovery_requests_v2 فيه العشرة أعمدة كاملة', lack);
const idCol = H.db.prepare('PRAGMA table_info("owner_recovery_requests_v2")').all().find((r) => r.name === 'id');
ok(!!idCol && idCol.pk === 1, '(١) و id مفتاح أساسي', idCol && idCol.pk);

(async () => {
  const uid = H.user('owner8', 'admin');
  H.ins('owner_accounts', { username: 'owner8', decision_txt: 'اختبار OWNER-RECOVERY-8COLS', set_by: 'test', at: new Date().toISOString() });   // عشان isOwner يعرف إن ده حساب المالك
  const ck = H.sess(uid);
  // مسار عام (قرار main ٢٥ ديسمبر): صاحب الحساب المقفول مالوش جلسة، فلازم يوصل المسار من غير تسجيل دخول.
  // الحماية من الكود نفسه: كود استرجاع صالح + ٢٤ ساعة + حد محاولات، ورد الاعتراض مفهوم مش ٥٠٠.
  const anon = await H.call('POST', '/api/owner-recovery/start', { body: { code: 'AAAA-BBBB' } });
  ok(anon && anon.status === 200 && anon.json && anon.json.ok === false, '(٢ب) من غير جلسة: المسار متاح (٢٠٠) وبيرفض الكود الغلط برسالة، مش ٤٠١ ولا ٥٠٠', anon && (anon.status + ' ' + String(anon.body).slice(0, 120)));
  const anonFinish = await H.call('POST', '/api/owner-recovery/finish', { body: { request: 999999, code: 'AAAA-BBBB', password: 'Str0ng!Passw0rd-2026' } });
  ok(anonFinish && anonFinish.status === 200 && anonFinish.json && anonFinish.json.ok === false, '(٢ب) و finish كمان متاح لصاحب حساب مقفول ويرفض طلب مش موجود برسالة', anonFinish && (anonFinish.status + ' ' + String(anonFinish.body).slice(0, 120)));

  // ---------- ٢) المسار الحقيقي: start بيرد ٢٠٠ ----------
  const codes = OR.genCodes('admin').codes;
  ok(Array.isArray(codes) && codes.length > 0, '(٢) توليد أكواد استرجاع', codes && codes.length);
  const r1 = await H.call('POST', '/api/owner-recovery/start', { cookie: ck, body: { code: codes[0] } });
  ok(r1 && r1.status === 200, '(٢) POST /api/owner-recovery/start بيرد ٢٠٠ (مش ٥٠٠)', r1 && (r1.status + ' ' + String(r1.body).slice(0, 160)));
  ok(r1 && r1.json && r1.json.ok === true && r1.json.request, '(٢) والرد فيه رقم الطلب وتاريخ التفعيل', r1 && r1.json);
  const rowNew = r1 && r1.json && r1.json.request ? H.db.prepare('SELECT * FROM owner_recovery_requests_v2 WHERE id=?').get(r1.json.request) : null;
  ok(!!rowNew && rowNew.status === 'pending' && rowNew.method === 'code' && !!rowNew.activate_at, '(٢) والطلب متسجل في الجدول الجديد بحالته وتاريخ تفعيله', rowNew && { status: rowNew.status, method: rowNew.method });
  const oldCount = H.db.prepare('SELECT COUNT(*) n FROM owner_recovery_requests').get().n;
  ok(oldCount === 0, '(٢) والجدول القديم ما اتلمسش (صفر صفوف)', oldCount);

  // ---------- ٣) finish قبل الـ٢٤ ساعة: رد مفهوم مش انفجار ----------
  const r2 = await H.call('POST', '/api/owner-recovery/finish', { cookie: ck, body: { request: r1.json.request, code: codes[1], password: 'Str0ng!Passw0rd-2026' } });
  ok(r2 && r2.status === 200, '(٣) finish قبل الميعاد بيرد ٢٠٠ (مش ٥٠٠)', r2 && (r2.status + ' ' + String(r2.body).slice(0, 160)));
  ok(r2 && r2.json && r2.json.ok === false && /بدري/.test(String(r2.json.error || '')), '(٣) والرسالة بتقول لسه بدري (٢٤ ساعة)', r2 && r2.json);

  // ---------- ٤) شاشة المالك: GET /api/owner-recovery ----------
  const r3 = await H.call('GET', '/api/owner-recovery', { cookie: ck });
  ok(r3 && r3.status === 200, '(٤) GET /api/owner-recovery للمالك بيرد ٢٠٠', r3 && r3.status);
  ok(r3 && r3.json && Array.isArray(r3.json.pending) && r3.json.pending.some((x) => x.id === r1.json.request), '(٤) والطلب المعلّق ظاهر في الشاشة', r3 && r3.json && r3.json.pending && r3.json.pending.length);

  // ---------- ٥) صفحة الاسترجاع العامة ----------
  const pg = await H.call('GET', '/recover', {});
  ok(pg && pg.status === 200, '(٥) صفحة /recover متاحة من غير تسجيل دخول', pg && pg.status);
  const pgHtml = String((pg && pg.body) || '');
  ok(/استرجاع حساب المالك/.test(pgHtml), '(٥) والصفحة فيها عنوان الاسترجاع', pgHtml.slice(0, 80));
  // UI-026: سكربت صفحة /recover بقى ملف خارجي (recover-page.js) بعد ما الـCSP منعت الـinline —
  // فالمسارات بتتنادى من الملف، والفحص بيقرا الصفحة + السكربت الخارجي مع بعض.
  let pgJs = ''; try { pgJs = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'recover-page.js'), 'utf8'); } catch (e) { }
  const pgAll = pgHtml + '\n' + pgJs;
  ok(/owner-recovery\/start/.test(pgAll) && /owner-recovery\/finish/.test(pgAll), '(٥) وبتنادي المسارين الحقيقيين (start و finish)');
  const pg2 = await H.call('GET', '/recover.html', {});
  ok(pg2 && pg2.status === 200, '(٥) و /recover.html كذلك', pg2 && pg2.status);

  console.log('\nOWNER-RECOVERY-8COLS: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
  try { H.done(undefined, { pass: (typeof checks === 'number' ? checks : 0) || undefined, fail: fails }); } catch (e) {}
  process.exit(fails ? 1 : 0);
})();
